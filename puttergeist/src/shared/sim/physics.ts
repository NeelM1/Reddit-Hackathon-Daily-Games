import { inRect, type Course, type Seg } from '../course';
import { angleDir } from '../trig';

/**
 * Deterministic top-down ball physics at a fixed 120 Hz. Only +, -, *, / and sqrt are used
 * (all exactly specified by IEEE-754), so a round replayed from its shot list lands on the same
 * tick in every browser and on the server. That is what makes the ghosts and the leaderboard
 * trustworthy: a run is just its shots, and anyone can re-run them.
 */

export const HZ = 120;
export const DT = 1 / HZ;
export const BALL_R = 0.13;
export const CUP_R = 0.27;
export const MAX_SPEED = 13;
export const POWER_STEPS = 1000;
export const MAX_STROKES = 12;
/** a round longer than this is not accepted (10 minutes) */
export const MAX_ROUND_TICKS = HZ * 600;
/** a single shot never rolls longer than this */
const MAX_SHOT_TICKS = HZ * 25;
/** after a splash the ball is placed back this many ticks later */
export const SPLASH_DELAY = 60;

const ROLL_A = 1.5;
const ROLL_K = 0.32;
const SAND_A = 6.5;
const SAND_K = 1.7;
const GRAVITY = 7; // 9.81 * 5/7 for a rolling sphere
const WALL_E = 0.72;
const WALL_T = 0.96;
const BUMPER_E = 1.08;
const SINK_SPEED = 4.3;
const REST_SPEED = 0.05;

/* windmill: one revolution every 360 ticks, a blade passes the tunnel every 90 */
export const MILL_REV_TICKS = 360;
const MILL_GAP_TICKS = 90;
const MILL_CLOSED_HALF = 14;
/** offset so the gate is open at tick 0 (the blades start at 45°) */
export const MILL_PHASE = 45;

export const millClosed = (tick: number): boolean => {
  const p = (tick + MILL_PHASE) % MILL_GAP_TICKS;
  return p < MILL_CLOSED_HALF || p > MILL_GAP_TICKS - MILL_CLOSED_HALF;
};

export type Ball = { x: number; z: number; vx: number; vz: number };

export type StepEvent = 'none' | 'wall' | 'bumper' | 'blade' | 'splash' | 'sunk' | 'lip' | 'rest';

export type StepResult = { event: StepEvent; impact: number; onSand: boolean };

const collideSeg = (b: Ball, s: Seg): number => {
  const ex = s.bx - s.ax;
  const ez = s.bz - s.az;
  const len2 = ex * ex + ez * ez;
  let t = len2 > 0 ? ((b.x - s.ax) * ex + (b.z - s.az) * ez) / len2 : 0;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const cx = s.ax + ex * t;
  const cz = s.az + ez * t;
  let dx = b.x - cx;
  let dz = b.z - cz;
  const d2 = dx * dx + dz * dz;
  if (d2 >= BALL_R * BALL_R) return 0;
  const d = Math.sqrt(d2);
  if (d < 1e-9) {
    // dead centre on the segment: push out along its normal
    const l = Math.sqrt(len2) || 1;
    dx = -ez / l;
    dz = ex / l;
  } else {
    dx /= d;
    dz /= d;
  }
  const pen = BALL_R - d;
  b.x += dx * pen;
  b.z += dz * pen;
  const vn = b.vx * dx + b.vz * dz;
  if (vn >= 0) return 0;
  // split into normal + tangential, bounce the normal, damp the tangent
  const tx = b.vx - vn * dx;
  const tz = b.vz - vn * dz;
  b.vx = tx * WALL_T - vn * WALL_E * dx;
  b.vz = tz * WALL_T - vn * WALL_E * dz;
  return -vn;
};

const moundAccel = (course: Course, x: number, z: number): [number, number] => {
  let ax = 0;
  let az = 0;
  for (const m of course.mounds) {
    const dx = x - m.x;
    const dz = z - m.z;
    const r2 = m.r * m.r;
    const q = (dx * dx + dz * dz) / r2;
    if (q >= 1) continue;
    // height = h (1 - q)^2  →  downhill accel = G * 4h(1 - q) / r² * (dx, dz)
    const k = (GRAVITY * 4 * m.h * (1 - q)) / r2;
    ax += k * dx;
    az += k * dz;
  }
  return [ax, az];
};

/** Visual height of the ground (mounds) at a point. */
export const groundHeight = (course: Course, x: number, z: number): number => {
  let y = 0;
  for (const m of course.mounds) {
    const dx = x - m.x;
    const dz = z - m.z;
    const q = (dx * dx + dz * dz) / (m.r * m.r);
    if (q < 1) y += m.h * (1 - q) * (1 - q);
  }
  return y;
};

export const onSandAt = (course: Course, x: number, z: number): boolean => course.sand.some((r) => inRect(r, x, z));

export const inWater = (course: Course, x: number, z: number): boolean =>
  course.water.some((r) => inRect(r, x, z)) && !course.bridges.some((r) => inRect(r, x, z));

/** Advances one tick. `tick` is the round clock (drives the windmill). */
export const stepBall = (course: Course, b: Ball, tick: number): StepResult => {
  const sand = onSandAt(course, b.x, b.z);
  const [gx, gz] = moundAccel(course, b.x, b.z);
  b.vx += gx * DT;
  b.vz += gz * DT;

  let speed = Math.sqrt(b.vx * b.vx + b.vz * b.vz);
  if (speed > 0) {
    const decel = (sand ? SAND_A + SAND_K * speed : ROLL_A + ROLL_K * speed) * DT;
    const next = speed > decel ? speed - decel : 0;
    const k = next / speed;
    b.vx *= k;
    b.vz *= k;
    speed = next;
  }

  // the cup pulls slow balls in from just outside the rim
  const cdx = course.cup.x - b.x;
  const cdz = course.cup.z - b.z;
  const cd2 = cdx * cdx + cdz * cdz;
  const pullR = CUP_R + BALL_R;
  if (cd2 < pullR * pullR && speed < 3 && cd2 > 1e-8) {
    const cd = Math.sqrt(cd2);
    b.vx += (cdx / cd) * 5 * DT;
    b.vz += (cdz / cd) * 5 * DT;
  }

  b.x += b.vx * DT;
  b.z += b.vz * DT;

  let event: StepEvent = 'none';
  let impact = 0;
  for (const w of course.walls) {
    const hit = collideSeg(b, w);
    if (hit > impact) {
      impact = hit;
      event = 'wall';
    }
  }
  if (course.windmill && millClosed(tick)) {
    const hit = collideSeg(b, course.windmill.gate);
    if (hit > 0) {
      // the blade swats the ball back a little harder than a wall
      b.vx *= 1.1;
      b.vz *= 1.1;
      if (hit >= impact) {
        impact = hit;
        event = 'blade';
      }
    }
  }
  for (const p of course.bumpers) {
    const dx = b.x - p.x;
    const dz = b.z - p.z;
    const min = p.r + BALL_R;
    const d2 = dx * dx + dz * dz;
    if (d2 >= min * min || d2 < 1e-12) continue;
    const d = Math.sqrt(d2);
    const nx = dx / d;
    const nz = dz / d;
    b.x = p.x + nx * min;
    b.z = p.z + nz * min;
    const vn = b.vx * nx + b.vz * nz;
    if (vn < 0) {
      b.vx -= (1 + BUMPER_E) * vn * nx;
      b.vz -= (1 + BUMPER_E) * vn * nz;
      if (-vn >= impact) {
        impact = -vn;
        event = 'bumper';
      }
    }
  }

  if (inWater(course, b.x, b.z)) return { event: 'splash', impact: 0, onSand: false };

  const sdx = b.x - course.cup.x;
  const sdz = b.z - course.cup.z;
  const sd2 = sdx * sdx + sdz * sdz;
  speed = Math.sqrt(b.vx * b.vx + b.vz * b.vz);
  if (sd2 < CUP_R * CUP_R) {
    if (speed < SINK_SPEED) return { event: 'sunk', impact: 0, onSand: false };
    // too hot: it rattles over the cup and loses pace
    b.vx *= 0.93;
    b.vz *= 0.93;
    if (event === 'none') event = 'lip';
  }

  if (speed < REST_SPEED) {
    const [ax, az] = moundAccel(course, b.x, b.z);
    const slope = Math.sqrt(ax * ax + az * az);
    if (slope < (sand ? SAND_A : ROLL_A)) {
      b.vx = 0;
      b.vz = 0;
      return { event: 'rest', impact, onSand: sand };
    }
  }
  return { event, impact, onSand: sand };
};

/* ───────────────────────────── rounds ───────────────────────────── */

/** One stroke: round tick it was struck on, integer angle, integer power (0..POWER_STEPS). */
export type Shot = { t: number; a: number; p: number };

export const launch = (b: Ball, shot: Shot): void => {
  const [dx, dz] = angleDir(shot.a);
  const p = Math.max(0, Math.min(POWER_STEPS, Math.round(shot.p)));
  const speed = 0.35 + (p / POWER_STEPS) * (MAX_SPEED - 0.35);
  b.vx = dx * speed;
  b.vz = dz * speed;
};

export type ShotOutcome = {
  startTick: number;
  endTick: number;
  splash: boolean;
  sunk: boolean;
  /** where the ball ended (after a splash: back where it was struck) */
  x: number;
  z: number;
};

export type RoundResult = {
  ok: boolean;
  reason: string;
  /** strokes including splash penalties */
  strokes: number;
  sunk: boolean;
  /** round tick the ball dropped (or the last shot came to rest) */
  endTick: number;
  outcomes: ShotOutcome[];
};

export type TrackSink = (tick: number, b: Ball, event: StepEvent, impact: number) => void;

/**
 * Plays a whole round from its shot list. With `sink`, every tick of ball motion is reported
 * (used to build ghost tracks and to animate the local replay).
 */
export const simulateRound = (course: Course, shots: readonly Shot[], sink?: TrackSink): RoundResult => {
  const b: Ball = { x: course.tee.x, z: course.tee.z, vx: 0, vz: 0 };
  let tick = 0;
  let strokes = 0;
  const outcomes: ShotOutcome[] = [];
  const fail = (reason: string): RoundResult => ({ ok: false, reason, strokes, sunk: false, endTick: tick, outcomes });

  for (let i = 0; i < shots.length; i++) {
    const shot = shots[i];
    if (!shot || !Number.isInteger(shot.t) || !Number.isInteger(shot.a) || !Number.isInteger(shot.p)) return fail('bad-shot');
    if (shot.t < tick) return fail('early-shot');
    if (shot.t > MAX_ROUND_TICKS) return fail('too-long');
    if (strokes >= MAX_STROKES) return fail('extra-shots');
    tick = shot.t;
    const ox = b.x;
    const oz = b.z;
    launch(b, shot);
    strokes++;
    const start = tick;
    let splash = false;
    let sunk = false;
    for (let n = 0; n < MAX_SHOT_TICKS; n++) {
      tick++;
      const r = stepBall(course, b, tick);
      sink?.(tick, b, r.event, r.impact);
      if (r.event === 'splash') {
        splash = true;
        break;
      }
      if (r.event === 'sunk') {
        sunk = true;
        break;
      }
      if (r.event === 'rest') break;
    }
    if (splash) {
      strokes++;
      tick += SPLASH_DELAY;
      b.x = ox;
      b.z = oz;
      b.vx = 0;
      b.vz = 0;
      sink?.(tick, b, 'rest', 0);
    } else if (!sunk && (b.vx !== 0 || b.vz !== 0)) {
      // rolled for the whole budget (circling a mound): stop it where it is
      b.vx = 0;
      b.vz = 0;
    }
    outcomes.push({ startTick: start, endTick: tick, splash, sunk, x: b.x, z: b.z });
    if (sunk) {
      if (i !== shots.length - 1) return fail('shots-after-sink');
      return { ok: true, reason: 'sunk', strokes, sunk: true, endTick: tick, outcomes };
    }
  }
  if (strokes >= MAX_STROKES) return { ok: true, reason: 'max-strokes', strokes: MAX_STROKES, sunk: false, endTick: tick, outcomes };
  return { ok: true, reason: 'unfinished', strokes, sunk: false, endTick: tick, outcomes };
};

/** Leaderboard score: fewer strokes first, then the faster clock. */
export const scoreOf = (strokes: number, endTick: number): number => strokes * 10_000_000 + Math.min(9_999_999, Math.round((endTick / HZ) * 1000));

export const ticksToMs = (tick: number): number => Math.round((tick / HZ) * 1000);

export const scoreTerm = (strokes: number, par: number): string => {
  if (strokes === 1) return 'Hole in one!';
  const d = strokes - par;
  if (d <= -3) return 'Albatross';
  if (d === -2) return 'Eagle';
  if (d === -1) return 'Birdie';
  if (d === 0) return 'Par';
  if (d === 1) return 'Bogey';
  if (d === 2) return 'Double bogey';
  if (d === 3) return 'Triple bogey';
  return `+${d}`;
};
