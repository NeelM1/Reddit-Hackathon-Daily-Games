/**
 * The base Reddit avatar as a 3D model: spheres, capsules and ellipsoids, posable and turnable.
 * Rendering ray-traces it (orthographic, one ray per pixel, see client/render.js) and the server
 * casts the same rays for hit checks, so what you see is exactly what can be hit.
 *
 * Body space: x right, y down, z toward the viewer. Height is about 1.06 units (antenna ball to feet).
 * View space = body space turned by `yaw` around the vertical (y) axis.
 */

export type V3 = [number, number, number];
export type Part = 'head' | 'ear' | 'antenna' | 'ball' | 'body' | 'arm' | 'hand' | 'leg' | 'foot';
export type Prim =
  | { k: 's'; c: V3; r: number; part: Part }
  | { k: 'c'; a: V3; b: V3; r: number; part: Part }
  | { k: 'e'; c: V3; rad: V3; part: Part; frame: M3 };
type M3 = [number, number, number, number, number, number, number, number, number];

/** Paint texture box: local [-SNOO_HALF, SNOO_HALF]^2. */
export const SNOO_HALF = 0.66;

export type SnooPoseId = 'upright' | 'starfish' | 'curl' | 'sit' | 'lean';

type SnooPose = {
  /** Upper body tilt sideways (deg, + leans to its left = screen right) and forward (deg, toward viewer). */
  roll: number;
  pitch: number;
  head: V3;
  armR: V3; armL: V3;
  thighR: V3; shinR: V3; thighL: V3; shinL: V3;
};

const POSES: Record<SnooPoseId, SnooPose> = {
  upright: { roll: 0, pitch: 0, head: [0, 0, 0], armR: [0.28, 1, 0.08], armL: [-0.28, 1, 0.08], thighR: [0.05, 1, 0], shinR: [0.05, 1, 0.05], thighL: [-0.05, 1, 0], shinL: [-0.05, 1, 0.05] },
  starfish: { roll: 0, pitch: 0, head: [0, 0, 0], armR: [0.85, -0.55, 0], armL: [-0.85, -0.55, 0], thighR: [0.5, 1, 0], shinR: [0.55, 1, 0], thighL: [-0.5, 1, 0], shinL: [-0.55, 1, 0] },
  curl: { roll: 0, pitch: 38, head: [0, 0.05, 0.05], armR: [0.3, 0.35, 1], armL: [-0.3, 0.35, 1], thighR: [0.12, -0.35, 1], shinR: [0.05, 1, 0.15], thighL: [-0.12, -0.35, 1], shinL: [-0.05, 1, 0.15] },
  sit: { roll: 0, pitch: -6, head: [0, 0, 0], armR: [0.25, 0.75, 0.7], armL: [-0.25, 0.75, 0.7], thighR: [0.12, 0.02, 1], shinR: [0.04, 1, 0.05], thighL: [-0.12, 0.02, 1], shinL: [-0.04, 1, 0.05] },
  lean: { roll: 12, pitch: 0, head: [0, 0, 0], armR: [0.12, 1, 0.12], armL: [-0.55, 0.65, 0.35], thighR: [-0.22, 1, 0.06], shinR: [-0.08, 1, 0.04], thighL: [0.12, 1, -0.06], shinL: [0.05, 1, 0] },
};

const norm = (v: V3): V3 => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const mv = (m: M3, v: V3): V3 => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
const mt = (m: M3): M3 => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];

const cache = new Map<SnooPoseId, Prim[]>();

/** The model's primitives for a pose, in body space. */
export function snooPrims(pose: SnooPoseId): Prim[] {
  const hit = cache.get(pose);
  if (hit) return hit;
  const p = POSES[pose] ?? POSES.upright;
  const roll = (p.roll * Math.PI) / 180, pitch = (p.pitch * Math.PI) / 180;
  // Upper body rotation about the hips: roll around z, then pitch around x (top toward +z).
  const cr = Math.cos(roll), sr = Math.sin(roll), cp = Math.cos(pitch), sp = Math.sin(pitch);
  const R: M3 = [cr, -sr, 0, sr * cp, cr * cp, sp, -sr * sp, -cr * sp, cp];
  const pivot: V3 = [0, 0.2, 0];
  const up = (v: V3): V3 => add(pivot, mv(R, sub(v, pivot)));
  const prims: Prim[] = [];
  const sph = (c: V3, r: number, part: Part) => prims.push({ k: 's', c, r, part });
  const cap = (a: V3, b: V3, r: number, part: Part) => prims.push({ k: 'c', a, b, r, part });

  const hc = up(add([0, -0.25, 0], p.head));
  prims.push({ k: 'e', c: hc, rad: [0.3, 0.21, 0.235], part: 'head', frame: R });
  const ho = (v: V3) => add(hc, mv(R, v));
  sph(ho([0.265, -0.11, -0.03]), 0.066, 'ear');
  sph(ho([-0.265, -0.11, -0.03]), 0.066, 'ear');
  const a0 = ho([0.02, -0.2, 0]), a1 = ho([0.085, -0.355, 0]), a2 = ho([-0.04, -0.33, 0]);
  cap(a0, a1, 0.013, 'antenna');
  cap(a1, a2, 0.013, 'antenna');
  sph(ho([-0.095, -0.31, 0]), 0.052, 'ball');
  prims.push({ k: 'e', c: up([0, 0.08, 0]), rad: [0.135, 0.16, 0.12], part: 'body', frame: R });
  for (const [sx, dir] of [[1, p.armR], [-1, p.armL]] as const) {
    const s = up([0.1 * sx, -0.015, 0]);
    const e = add(s, mul(norm(mv(R, dir)), 0.17));
    cap(s, e, 0.042, 'arm');
    sph(e, 0.047, 'hand');
  }
  for (const [sx, th, sh] of [[1, p.thighR, p.shinR], [-1, p.thighL, p.shinL]] as const) {
    const h: V3 = [0.062 * sx, 0.19, 0];
    const k = add(h, mul(norm(th), 0.095));
    const f = add(k, mul(norm(sh), 0.095));
    cap(h, k, 0.052, 'leg');
    cap(k, f, 0.05, 'leg');
    sph(add(f, [0, 0.005, 0.015]), 0.058, 'foot');
  }
  cache.set(pose, prims);
  return prims;
}

export type Hit = { t: number; prim: Prim; p: V3; n: V3 };

/** Casts an orthographic ray at local view point (x, y) toward -z. Returns the nearest surface hit. */
export function snooRay(pose: SnooPoseId, yaw: number, x: number, y: number): Hit | null {
  const c = Math.cos(-yaw), s = Math.sin(-yaw);
  // view -> body: rotate by -yaw about y
  const oV: V3 = [x, y, 5];
  const ro: V3 = [oV[0] * c + oV[2] * s, oV[1], -oV[0] * s + oV[2] * c];
  const rd: V3 = [-s, 0, -c];
  let best: Hit | null = null;
  for (const pr of snooPrims(pose)) {
    let t = -1;
    if (pr.k === 's') {
      const oc = sub(ro, pr.c);
      const b = dot(oc, rd), cc = dot(oc, oc) - pr.r * pr.r, h = b * b - cc;
      if (h >= 0) t = -b - Math.sqrt(h);
    } else if (pr.k === 'e') {
      const loc = mt(pr.frame);
      const o = mv(loc, sub(ro, pr.c)), d = mv(loc, rd);
      const o2: V3 = [o[0] / pr.rad[0], o[1] / pr.rad[1], o[2] / pr.rad[2]];
      const d2: V3 = [d[0] / pr.rad[0], d[1] / pr.rad[1], d[2] / pr.rad[2]];
      const a = dot(d2, d2), b = dot(o2, d2), cc = dot(o2, o2) - 1, h = b * b - a * cc;
      if (h >= 0) t = (-b - Math.sqrt(h)) / a;
    } else {
      t = capsule(ro, rd, pr.a, pr.b, pr.r);
    }
    if (t > 0 && (!best || t < best.t)) best = { t, prim: pr, p: [0, 0, 0], n: [0, 0, 1] };
  }
  if (!best) return null;
  const pr = best.prim, p = add(ro, mul(rd, best.t));
  let n: V3;
  if (pr.k === 's') n = mul(sub(p, pr.c), 1 / pr.r);
  else if (pr.k === 'e') {
    const l = mv(mt(pr.frame), sub(p, pr.c));
    n = norm(mv(pr.frame, [l[0] / (pr.rad[0] * pr.rad[0]), l[1] / (pr.rad[1] * pr.rad[1]), l[2] / (pr.rad[2] * pr.rad[2])]));
  } else {
    const ba = sub(pr.b, pr.a), pa = sub(p, pr.a);
    const hh = Math.max(0, Math.min(1, dot(pa, ba) / (dot(ba, ba) || 1)));
    n = mul(sub(pa, mul(ba, hh)), 1 / pr.r);
  }
  // body -> view normal: rotate by +yaw
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  best.n = [n[0] * cy + n[2] * sy, n[1], -n[0] * sy + n[2] * cy];
  best.p = p;
  return best;
}

function capsule(ro: V3, rd: V3, a: V3, b: V3, r: number): number {
  const ba = sub(b, a), oa = sub(ro, a);
  const baba = dot(ba, ba), bard = dot(ba, rd), baoa = dot(ba, oa), rdoa = dot(rd, oa), oaoa = dot(oa, oa);
  const A = baba - bard * bard;
  let B = baba * rdoa - baoa * bard;
  let C = baba * oaoa - baoa * baoa - r * r * baba;
  let h = B * B - A * C;
  let yv = baoa;
  if (A > 1e-9 && h >= 0) {
    const t = (-B - Math.sqrt(h)) / A;
    yv = baoa + t * bard;
    if (yv > 0 && yv < baba) return t;
  }
  // end caps
  let best = -1;
  for (const cen of [a, b]) {
    const oc = sub(ro, cen);
    B = dot(rd, oc); C = dot(oc, oc) - r * r; h = B * B - C;
    if (h > 0) { const t = -B - Math.sqrt(h); if (t > 0 && (best < 0 || t < best)) best = t; }
  }
  return best;
}

/** Base colour of a surface point (before paint): white body, red eyes, smile, dark antenna, toon outline. */
export function snooBase(hit: Hit): [number, number, number] {
  const c = snooAlbedo(hit);
  // toon outline: fade to near-black as the surface turns away from the viewer
  const t = Math.max(0, Math.min(1, (0.32 - hit.n[2]) / 0.14));
  return [c[0] + (24 - c[0]) * t, c[1] + (24 - c[1]) * t, c[2] + (26 - c[2]) * t];
}

function snooAlbedo(hit: Hit): [number, number, number] {
  const pr = hit.prim;
  if (pr.part === 'antenna') return [28, 28, 30];
  if (pr.part === 'head' && pr.k === 'e') {
    const l = mv(mt(pr.frame), sub(hit.p, pr.c));
    if (l[2] > 0) {
      for (const ex of [0.115, -0.115]) {
        const dx = (l[0] - ex) / 0.047, dy = (l[1] - 0.0) / 0.055;
        if (dx * dx + dy * dy < 1) return [255, 69, 0];
      }
      const md = Math.hypot(l[0], l[1] + 0.085);
      if (l[1] > 0.02 && Math.abs(l[0]) < 0.115 && Math.abs(md - 0.14) < 0.012) return [28, 28, 30];
    }
  }
  return [248, 248, 246];
}

/** Conservative 2D bounds of the model in local view space for a yaw. */
export function snooBounds(pose: SnooPoseId, yaw: number): { x0: number; y0: number; x1: number; y1: number } {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const pt = (p: V3, r: number) => {
    const vx = p[0] * c + p[2] * s;
    x0 = Math.min(x0, vx - r); x1 = Math.max(x1, vx + r);
    y0 = Math.min(y0, p[1] - r); y1 = Math.max(y1, p[1] + r);
  };
  for (const pr of snooPrims(pose)) {
    if (pr.k === 's') pt(pr.c, pr.r);
    else if (pr.k === 'c') { pt(pr.a, pr.r); pt(pr.b, pr.r); }
    else pt(pr.c, Math.max(...pr.rad));
  }
  return { x0, y0, x1, y1 };
}
