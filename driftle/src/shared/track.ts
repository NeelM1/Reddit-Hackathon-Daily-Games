import { hashString, mulberry32, type Rng } from './rng';
import type { DayKey } from './date';

/**
 * Deterministic daily track generator.
 *
 * Pure math (no three.js) so the exact same centerline is produced in the webview, in the
 * inline splash minimap, and on the server where it is used to validate submitted runs.
 *
 * Coordinate system (matches three.js, y up): heading θ = 0 faces +Z, forward = (sinθ, cosθ),
 * right = (-cosθ, sinθ). Positive curvature (dθ/ds > 0) is a LEFT turn. Positive lateral
 * offset is to the RIGHT of the centerline.
 */

export const ROAD_HALF = 5.5;
export const SHOULDER = 3.6;
/** Lateral distance from centerline to the canyon barrier. */
export const WALL = ROAD_HALF + SHOULDER;
export const SAMPLE_STEP = 1;
/** Distance from the first sample to the spawn point / start arch. */
export const START_S = 10;
/** Free-roam area around the course (metres beyond the track's bounding box). */
export const WORLD_PAD = 150;
/** Run-off after the finish arch. */
export const FINISH_RUNOFF = 18;

export const SURFACE_ASPHALT = 0;
export const SURFACE_SAND = 1;

export type PieceType = 'straight' | 'sweeper' | 'hairpin' | 'chicane';

export type TrackPiece = {
  type: PieceType;
  startS: number;
  endS: number;
  /** +1 left, -1 right, 0 straight. */
  dir: -1 | 0 | 1;
  offCamber: boolean;
};

export type Track = {
  day: DayKey;
  seed: number;
  count: number;
  x: Float64Array;
  z: Float64Array;
  y: Float64Array;
  heading: Float64Array;
  curvature: Float64Array;
  /** Road roll in radians; positive raises the right edge. */
  bank: Float64Array;
  s: Float64Array;
  surface: Uint8Array;
  offCamber: Uint8Array;
  length: number;
  startS: number;
  finishS: number;
  /** Arc-length positions of the two sector splits; the third sector ends at finishS. */
  splitS: [number, number];
  pieces: TrackPiece[];
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
};

type Pt = { x: number; z: number };

type Builder = {
  pts: Pt[];
  heading: number;
  pieces: TrackPiece[];
  sandRanges: Array<[number, number]>;
};

const CLEARANCE = 2 * WALL + 7;
const CLEARANCE_SQ = CLEARANCE * CLEARANCE;
/** Recent points that are allowed to be close (they are the road itself). */
const NEIGHBOUR_SKIP = 48;

const last = (b: Builder): Pt => b.pts[b.pts.length - 1] ?? { x: 0, z: 0 };

/** Generates the points of a piece without committing them. */
const tracePiece = (
  start: Pt,
  heading: number,
  segments: Array<{ length: number; curvature: number }>
): { pts: Pt[]; heading: number } => {
  const pts: Pt[] = [];
  let { x, z } = start;
  let h = heading;
  for (const seg of segments) {
    const steps = Math.max(1, Math.round(seg.length / SAMPLE_STEP));
    const ds = seg.length / steps;
    for (let i = 0; i < steps; i++) {
      // midpoint integration keeps arcs round
      const hm = h + seg.curvature * ds * 0.5;
      x += Math.sin(hm) * ds;
      z += Math.cos(hm) * ds;
      h += seg.curvature * ds;
      pts.push({ x, z });
    }
  }
  return { pts, heading: h };
};

const collides = (existing: Pt[], candidate: Pt[]): boolean => {
  const limit = existing.length - NEIGHBOUR_SKIP;
  for (let c = 0; c < candidate.length; c++) {
    const p = candidate[c];
    if (!p) continue;
    // the candidate's own early points also must not hit its late points (hairpins can curl)
    for (let i = 0; i < limit; i++) {
      const q = existing[i];
      if (!q) continue;
      const dx = p.x - q.x;
      const dz = p.z - q.z;
      if (dx * dx + dz * dz < CLEARANCE_SQ) return true;
    }
    for (let i = 0; i < c - NEIGHBOUR_SKIP; i++) {
      const q = candidate[i];
      if (!q) continue;
      const dx = p.x - q.x;
      const dz = p.z - q.z;
      if (dx * dx + dz * dz < CLEARANCE_SQ) return true;
    }
  }
  return false;
};

type PieceSpec = {
  type: PieceType;
  dir: -1 | 0 | 1;
  segments: Array<{ length: number; curvature: number }>;
  offCamber: boolean;
  sand?: [number, number];
};

const DEG = Math.PI / 180;

const makePiece = (rng: Rng, type: PieceType, preferredDir: -1 | 1): PieceSpec => {
  switch (type) {
    case 'straight': {
      const length = rng.range(26, 58);
      const sand: [number, number] | undefined =
        length > 34 && rng.next() < 0.45
          ? (() => {
              const patch = rng.range(9, 15);
              const at = rng.range(6, length - patch - 6);
              return [at, at + patch];
            })()
          : undefined;
      return {
        type,
        dir: 0,
        segments: [{ length, curvature: 0 }],
        offCamber: false,
        ...(sand ? { sand } : {}),
      };
    }
    case 'sweeper': {
      const angle = rng.range(38, 88) * DEG;
      const radius = rng.range(26, 46);
      return {
        type,
        dir: preferredDir,
        segments: [{ length: angle * radius, curvature: preferredDir / radius }],
        offCamber: rng.next() < 0.3,
      };
    }
    case 'hairpin': {
      const angle = rng.range(145, 178) * DEG;
      const radius = rng.range(12.5, 16.5);
      return {
        type,
        dir: preferredDir,
        segments: [{ length: angle * radius, curvature: preferredDir / radius }],
        offCamber: false,
      };
    }
    case 'chicane': {
      const angle = rng.range(26, 42) * DEG;
      const radius = rng.range(18, 26);
      return {
        type,
        dir: preferredDir,
        segments: [
          { length: angle * radius, curvature: preferredDir / radius },
          { length: rng.range(4, 9), curvature: 0 },
          { length: angle * radius * 1.9, curvature: -preferredDir / radius },
          { length: rng.range(3, 6), curvature: 0 },
          { length: angle * radius * 0.9, curvature: preferredDir / radius },
        ],
        offCamber: false,
      };
    }
  }
};

const commit = (b: Builder, spec: PieceSpec, traced: { pts: Pt[]; heading: number }): void => {
  const startS = b.pts.length - 1;
  b.pts.push(...traced.pts);
  b.heading = traced.heading;
  const endS = b.pts.length - 1;
  b.pieces.push({ type: spec.type, startS, endS, dir: spec.dir, offCamber: spec.offCamber });
  if (spec.sand) b.sandRanges.push([startS + spec.sand[0], startS + spec.sand[1]]);
};

const tryBuild = (seed: number): Builder | null => {
  const rng = mulberry32(seed);
  const targetLength = rng.range(430, 590);
  const b: Builder = { pts: [{ x: 0, z: 0 }], heading: 0, pieces: [], sandRanges: [] };

  const opening: PieceSpec = {
    type: 'straight',
    dir: 0,
    segments: [{ length: rng.range(42, 56), curvature: 0 }],
    offCamber: false,
  };
  commit(b, opening, tracePiece(last(b), b.heading, opening.segments));

  let lastType: PieceType = 'straight';
  let lastDir: -1 | 1 = rng.sign();
  let hairpins = 0;

  while (b.pts.length < targetLength - 45) {
    let placed = false;
    for (let attempt = 0; attempt < 12 && !placed; attempt++) {
      // A hairpin needs a braking straight in front of it; never stack two corners of the same kind.
      const weights: Record<PieceType, number> = {
        straight: lastType === 'straight' ? 1.2 : 3.2,
        sweeper: lastType === 'sweeper' ? 2.2 : 4,
        hairpin: lastType === 'straight' && hairpins < 2 ? 3.2 : 0,
        chicane: lastType === 'chicane' ? 0 : 1.6,
      };
      const order: PieceType[] = ['straight', 'sweeper', 'hairpin', 'chicane'];
      const type = order[rng.weighted(order.map((t) => weights[t]))] ?? 'straight';
      // snake left/right more often than not so the canyon winds instead of spiralling
      const dir: -1 | 1 = rng.next() < 0.68 ? (lastDir === 1 ? -1 : 1) : lastDir;
      const spec = makePiece(rng, type, dir);
      const traced = tracePiece(last(b), b.heading, spec.segments);
      if (collides(b.pts, traced.pts)) continue;
      commit(b, spec, traced);
      if (type !== 'straight') lastDir = dir;
      if (type === 'hairpin') hairpins++;
      lastType = type;
      placed = true;
    }
    if (!placed) return null;
  }

  const closing: PieceSpec = {
    type: 'straight',
    dir: 0,
    segments: [{ length: 30 + FINISH_RUNOFF, curvature: 0 }],
    offCamber: false,
  };
  const traced = tracePiece(last(b), b.heading, closing.segments);
  if (collides(b.pts, traced.pts)) return null;
  commit(b, closing, traced);

  // Every daily track must contain at least one real drift corner.
  if (!b.pieces.some((p) => p.type === 'hairpin' || p.type === 'sweeper')) return null;
  return b;
};

/** Guaranteed-valid fallback: an S-shaped canyon with one hairpin. */
const fallbackBuild = (): Builder => {
  const b: Builder = { pts: [{ x: 0, z: 0 }], heading: 0, pieces: [], sandRanges: [] };
  const specs: PieceSpec[] = [
    { type: 'straight', dir: 0, segments: [{ length: 50, curvature: 0 }], offCamber: false },
    { type: 'sweeper', dir: 1, segments: [{ length: 70 * DEG * 34, curvature: 1 / 34 }], offCamber: false },
    { type: 'straight', dir: 0, segments: [{ length: 45, curvature: 0 }], offCamber: false, sand: [15, 28] },
    { type: 'hairpin', dir: -1, segments: [{ length: 170 * DEG * 15, curvature: -1 / 15 }], offCamber: false },
    { type: 'straight', dir: 0, segments: [{ length: 40, curvature: 0 }], offCamber: false },
    { type: 'sweeper', dir: 1, segments: [{ length: 60 * DEG * 30, curvature: 1 / 30 }], offCamber: true },
    { type: 'straight', dir: 0, segments: [{ length: 30 + FINISH_RUNOFF, curvature: 0 }], offCamber: false },
  ];
  for (const spec of specs) commit(b, spec, tracePiece(last(b), b.heading, spec.segments));
  return b;
};

/**
 * Centripetal Catmull-Rom through control points, resampled to uniform arc length.
 * (Equivalent to THREE.CatmullRomCurve3 with curveType 'centripetal', but dependency-free.)
 */
const catmullRomResample = (control: Pt[], step: number): Pt[] => {
  const dense: Pt[] = [];
  const n = control.length;
  const get = (i: number): Pt => control[Math.min(n - 1, Math.max(0, i))] ?? { x: 0, z: 0 };
  for (let i = 0; i < n - 1; i++) {
    const p0 = i === 0 ? { x: 2 * get(0).x - get(1).x, z: 2 * get(0).z - get(1).z } : get(i - 1);
    const p1 = get(i);
    const p2 = get(i + 1);
    const p3 =
      i + 2 >= n ? { x: 2 * get(n - 1).x - get(n - 2).x, z: 2 * get(n - 1).z - get(n - 2).z } : get(i + 2);
    const tj = (a: Pt, b: Pt, t: number): number => t + Math.max(1e-4, Math.sqrt(Math.hypot(b.x - a.x, b.z - a.z)));
    const t0 = 0;
    const t1 = tj(p0, p1, t0);
    const t2 = tj(p1, p2, t1);
    const t3 = tj(p2, p3, t2);
    const sub = 12;
    for (let k = i === 0 ? 0 : 1; k <= sub; k++) {
      const t = t1 + ((t2 - t1) * k) / sub;
      const lerp = (a: Pt, b: Pt, ta: number, tb: number): Pt => {
        const w = (t - ta) / (tb - ta);
        return { x: a.x + (b.x - a.x) * w, z: a.z + (b.z - a.z) * w };
      };
      const a1 = lerp(p0, p1, t0, t1);
      const a2 = lerp(p1, p2, t1, t2);
      const a3 = lerp(p2, p3, t2, t3);
      const b1 = lerp(a1, a2, t0, t2);
      const b2 = lerp(a2, a3, t1, t3);
      dense.push(lerp(b1, b2, t1, t2));
    }
  }
  // uniform arc-length resample
  const out: Pt[] = [];
  const first = dense[0];
  if (!first) return out;
  out.push(first);
  let carried = 0;
  for (let i = 1; i < dense.length; i++) {
    const a = dense[i - 1];
    const b = dense[i];
    if (!a || !b) continue;
    const segLen = Math.hypot(b.x - a.x, b.z - a.z);
    let pos = step - carried;
    while (pos <= segLen) {
      const w = pos / segLen;
      out.push({ x: a.x + (b.x - a.x) * w, z: a.z + (b.z - a.z) * w });
      pos += step;
    }
    carried = segLen - (pos - step);
  }
  return out;
};

const smooth = (src: Float64Array, radius: number): Float64Array => {
  const out = new Float64Array(src.length);
  for (let i = 0; i < src.length; i++) {
    let sum = 0;
    let n = 0;
    for (let k = -radius; k <= radius; k++) {
      const v = src[i + k];
      if (v === undefined) continue;
      sum += v;
      n++;
    }
    out[i] = n > 0 ? sum / n : 0;
  }
  return out;
};

const cache = new Map<DayKey, Track>();

export const generateTrack = (day: DayKey): Track => {
  const cached = cache.get(day);
  if (cached) return cached;

  const seed = hashString(`downshift:${day}`);
  let built: Builder | null = null;
  for (let attempt = 0; attempt < 60 && !built; attempt++) {
    built = tryBuild(hashString(`downshift:${day}:${attempt}`));
  }
  const b = built ?? fallbackBuild();

  // control points every 6 m → Catmull-Rom → uniform 1 m samples
  const control: Pt[] = [];
  for (let i = 0; i < b.pts.length; i += 6) {
    const p = b.pts[i];
    if (p) control.push(p);
  }
  const tail = b.pts[b.pts.length - 1];
  if (tail && (b.pts.length - 1) % 6 !== 0) control.push(tail);
  const samples = catmullRomResample(control, SAMPLE_STEP);
  const count = samples.length;

  const x = new Float64Array(count);
  const z = new Float64Array(count);
  const s = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    const p = samples[i];
    x[i] = p?.x ?? 0;
    z[i] = p?.z ?? 0;
    s[i] = i * SAMPLE_STEP;
  }

  const heading = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    const a = Math.max(0, i - 1);
    const c = Math.min(count - 1, i + 1);
    heading[i] = Math.atan2((x[c] ?? 0) - (x[a] ?? 0), (z[c] ?? 0) - (z[a] ?? 0));
  }
  // unwrap so curvature is continuous
  for (let i = 1; i < count; i++) {
    let d = (heading[i] ?? 0) - (heading[i - 1] ?? 0);
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    heading[i] = (heading[i - 1] ?? 0) + d;
  }
  const rawCurv = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    const a = Math.max(0, i - 1);
    const c = Math.min(count - 1, i + 1);
    rawCurv[i] = ((heading[c] ?? 0) - (heading[a] ?? 0)) / Math.max(1, (c - a) * SAMPLE_STEP);
  }
  const curvature = smooth(rawCurv, 3);

  // Pieces were measured on the turtle path; map them onto the resampled arc length.
  const scale = count / Math.max(1, b.pts.length);
  const pieces: TrackPiece[] = b.pieces.map((p) => ({
    ...p,
    startS: Math.round(p.startS * scale),
    endS: Math.round(p.endS * scale),
  }));

  const offCamber = new Uint8Array(count);
  const rawBank = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    const k = curvature[i] ?? 0;
    rawBank[i] = Math.max(-0.09, Math.min(0.09, k * 1.6));
  }
  for (const p of pieces) {
    if (!p.offCamber) continue;
    for (let i = p.startS; i <= p.endS && i < count; i++) {
      offCamber[i] = 1;
      rawBank[i] = -p.dir * 0.11;
    }
  }
  const bank = smooth(rawBank, 8);

  const surface = new Uint8Array(count);
  for (const [a, c] of b.sandRanges) {
    for (let i = Math.round(a * scale); i <= Math.round(c * scale) && i < count; i++) surface[i] = SURFACE_SAND;
  }

  const rng = mulberry32(seed ^ 0x9e3779b9);
  const a1 = rng.range(0.9, 2.4);
  const f1 = (Math.PI * 2) / rng.range(150, 230);
  const p1 = rng.range(0, Math.PI * 2);
  const a2 = rng.range(0.3, 0.9);
  const f2 = (Math.PI * 2) / rng.range(55, 90);
  const p2 = rng.range(0, Math.PI * 2);
  const y = new Float64Array(count);
  const y0 = a1 * Math.sin(p1) + a2 * Math.sin(p2);
  for (let i = 0; i < count; i++) {
    const si = s[i] ?? 0;
    y[i] = a1 * Math.sin(si * f1 + p1) + a2 * Math.sin(si * f2 + p2) - y0;
  }

  // rally crests on the straights. The rolling hills above are far too gentle to leave the
  // ground under real gravity (lift-off needs v^2 * k > g), so a few sharp humps give honest
  // airtime: a light hop at 40 mph, a proper jump flat out. Separate RNG keeps old layouts intact.
  const crestRng = mulberry32(seed ^ 0x5bd1e995);
  const crestCount = 2 + Math.floor(crestRng.next() * 3);
  const crests: number[] = [];
  const lastS = (count - 1) * SAMPLE_STEP - FINISH_RUNOFF;
  for (let tries = 0; tries < 200 && crests.length < crestCount; tries++) {
    const half = crestRng.range(12, 16);
    const height = crestRng.range(1.2, 2.2);
    const c = crestRng.range(START_S + 45, lastS - 30);
    if (crests.some((o) => Math.abs(o - c) < 65)) continue;
    const i0 = Math.max(0, Math.round((c - half - 14) / SAMPLE_STEP));
    const i1 = Math.min(count - 1, Math.round((c + half + 14) / SAMPLE_STEP));
    let straight = true;
    for (let i = i0; i <= i1 && straight; i++) straight = Math.abs(curvature[i] ?? 0) < 0.022;
    if (!straight) continue;
    crests.push(c);
    for (let i = i0; i <= i1; i++) {
      const u = ((s[i] ?? 0) - c) / half;
      if (Math.abs(u) < 1) y[i] = (y[i] ?? 0) + height * 0.5 * (1 + Math.cos(Math.PI * u));
    }
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < count; i++) {
    const xi = x[i] ?? 0;
    const zi = z[i] ?? 0;
    if (xi < minX) minX = xi;
    if (xi > maxX) maxX = xi;
    if (zi < minZ) minZ = zi;
    if (zi > maxZ) maxZ = zi;
  }

  const length = (count - 1) * SAMPLE_STEP;
  const finishS = length - FINISH_RUNOFF;
  const raceLength = finishS - START_S;
  const track: Track = {
    day,
    seed,
    count,
    x,
    z,
    y,
    heading,
    curvature,
    bank,
    s,
    surface,
    offCamber,
    length,
    startS: START_S,
    finishS,
    splitS: [START_S + raceLength / 3, START_S + (raceLength * 2) / 3],
    pieces,
    bounds: { minX, maxX, minZ, maxZ },
  };
  cache.set(day, track);
  return track;
};

export type TrackPose = { x: number; y: number; z: number; heading: number };

/** Position on the centerline at arc length s. */
export const poseAt = (track: Track, s: number): TrackPose => {
  const f = Math.max(0, Math.min(track.count - 1.0001, s / SAMPLE_STEP));
  const i = Math.floor(f);
  const w = f - i;
  const lerp = (arr: Float64Array): number => (arr[i] ?? 0) * (1 - w) + (arr[i + 1] ?? 0) * w;
  return { x: lerp(track.x), y: lerp(track.y), z: lerp(track.z), heading: lerp(track.heading) };
};

export type TrackLocation = {
  /** Nearest sample index. */
  index: number;
  /** Continuous arc length of the projection. */
  s: number;
  /** Signed distance from centerline, positive = right. */
  lateral: number;
};

/**
 * Fast nearest-point queries using a hint (previous index) with a spatial-hash fallback.
 */
export class TrackLocator {
  private readonly track: Track;
  private readonly cell = 12;
  private readonly grid = new Map<number, number[]>();

  constructor(track: Track) {
    this.track = track;
    for (let i = 0; i < track.count; i++) {
      const key = this.key(Math.floor((track.x[i] ?? 0) / this.cell), Math.floor((track.z[i] ?? 0) / this.cell));
      const bucket = this.grid.get(key);
      if (bucket) bucket.push(i);
      else this.grid.set(key, [i]);
    }
  }

  private key(cx: number, cz: number): number {
    return (cx + 4096) * 8192 + (cz + 4096);
  }

  private distSq(i: number, px: number, pz: number): number {
    const dx = px - (this.track.x[i] ?? 0);
    const dz = pz - (this.track.z[i] ?? 0);
    return dx * dx + dz * dz;
  }

  locate(px: number, pz: number, hint = -1): TrackLocation {
    const t = this.track;
    let best = -1;
    let bestD = Infinity;
    if (hint >= 0) {
      const lo = Math.max(0, hint - 25);
      const hi = Math.min(t.count - 1, hint + 25);
      for (let i = lo; i <= hi; i++) {
        const d = this.distSq(i, px, pz);
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      }
    }
    if (best < 0 || bestD > (WALL + 4) * (WALL + 4)) {
      const cx = Math.floor(px / this.cell);
      const cz = Math.floor(pz / this.cell);
      for (let ox = -1; ox <= 1; ox++) {
        for (let oz = -1; oz <= 1; oz++) {
          const bucket = this.grid.get(this.key(cx + ox, cz + oz));
          if (!bucket) continue;
          for (const i of bucket) {
            const d = this.distSq(i, px, pz);
            if (d < bestD) {
              bestD = d;
              best = i;
            }
          }
        }
      }
    }
    if (best < 0) {
      for (let i = 0; i < t.count; i++) {
        const d = this.distSq(i, px, pz);
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      }
    }
    const h = t.heading[best] ?? 0;
    const dx = px - (t.x[best] ?? 0);
    const dz = pz - (t.z[best] ?? 0);
    const along = dx * Math.sin(h) + dz * Math.cos(h);
    const lateral = dx * -Math.cos(h) + dz * Math.sin(h);
    return { index: best, s: (t.s[best] ?? 0) + along, lateral };
  }
}

/** Compact polyline for 2D minimaps (every `stride` samples). */
export const minimapPoints = (track: Track, stride = 5): Array<[number, number]> => {
  const out: Array<[number, number]> = [];
  for (let i = 0; i < track.count; i += stride) out.push([track.x[i] ?? 0, track.z[i] ?? 0]);
  out.push([track.x[track.count - 1] ?? 0, track.z[track.count - 1] ?? 0]);
  return out;
};
