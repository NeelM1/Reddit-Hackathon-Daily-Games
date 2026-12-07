import { GHOST_HZ } from './tuning';

/**
 * Ghost replay codec.
 *
 * Frames are sampled at a fixed GHOST_HZ, so time is implicit (frame i ↔ i / GHOST_HZ s).
 * Each frame stores [x, z, yaw, drift]:
 *   x, z  quantized to 5 cm, yaw to 0.01 rad (unwrapped, so deltas stay tiny),
 *   drift folded into the low bit of the yaw delta.
 * Values are delta-encoded, zig-zagged and written as base64 VLQ (the source-map
 * scheme), which averages ≈ 4 chars per frame → a 20 s run is ≈ 1.2 KB.
 *
 * Wire format: `g1:<frameCount>:<vlq>` (15 Hz) or `g2:<hz>:<frameCount>:<vlq>`
 */

export type GhostFrames = {
  /** sample rate; submitted runs are GHOST_HZ, recap copies are downsampled */
  hz: number;
  x: number[];
  z: number[];
  yaw: number[];
  drift: boolean[];
};

const POS_Q = 20; // 1 / 0.05 m
const YAW_Q = 100; // 1 / 0.01 rad
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const B64_INDEX = new Map<string, number>([...B64].map((c, i) => [c, i]));

const zig = (n: number): number => (n < 0 ? -n * 2 - 1 : n * 2);
const unzig = (n: number): number => (n & 1 ? -(n + 1) / 2 : n / 2);

const writeVlq = (out: string[], value: number): void => {
  let v = value;
  do {
    let digit = v & 31;
    v = Math.floor(v / 32);
    if (v > 0) digit |= 32;
    out.push(B64[digit] ?? 'A');
  } while (v > 0);
};

export const createGhostFrames = (hz: number = GHOST_HZ): GhostFrames => ({ hz, x: [], z: [], yaw: [], drift: [] });

/** Keeps every `stride`-th frame (plus the last), e.g. 15 Hz → 5 Hz for the recap archive. */
export const decimateGhost = (frames: GhostFrames, stride: number): GhostFrames => {
  const out = createGhostFrames(frames.hz / stride);
  const n = frames.x.length;
  for (let i = 0; i < n; i += stride) {
    out.x.push(frames.x[i] ?? 0);
    out.z.push(frames.z[i] ?? 0);
    out.yaw.push(frames.yaw[i] ?? 0);
    out.drift.push(frames.drift[i] ?? false);
  }
  if ((n - 1) % stride !== 0 && n > 0) {
    out.x.push(frames.x[n - 1] ?? 0);
    out.z.push(frames.z[n - 1] ?? 0);
    out.yaw.push(frames.yaw[n - 1] ?? 0);
    out.drift.push(frames.drift[n - 1] ?? false);
  }
  return out;
};

export const encodeGhost = (frames: GhostFrames): string => {
  const out: string[] = [];
  let px = 0;
  let pz = 0;
  let pyaw = 0;
  const n = frames.x.length;
  for (let i = 0; i < n; i++) {
    const qx = Math.round((frames.x[i] ?? 0) * POS_Q);
    const qz = Math.round((frames.z[i] ?? 0) * POS_Q);
    const qyaw = Math.round((frames.yaw[i] ?? 0) * YAW_Q);
    writeVlq(out, zig(qx - px));
    writeVlq(out, zig(qz - pz));
    writeVlq(out, zig(qyaw - pyaw) * 2 + (frames.drift[i] ? 1 : 0));
    px = qx;
    pz = qz;
    pyaw = qyaw;
  }
  const body = out.join('');
  return frames.hz === GHOST_HZ ? `g1:${n}:${body}` : `g2:${frames.hz}:${n}:${body}`;
};

export const decodeGhost = (encoded: string): GhostFrames | null => {
  let parts = encoded.split(':');
  let hz = GHOST_HZ;
  if (parts[0] === 'g2' && parts.length === 4) {
    hz = Number(parts[1]);
    if (!Number.isFinite(hz) || hz <= 0 || hz > 60) return null;
    parts = ['g1', parts[2] ?? '', parts[3] ?? ''];
  }
  if (parts.length !== 3 || parts[0] !== 'g1') return null;
  const n = Number(parts[1]);
  const body = parts[2] ?? '';
  if (!Number.isInteger(n) || n < 2 || n > 4000) return null;

  const values: number[] = [];
  let value = 0;
  let shift = 1;
  for (const ch of body) {
    const digit = B64_INDEX.get(ch);
    if (digit === undefined) return null;
    value += (digit & 31) * shift;
    if (digit & 32) {
      shift *= 32;
      if (shift > 2 ** 35) return null;
    } else {
      values.push(value);
      value = 0;
      shift = 1;
    }
  }
  if (values.length !== n * 3) return null;

  const frames = createGhostFrames(hz);
  let qx = 0;
  let qz = 0;
  let qyaw = 0;
  for (let i = 0; i < n; i++) {
    const vx = values[i * 3] ?? 0;
    const vz = values[i * 3 + 1] ?? 0;
    const vy = values[i * 3 + 2] ?? 0;
    qx += unzig(vx);
    qz += unzig(vz);
    qyaw += unzig(Math.floor(vy / 2));
    frames.x.push(qx / POS_Q);
    frames.z.push(qz / POS_Q);
    frames.yaw.push(qyaw / YAW_Q);
    frames.drift.push((vy & 1) === 1);
  }
  return frames;
};

export type GhostPose = { x: number; z: number; yaw: number; drift: boolean; finished: boolean };

/** Interpolated pose at time t (seconds since the run started). */
export const sampleGhost = (frames: GhostFrames, t: number, out: GhostPose): GhostPose => {
  const n = frames.x.length;
  const f = Math.max(0, t * frames.hz);
  const i = Math.min(n - 1, Math.floor(f));
  const j = Math.min(n - 1, i + 1);
  const w = i === j ? 0 : f - i;
  out.x = (frames.x[i] ?? 0) * (1 - w) + (frames.x[j] ?? 0) * w;
  out.z = (frames.z[i] ?? 0) * (1 - w) + (frames.z[j] ?? 0) * w;
  out.yaw = (frames.yaw[i] ?? 0) * (1 - w) + (frames.yaw[j] ?? 0) * w;
  out.drift = frames.drift[i] ?? false;
  out.finished = f >= n - 1;
  return out;
};
