import type { Course } from '../course';
import { MAX_STROKES, POWER_STEPS, simulateRound, type RoundResult, type Shot, type StepEvent } from './physics';
import { ANGLE_STEPS } from '../trig';

/**
 * Shot-list codec + ghost track builder.
 *
 * A whole round is only its shots, so the wire format is tiny: `s1:` followed by
 * comma-separated `tick.angle.power` triples in base 36 (≈ 12 chars a stroke).
 * A ghost is rebuilt by re-simulating the shots, which also proves the score.
 */

export const encodeShots = (shots: readonly Shot[]): string =>
  `s1:${shots.map((s) => `${s.t.toString(36)}.${s.a.toString(36)}.${s.p.toString(36)}`).join(',')}`;

export const MAX_SHOTS_CHARS = 400;

export const decodeShots = (raw: unknown): Shot[] | null => {
  if (typeof raw !== 'string' || raw.length > MAX_SHOTS_CHARS || !raw.startsWith('s1:')) return null;
  const body = raw.slice(3);
  if (!body) return [];
  const parts = body.split(',');
  if (parts.length > MAX_STROKES) return null;
  const shots: Shot[] = [];
  for (const part of parts) {
    const bits = part.split('.');
    if (bits.length !== 3) return null;
    const [t, a, p] = bits.map((b) => (/^[0-9a-z]{1,6}$/.test(b) ? Number.parseInt(b, 36) : Number.NaN));
    if (t === undefined || a === undefined || p === undefined) return null;
    if (!Number.isInteger(t) || !Number.isInteger(a) || !Number.isInteger(p)) return null;
    if (a < 0 || a >= ANGLE_STEPS || p < 0 || p > POWER_STEPS || t < 0) return null;
    shots.push({ t, a, p });
  }
  return shots;
};

/** Ball positions sampled every TRACK_STRIDE ticks over a whole round. */
export const TRACK_STRIDE = 2;

export type GhostTrack = {
  xs: Float32Array;
  zs: Float32Array;
  /** per sample: 1 while the ball is moving */
  moving: Uint8Array;
  endTick: number;
  result: RoundResult;
  /** round tick each stroke was struck on */
  strokeTicks: number[];
  /** impacts worth a little sound/puff when the ghost is close: [tick, kind] */
  events: Array<[number, StepEvent]>;
};

export const buildTrack = (course: Course, shots: readonly Shot[]): GhostTrack => {
  const result = simulateRound(course, shots);
  const end = result.endTick;
  const n = Math.floor(end / TRACK_STRIDE) + 2;
  const xs = new Float32Array(n);
  const zs = new Float32Array(n);
  const moving = new Uint8Array(n);
  xs.fill(course.tee.x);
  zs.fill(course.tee.z);
  const events: Array<[number, StepEvent]> = [];
  let lastI = 0;
  let lx = course.tee.x;
  let lz = course.tee.z;
  simulateRound(course, shots, (tick, b, event) => {
    const i = Math.floor(tick / TRACK_STRIDE);
    // hold the previous resting spot over the idle gap before this sample
    for (let k = lastI + 1; k < i && k < n; k++) {
      xs[k] = lx;
      zs[k] = lz;
    }
    if (i < n) {
      xs[i] = b.x;
      zs[i] = b.z;
      moving[i] = event === 'rest' ? 0 : 1;
    }
    lastI = i;
    lx = b.x;
    lz = b.z;
    if (event === 'wall' || event === 'bumper' || event === 'blade' || event === 'splash' || event === 'sunk') events.push([tick, event]);
  });
  for (let k = lastI + 1; k < n; k++) {
    xs[k] = result.sunk ? course.cup.x : lx;
    zs[k] = result.sunk ? course.cup.z : lz;
  }
  return { xs, zs, moving, endTick: end, result, strokeTicks: shots.map((s) => s.t), events };
};

export type TrackPose = { x: number; z: number; moving: boolean; done: boolean; strokes: number };

/** Interpolated ghost pose at a round tick (fractional ticks allowed). */
export const sampleTrack = (track: GhostTrack, tick: number, out: TrackPose): TrackPose => {
  const f = Math.max(0, tick / TRACK_STRIDE);
  const last = track.xs.length - 1;
  const i = Math.min(last, Math.floor(f));
  const j = Math.min(last, i + 1);
  const w = i === j ? 0 : f - i;
  out.x = (track.xs[i] ?? 0) * (1 - w) + (track.xs[j] ?? 0) * w;
  out.z = (track.zs[i] ?? 0) * (1 - w) + (track.zs[j] ?? 0) * w;
  out.moving = (track.moving[i] ?? 0) === 1;
  out.done = tick >= track.endTick;
  let s = 0;
  for (const t of track.strokeTicks) if (t <= tick) s++;
  // splash penalties land once their stroke has played out
  for (const o of track.result.outcomes) if (o.splash && o.endTick <= tick) s++;
  out.strokes = Math.min(s, track.result.strokes);
  return out;
};
