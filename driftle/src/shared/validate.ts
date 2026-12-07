import type { GhostFrames } from './ghost';
import { GATE_HALF_WIDTH, gateCrossing, trackGates } from './gates';
import { poseAt, TrackLocator, WALL, WORLD_PAD, type Track } from './track';
import { GHOST_HZ, MAX_RUN_MS, MAX_SPEED } from './tuning';

export type RunCheck = { ok: true; splitsMs: [number, number, number] } | { ok: false; reason: string };

/** Physical bound per ghost frame (top speed + headroom for wall bounces and rounding). */
const MAX_STEP = (MAX_SPEED * 1.3) / GHOST_HZ + 0.15;

/** Replay walk shared by full and partial checks. Returns crossing times (ms) or a failure. */
const walk = (track: Track, frames: GhostFrames): { ok: true; crossed: number[] } | { ok: false; reason: string } => {
  const n = frames.x.length;
  const start = poseAt(track, track.startS);
  if (Math.hypot((frames.x[0] ?? 0) - start.x, (frames.z[0] ?? 0) - start.z) > 4) return { ok: false, reason: 'bad-start' };
  const locator = new TrackLocator(track);
  const gates = trackGates(track);
  const b = track.bounds;
  const pad = WORLD_PAD + 3;
  const crossed: number[] = [];
  let hint = -1;
  let roadS = track.startS;
  for (let i = 0; i < n; i++) {
    const x = frames.x[i] ?? 0;
    const z = frames.z[i] ?? 0;
    if (x < b.minX - pad || x > b.maxX + pad || z < b.minZ - pad || z > b.maxZ + pad) return { ok: false, reason: 'out-of-bounds' };
    const loc = locator.locate(x, z, hint);
    hint = loc.index;
    if (i > 0) {
      const px = frames.x[i - 1] ?? 0;
      const pz = frames.z[i - 1] ?? 0;
      if (Math.hypot(x - px, z - pz) > MAX_STEP) {
        // the only legal jump is a recover (R): onto the centerline, never past your road progress
        const recover = Math.abs(loc.lateral) < 0.6 && loc.s <= roadS + 1;
        if (!recover) return { ok: false, reason: 'teleport' };
      } else {
        const gate = gates[crossed.length];
        const t = gate ? gateCrossing(gate, px, pz, x, z) : null;
        if (t !== null) crossed.push(Math.round(((i - 1 + t) / GHOST_HZ) * 1000));
      }
    }
    if (Math.abs(loc.lateral) <= WALL && loc.s - roadS < MAX_STEP + 8) roadS = Math.max(roadS, loc.s);
  }
  return { ok: true, crossed };
};

/**
 * Server-side sanity check of a submitted run against the deterministic track. Free roam is
 * allowed, but the replay must start on the grid, never exceed top speed, stay on the map,
 * drive through both checkpoint gates and the finish gate in order, and agree with the
 * claimed time. Returns the split times measured from the replay (±1 frame of the client's).
 */
export const validateRun = (track: Track, frames: GhostFrames, timeMs: number): RunCheck => {
  const n = frames.x.length;
  if (frames.hz !== GHOST_HZ) return { ok: false, reason: 'bad-rate' };
  if (!Number.isFinite(timeMs) || timeMs <= 0 || timeMs > MAX_RUN_MS) return { ok: false, reason: 'bad-time' };

  // shortest legal line: straight from the grid through each gate to the finish
  const [g1, g2, g3] = trackGates(track);
  const start = poseAt(track, track.startS);
  const crow = Math.hypot(g1.x - start.x, g1.z - start.z) + Math.hypot(g2.x - g1.x, g2.z - g1.z) + Math.hypot(g3.x - g2.x, g3.z - g2.z);
  if (timeMs < ((crow - 3 * GATE_HALF_WIDTH) / MAX_SPEED) * 1000) return { ok: false, reason: 'too-fast' };

  const replayMs = ((n - 1) / GHOST_HZ) * 1000;
  // the run ends between the last two frames, so the replay may overshoot by one frame
  if (timeMs > replayMs + 1000 / GHOST_HZ + 20 || timeMs < replayMs - (2 * 1000) / GHOST_HZ - 20) {
    return { ok: false, reason: 'time-mismatch' };
  }

  const res = walk(track, frames);
  if (!res.ok) return res;
  const [s1, s2, fin] = res.crossed;
  if (s1 === undefined || s2 === undefined || fin === undefined) return { ok: false, reason: 'did-not-finish' };
  if (Math.abs(fin - timeMs) > 1000 / GHOST_HZ + 25) return { ok: false, reason: 'finish-mismatch' };
  return { ok: true, splitsMs: [s1, s2, fin] };
};

/**
 * Lighter check for an abandoned attempt (kept only for the daily recap replay): it must start
 * on the grid, last at least `minSeconds`, never teleport, and stay on the map.
 */
export const validatePartial = (track: Track, frames: GhostFrames, minSeconds = 3): boolean => {
  const n = frames.x.length;
  if (frames.hz !== GHOST_HZ || n < minSeconds * GHOST_HZ || n > (MAX_RUN_MS / 1000) * GHOST_HZ) return false;
  return walk(track, frames).ok;
};
