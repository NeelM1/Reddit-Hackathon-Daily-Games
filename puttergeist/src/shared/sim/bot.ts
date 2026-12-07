import { CELL, cellAt, inRect, type Course } from '../course';
import { mulberry32 } from '../rng';
import { ANGLE_STEPS } from '../trig';
import { HZ, MAX_STROKES, POWER_STEPS, launch, stepBall, type Ball, type Shot } from './physics';

/**
 * A greedy golfer used to fill the local harness with ghosts and to check a hole is playable.
 * It scores candidate shots by the walking distance (Dijkstra over a 0.25-unit grid that
 * respects walls) from where the ball stops to the cup.
 */

const RES = 0.25;

export type DistanceField = { minX: number; minZ: number; w: number; h: number; dist: Float64Array };

export const buildDistanceField = (course: Course): DistanceField => {
  const { minX, minZ, maxX, maxZ } = course.bounds;
  const w = Math.ceil((maxX - minX) / RES) + 1;
  const h = Math.ceil((maxZ - minZ) / RES) + 1;
  const cellOf = new Int16Array(w * h).fill(-1);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const x = minX + i * RES;
      const z = minZ + j * RES;
      let c = cellAt(course, x, z);
      if (c >= 0) {
        if (course.water.some((r) => inRect(r, x, z)) && !course.bridges.some((r) => inRect(r, x, z))) c = -1;
        if (course.bumpers.some((b) => (x - b.x) ** 2 + (z - b.z) ** 2 < (b.r + 0.1) ** 2)) c = -1;
      }
      cellOf[j * w + i] = c;
    }
  const dist = new Float64Array(w * h).fill(Infinity);
  const ci = Math.round((course.cup.x - minX) / RES);
  const cj = Math.round((course.cup.z - minZ) / RES);
  const heap: Array<[number, number]> = [];
  const push = (d: number, idx: number) => {
    heap.push([d, idx]);
    let k = heap.length - 1;
    while (k > 0) {
      const p = (k - 1) >> 1;
      const hp = heap[p];
      const hk = heap[k];
      if (!hp || !hk || hp[0] <= hk[0]) break;
      heap[p] = hk;
      heap[k] = hp;
      k = p;
    }
  };
  const pop = (): [number, number] | undefined => {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length && last) {
      heap[0] = last;
      let k = 0;
      for (;;) {
        const l = k * 2 + 1;
        const r = l + 1;
        let m = k;
        if ((heap[l]?.[0] ?? Infinity) < (heap[m]?.[0] ?? Infinity)) m = l;
        if ((heap[r]?.[0] ?? Infinity) < (heap[m]?.[0] ?? Infinity)) m = r;
        if (m === k) break;
        const a = heap[k];
        const b = heap[m];
        if (!a || !b) break;
        heap[k] = b;
        heap[m] = a;
        k = m;
      }
    }
    return top;
  };
  const start = cj * w + ci;
  dist[start] = 0;
  push(0, start);
  const steps: Array<[number, number, number]> = [
    [1, 0, 1],
    [-1, 0, 1],
    [0, 1, 1],
    [0, -1, 1],
    [1, 1, Math.SQRT2],
    [1, -1, Math.SQRT2],
    [-1, 1, Math.SQRT2],
    [-1, -1, Math.SQRT2],
  ];
  for (let item = pop(); item; item = pop()) {
    const [d, idx] = item;
    if (d > (dist[idx] ?? Infinity)) continue;
    const i = idx % w;
    const j = (idx - i) / w;
    const ca = cellOf[idx] ?? -1;
    for (const [di, dj, cost] of steps) {
      const ni = i + di;
      const nj = j + dj;
      if (ni < 0 || nj < 0 || ni >= w || nj >= h) continue;
      const nidx = nj * w + ni;
      const cb = cellOf[nidx] ?? -1;
      if (cb < 0 || (ca >= 0 && cb !== ca && Math.abs(cb - ca) !== 1)) continue;
      const nd = d + cost * RES;
      if (nd < (dist[nidx] ?? Infinity)) {
        dist[nidx] = nd;
        push(nd, nidx);
      }
    }
  }
  return { minX, minZ, w, h, dist };
};

export const fieldDistance = (f: DistanceField, x: number, z: number): number => {
  const i = Math.round((x - f.minX) / RES);
  const j = Math.round((z - f.minZ) / RES);
  if (i < 0 || j < 0 || i >= f.w || j >= f.h) return 999;
  const d = f.dist[j * f.w + i] ?? Infinity;
  return Number.isFinite(d) ? d : 999;
};

type Outcome = { x: number; z: number; tick: number; sunk: boolean; splash: boolean };

const playShot = (course: Course, from: Ball, shot: Shot): Outcome => {
  const b: Ball = { x: from.x, z: from.z, vx: 0, vz: 0 };
  launch(b, shot);
  let tick = shot.t;
  for (let n = 0; n < HZ * 25; n++) {
    tick++;
    const r = stepBall(course, b, tick);
    if (r.event === 'splash') return { x: from.x, z: from.z, tick: tick + 60, sunk: false, splash: true };
    if (r.event === 'sunk') return { x: course.cup.x, z: course.cup.z, tick, sunk: true, splash: false };
    if (r.event === 'rest') break;
  }
  return { x: b.x, z: b.z, tick, sunk: false, splash: false };
};

export type BotStyle = { skill: number; seed: number; think: number };

/** Plays a full round. Returns the shots it took (possibly not sunk within MAX_STROKES). */
export const botRound = (course: Course, style: BotStyle, field: DistanceField = buildDistanceField(course)): Shot[] => {
  const rng = mulberry32(style.seed);
  const ball: Ball = { x: course.tee.x, z: course.tee.z, vx: 0, vz: 0 };
  const shots: Shot[] = [];
  let tick = 0;
  let strokes = 0;
  const angles = 64;
  const powers = [40, 80, 130, 190, 260, 340, 430, 530, 640, 760, 880, 1000];
  while (strokes < MAX_STROKES) {
    tick += Math.round(HZ * (style.think * (0.6 + rng.next())));
    let best: { shot: Shot; score: number } | null = null;
    for (let ai = 0; ai < angles; ai++) {
      for (const p of powers) {
        const shot: Shot = { t: tick, a: Math.round((ai / angles) * ANGLE_STEPS), p };
        const o = playShot(course, ball, shot);
        const score = o.sunk ? -100 + p / 1000 : o.splash ? 500 : fieldDistance(field, o.x, o.z) + p / 4000;
        if (!best || score < best.score) best = { shot, score };
      }
    }
    if (!best) break;
    // refine around the best candidate
    const base = best.shot;
    for (let da = -24; da <= 24; da += 6)
      for (let dp = -60; dp <= 60; dp += 20) {
        const shot: Shot = { t: tick, a: (base.a + da + ANGLE_STEPS) % ANGLE_STEPS, p: Math.max(0, Math.min(POWER_STEPS, base.p + dp)) };
        const o = playShot(course, ball, shot);
        const score = o.sunk ? -100 + shot.p / 1000 : o.splash ? 500 : fieldDistance(field, o.x, o.z) + shot.p / 4000;
        if (score < best.score) best = { shot, score };
      }
    // human error, scaled by skill (0 = wild, 1 = laser)
    const err = 1 - style.skill;
    const chosen: Shot = {
      t: tick,
      a: (best.shot.a + Math.round((rng.next() - 0.5) * 90 * err) + ANGLE_STEPS) % ANGLE_STEPS,
      p: Math.max(0, Math.min(POWER_STEPS, Math.round(best.shot.p * (1 + (rng.next() - 0.5) * 0.35 * err)))),
    };
    const o = playShot(course, ball, chosen);
    shots.push(chosen);
    strokes += o.splash ? 2 : 1;
    tick = o.tick;
    ball.x = o.x;
    ball.z = o.z;
    if (o.sunk) break;
  }
  return shots;
};

/** Rough count of cells a hole spans (for the post description). */
export const holeLength = (course: Course): number => Math.round(course.cells.length * CELL);
