// Shared by the client, the Devvit server and the local harness: board constants,
// the day number, the daily squiggles and ink accounting.

export type Pt = { x: number; y: number };
export type Placement = { x: number; y: number; rot: number };
export type Squiggle = { points: Pt[]; color: string };
/** Flat [x0, y0, x1, y1, ...] in board units. */
export type Stroke = number[];

export const BOARD = 1000;
export const INK_LIMIT = 6100;
export const MIN_STROKE = 10;
export const TITLE_MAX = 40;
export const EDGE = 12;
export const COLORS = ['#d6336c', '#1c7ed6', '#f08c00'];
/** How long each Blotch stays open for entries and votes after it is posted. */
export const OPEN_MS = 24 * 3600 * 1000;

/** Each Blotch has a number (#1, #2, ...) and is open from `created` until `closes`. */
export type BlotchMeta = { num: number; created: number; closes: number };
export const isNum = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 1;
export const isOpen = (m: BlotchMeta | null | undefined, now = Date.now()): boolean => !!m && now < m.closes;

const EPOCH = Date.parse('2026-11-26T00:00:00Z');
const ROLLOVER_MS = 4 * 3600 * 1000;
const DAY_MS = 86400000;

export function dayNumber(now = Date.now()): number {
  return Math.floor((now - ROLLOVER_MS - EPOCH) / DAY_MS) + 1;
}

export function msUntilNextDay(now = Date.now()): number {
  const next = EPOCH + dayNumber(now) * DAY_MS + ROLLOVER_MS;
  return Math.max(0, next - now);
}

// Small seeded PRNG (mulberry32).
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const between = (r: () => number, lo: number, hi: number) => lo + r() * (hi - lo);

function shuffle<T>(r: () => number, list: T[]): T[] {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

// Catmull-Rom through the control points.
function smooth(pts: Pt[], steps: number): Pt[] {
  if (pts.length < 3) return pts.slice();
  const p = [pts[0]!, ...pts, pts[pts.length - 1]!];
  const out: Pt[] = [];
  for (let i = 1; i < p.length - 2; i++) {
    const [a, b, c, d] = [p[i - 1]!, p[i]!, p[i + 1]!, p[i + 2]!];
    for (let s = 0; s < steps; s++) {
      const t = s / steps, t2 = t * t, t3 = t2 * t;
      const f = (k: 'x' | 'y') =>
        0.5 * (2 * b[k] + (-a[k] + c[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t2 + (-a[k] + 3 * b[k] - 3 * c[k] + d[k]) * t3);
      out.push({ x: f('x'), y: f('y') });
    }
  }
  out.push(pts[pts.length - 1]!);
  return out;
}

// Drift wave: a meandering smooth line.
function driftWave(r: () => number): Pt[] {
  const n = 5 + Math.floor(r() * 2);
  const pts: Pt[] = [];
  let ang = between(r, 0, Math.PI * 2);
  let p = { x: 0, y: 0 };
  for (let i = 0; i < n; i++) {
    pts.push(p);
    ang += between(r, -1.2, 1.2);
    const len = between(r, 55, 105);
    p = { x: p.x + Math.cos(ang) * len, y: p.y + Math.sin(ang) * len };
  }
  return smooth(pts, 14);
}

// Spring coil: loops travelling along a line.
function springCoil(r: () => number): Pt[] {
  const loops = 1 + Math.floor(r() * 2);
  const step = between(r, 16, 30);
  const rad = between(r, 38, 62);
  const lean = between(r, -0.3, 0.3);
  const end = Math.PI * 2 * loops + between(r, 0.5, 1.7);
  const pts: Pt[] = [];
  for (let t = 0; t <= end; t += 0.12) {
    pts.push({ x: step * t - rad * Math.sin(t), y: -rad * Math.cos(t) + lean * step * t });
  }
  return pts;
}

// Lightning zigzag: sharp corners, mostly alternating turns.
function lightning(r: () => number): Pt[] {
  const n = 4 + Math.floor(r() * 3);
  const pts: Pt[] = [{ x: 0, y: 0 }];
  let ang = between(r, 0, Math.PI * 2);
  let dir = 1;
  for (let i = 0; i < n; i++) {
    ang += dir * between(r, 1.5, 2.6);
    if (r() < 0.75) dir = -dir;
    const len = between(r, 50, 110);
    const last = pts[pts.length - 1]!;
    pts.push({ x: last.x + Math.cos(ang) * len, y: last.y + Math.sin(ang) * len });
  }
  return pts;
}

function normalise(pts: Pt[], size: number): Pt[] {
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const k = size / Math.max(x1 - x0, y1 - y0, 1);
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  return pts.map((p) => ({ x: +((p.x - cx) * k).toFixed(2), y: +((p.y - cy) * k).toFixed(2) }));
}

const cache = new Map<string, Squiggle[]>();
/** The three squiggles of Blotch #num (seeded by its number). */
export function squigglesFor(num: number): Squiggle[] {
  const ck = `${num}`;
  const hit = cache.get(ck);
  if (hit) return hit;
  const r = rng(Math.imul(num, 2654435761) ^ 0xb10c4);
  const list = shuffle(r, [driftWave, springCoil, lightning]).map((gen, i) => ({
    points: normalise(gen(r), between(r, 190, 290)),
    color: COLORS[i]!,
  }));
  cache.set(ck, list);
  return list;
}

export function startPlacements(num: number): Placement[] {
  const r = rng(Math.imul(num, 40503) + 11);
  return [
    { x: 250, y: 280, rot: between(r, -0.4, 0.4) },
    { x: 735, y: 320, rot: between(r, -0.4, 0.4) },
    { x: 495, y: 715, rot: between(r, -0.4, 0.4) },
  ];
}

export function place(p: Pt, at: Placement): Pt {
  const c = Math.cos(at.rot), s = Math.sin(at.rot);
  return { x: at.x + p.x * c - p.y * s, y: at.y + p.x * s + p.y * c };
}

export const placed = (sq: Squiggle, at: Placement): Pt[] => sq.points.map((p) => place(p, at));
export const radius = (sq: Squiggle): number => Math.max(...sq.points.map((p) => Math.hypot(p.x, p.y)));

export function strokeLength(s: Stroke): number {
  let len = 0;
  for (let i = 2; i < s.length; i += 2) len += Math.hypot(s[i]! - s[i - 2]!, s[i + 1]! - s[i - 1]!);
  return len;
}
export const strokeCost = (s: Stroke): number => Math.max(strokeLength(s), MIN_STROKE);
export const inkUsed = (strokes: Stroke[]): number => strokes.reduce((t, s) => t + strokeCost(s), 0);

/** Trims strokes so their total ink is `limit` (for timelapse replays). */
export function trimInk(strokes: Stroke[], limit: number): Stroke[] {
  const out: Stroke[] = [];
  let left = limit;
  for (const s of strokes) {
    if (left <= 0) break;
    const t = [s[0]!, s[1]!];
    for (let i = 2; i < s.length; i += 2) {
      const d = Math.hypot(s[i]! - s[i - 2]!, s[i + 1]! - s[i - 1]!);
      if (d > left) {
        const k = left / d;
        t.push(s[i - 2]! + (s[i]! - s[i - 2]!) * k, s[i - 1]! + (s[i + 1]! - s[i - 1]!) * k);
        left = 0;
        break;
      }
      left -= d;
      t.push(s[i]!, s[i + 1]!);
    }
    if (s.length <= 2) left -= MIN_STROKE;
    out.push(t);
  }
  return out;
}

/** Smoothed pick rate: how often a drawing wins the ballots it's on. */
export const score = (wins: number, shown: number): number => (wins + 1) / (shown + 3);
export const points = (wins: number, shown: number): number => Math.round(score(wins, shown) * 1000);
