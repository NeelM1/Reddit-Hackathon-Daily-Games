import { hashString, mulberry32, type Rng } from './rng';

/**
 * Daily hole generator. A hole is a chain of grid cells (CELL units square) from tee to cup on a
 * floating island. Walls run along every cell edge that does not connect to the previous or next
 * cell, turn cells get a 45° bank in their outer corner, and features (windmill, brook + bridge,
 * sand, bumpers, a mound) are dropped onto suitable cells. Everything is derived from the seed,
 * so the browser, the server validator and the local bots all see the same hole.
 */

export const CELL = 3;
const H = CELL / 2;

export type Dir = 0 | 1 | 2 | 3; // +x, +z, -x, -z
export const DIRS: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
];
const opposite = (d: Dir): Dir => ((d + 2) % 4) as Dir;

export type Seg = { ax: number; az: number; bx: number; bz: number; /** part of the windmill base (drawn as masonry, not a rail) */ mill?: boolean };
export type Circle = { x: number; z: number; r: number };
export type Rect = { minX: number; maxX: number; minZ: number; maxZ: number };
export type Mound = { x: number; z: number; r: number; h: number };

export type CellInfo = {
  gx: number;
  gz: number;
  x: number;
  z: number;
  /** side that leads back toward the tee (null on the tee cell) */
  toPrev: Dir | null;
  /** side that leads on toward the cup (null on the cup cell) */
  toNext: Dir | null;
  feature: 'none' | 'windmill' | 'brook' | 'sand' | 'bumpers' | 'mound';
};

export type Windmill = {
  x: number;
  z: number;
  /** direction of travel through the tunnel (unit) */
  ux: number;
  uz: number;
  /** the blade gate across the upstream tunnel mouth */
  gate: Seg;
  tunnel: number;
  depth: number;
};

export type Theme = 'meadow' | 'autumn' | 'blossom' | 'frost';

export type Course = {
  key: string;
  name: string;
  par: number;
  theme: Theme;
  cells: CellInfo[];
  walls: Seg[];
  bumpers: Circle[];
  sand: Rect[];
  water: Rect[];
  bridges: Rect[];
  mounds: Mound[];
  windmill: Windmill | null;
  tee: { x: number; z: number };
  cup: { x: number; z: number };
  bounds: Rect;
};

type Options = { forceWindmill?: boolean; forceBrook?: boolean; minCells?: number; maxCells?: number };

/* ───────────────────────────── path ───────────────────────────── */

const GRID_W = 6;
const GRID_H = 5;

const tryPath = (rng: Rng, length: number): Array<[number, number]> | null => {
  const start: [number, number] = [rng.int(0, GRID_W - 1), rng.int(0, GRID_H - 1)];
  const path: Array<[number, number]> = [start];
  const used = new Set([`${start[0]},${start[1]}`]);
  let dir = rng.int(0, 3) as Dir;
  let guard = 0;
  while (path.length < length && guard++ < 60) {
    const run = rng.int(1, 3);
    const options: Dir[] = path.length === 1 ? [dir] : [((dir + 1) % 4) as Dir, ((dir + 3) % 4) as Dir];
    if (path.length > 1 && rng.next() < 0.25) options.unshift(dir);
    let moved = false;
    for (const d of options) {
      const [dx, dz] = DIRS[d] ?? [0, 0];
      const cells: Array<[number, number]> = [];
      let [cx, cz] = path[path.length - 1] ?? start;
      let ok = true;
      for (let i = 0; i < run && path.length + cells.length < length; i++) {
        cx += dx;
        cz += dz;
        if (cx < 0 || cz < 0 || cx >= GRID_W || cz >= GRID_H || used.has(`${cx},${cz}`)) {
          ok = false;
          break;
        }
        cells.push([cx, cz]);
      }
      if (!ok || cells.length === 0) continue;
      for (const c of cells) {
        path.push(c);
        used.add(`${c[0]},${c[1]}`);
      }
      dir = d;
      moved = true;
      break;
    }
    if (!moved) return null;
  }
  return path.length === length ? path : null;
};

const dirBetween = (a: [number, number], b: [number, number]): Dir => {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  if (dx === 1) return 0;
  if (dz === 1) return 1;
  if (dx === -1) return 2;
  return 3;
};

/* ───────────────────────────── names ───────────────────────────── */

const NAMES: Record<string, string[]> = {
  windmill: ['Windmill Way', 'Mill Run', 'Sails Alley', 'Old Mill Lane', 'Blade Runner Row', 'Whirligig Walk'],
  brook: ['Brook Crossing', 'Plank Pass', 'Trickle Trail', 'Footbridge Fork', 'Creekside Cut'],
  sand: ['Sandy Shuffle', 'Dune Dash', 'Bunker Bend', 'Beach Break'],
  bumpers: ['Pinball Path', 'Bumper Lane', 'Ricochet Row', 'Peg Parade'],
  mound: ['Hummock Hill', 'Molehill Mile', 'Knoll Nook', 'Bump in the Road'],
  none: ['Shady Grove', 'Picnic Point', 'Lazy Loop', 'Sunny Side', 'Hedge Hollow'],
};

/* ───────────────────────────── build ───────────────────────────── */

const segKey = (s: Seg): string => {
  const a = `${s.ax.toFixed(3)},${s.az.toFixed(3)}`;
  const b = `${s.bx.toFixed(3)},${s.bz.toFixed(3)}`;
  return a < b ? `${a}|${b}` : `${b}|${a}`;
};

const rectAround = (cx: number, cz: number, ux: number, uz: number, along: [number, number], across: [number, number]): Rect => {
  // u = travel axis, v = perpendicular; along/across are [min,max] offsets in that frame
  const vx = -uz;
  const vz = ux;
  const xs: number[] = [];
  const zs: number[] = [];
  for (const a of along)
    for (const c of across) {
      xs.push(cx + ux * a + vx * c);
      zs.push(cz + uz * a + vz * c);
    }
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) };
};

const rectSegs = (r: Rect): Seg[] => [
  { ax: r.minX, az: r.minZ, bx: r.maxX, bz: r.minZ },
  { ax: r.maxX, az: r.minZ, bx: r.maxX, bz: r.maxZ },
  { ax: r.maxX, az: r.maxZ, bx: r.minX, bz: r.maxZ },
  { ax: r.minX, az: r.maxZ, bx: r.minX, bz: r.minZ },
];

/* ───────────────────────────── spec ───────────────────────────── */

/**
 * A hole as data: the cell chain plus what sits on each cell. The daily generator rolls one of these
 * from the date, the hole builder lets a player draw one, and buildCourse turns either into the
 * playable Course. Small enough to store as JSON alongside a post.
 */
export type FeatureSpec =
  | { k: 'windmill' }
  /** o: footbridge offset across the lane (-0.55..0.55) */
  | { k: 'brook'; o: number }
  | { k: 'sand' }
  /** l: post layout 0 (one), 1 (pair), 2 (three) */
  | { k: 'bumpers'; l: 0 | 1 | 2 }
  /** dx, dz: hump offset from the cell centre (-0.3..0.3) */
  | { k: 'mound'; dx: number; dz: number };

export type FeatureKind = FeatureSpec['k'];

export type HoleSpec = {
  v: 1;
  name: string;
  theme: Theme;
  par: number;
  path: Array<[number, number]>;
  /** one entry per path cell */
  feats: Array<FeatureSpec | null>;
  /** cup offset across the last cell (-0.4..0.4) */
  cupShift: number;
  /** a small bunker beside the cup: side -1/1, or 0 for none */
  cupSand: -1 | 0 | 1;
};

export const GRID_COLS = GRID_W;
export const GRID_ROWS = GRID_H;
export const THEME_LIST: readonly Theme[] = ['meadow', 'autumn', 'blossom', 'frost'];
const THEMES = THEME_LIST;

export type CellShape = 'end' | 'straight' | 'turn';

/** Cell shape along a path: 'end' (tee or cup), 'straight' or 'turn'. */
export const cellShape = (path: ReadonlyArray<readonly [number, number]>, i: number): CellShape => {
  const a = path[i - 1];
  const b = path[i + 1];
  if (!a || !b || !path[i]) return 'end';
  return a[0] === b[0] || a[1] === b[1] ? 'straight' : 'turn';
};

/** Which features a cell of this shape can hold. */
export const featureFits = (k: FeatureKind, shape: CellShape): boolean => (k === 'sand' ? shape === 'turn' : shape === 'straight');

/** Par for a player-built hole: the daily rule for short holes, then +1 per extra stretch of lane. */
export const builderPar = (spec: Pick<HoleSpec, 'path' | 'feats'>): number => {
  const n = spec.path.length;
  const mill = spec.feats.some((f) => f?.k === 'windmill');
  const brook = spec.feats.some((f) => f?.k === 'brook');
  let par = n <= 7 && !mill && !brook ? 2 : 3;
  if (mill) par++;
  if (n >= 11) par++;
  if (n >= 17) par++;
  if (n >= 23) par++;
  return Math.min(7, par);
};

export const NAME_MAX = 28;
/** Letters, digits, spaces and a little punctuation; collapses whitespace. */
export const cleanName = (raw: string): string =>
  raw
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N} '&!?.,:-]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, NAME_MAX)
    .trim();

const num = (v: unknown, lo: number, hi: number): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : null);

/** Parse and check an untrusted spec (from a player or from storage). Returns a clean copy or a reason. */
export const validateSpec = (raw: unknown): { ok: true; spec: HoleSpec } | { ok: false; reason: string } => {
  if (!raw || typeof raw !== 'object') return { ok: false, reason: 'No hole' };
  const r = raw as Record<string, unknown>;
  const name = typeof r.name === 'string' ? cleanName(r.name) : '';
  if (!name) return { ok: false, reason: 'Give your hole a name' };
  const theme = THEMES.find((t) => t === r.theme);
  if (!theme) return { ok: false, reason: 'Unknown theme' };
  if (!Array.isArray(r.path) || !Array.isArray(r.feats)) return { ok: false, reason: 'Broken hole' };
  const path: Array<[number, number]> = [];
  const seen = new Set<string>();
  for (const c of r.path as unknown[]) {
    if (!Array.isArray(c) || c.length !== 2) return { ok: false, reason: 'Broken lane' };
    const [x, z] = c as unknown[];
    if (typeof x !== 'number' || typeof z !== 'number' || !Number.isInteger(x) || !Number.isInteger(z)) return { ok: false, reason: 'Broken lane' };
    if (x < 0 || z < 0 || x >= GRID_W || z >= GRID_H) return { ok: false, reason: 'The lane leaves the island' };
    const k = `${x},${z}`;
    if (seen.has(k)) return { ok: false, reason: 'The lane crosses itself' };
    const prev = path[path.length - 1];
    if (prev && Math.abs(prev[0] - x) + Math.abs(prev[1] - z) !== 1) return { ok: false, reason: 'The lane has a gap' };
    seen.add(k);
    path.push([x, z]);
  }
  if (path.length < 3) return { ok: false, reason: 'Make the lane at least 3 tiles long' };
  const rawFeats = r.feats as unknown[];
  if (rawFeats.length !== path.length) return { ok: false, reason: 'Broken features' };
  const feats: Array<FeatureSpec | null> = [];
  let mills = 0;
  for (let i = 0; i < path.length; i++) {
    const f = rawFeats[i];
    if (f === null || f === undefined) {
      feats.push(null);
      continue;
    }
    if (typeof f !== 'object') return { ok: false, reason: 'Broken features' };
    const k: unknown = Reflect.get(f, 'k');
    if (k !== 'windmill' && k !== 'brook' && k !== 'sand' && k !== 'bumpers' && k !== 'mound') return { ok: false, reason: 'Unknown feature' };
    if (!featureFits(k, cellShape(path, i))) return { ok: false, reason: k === 'sand' ? 'Sand traps sit on bends' : `The ${k} needs a straight tile` };
    if (k === 'windmill') {
      if (++mills > 1) return { ok: false, reason: 'One windmill per hole' };
      feats.push({ k });
    } else if (k === 'sand') feats.push({ k });
    else if (k === 'brook') {
      const o = num(Reflect.get(f, 'o'), -0.55, 0.55);
      if (o === null) return { ok: false, reason: 'Broken brook' };
      feats.push({ k, o });
    } else if (k === 'bumpers') {
      const l: unknown = Reflect.get(f, 'l');
      if (l !== 0 && l !== 1 && l !== 2) return { ok: false, reason: 'Broken bumpers' };
      feats.push({ k, l });
    } else {
      const dx = num(Reflect.get(f, 'dx'), -0.3, 0.3);
      const dz = num(Reflect.get(f, 'dz'), -0.3, 0.3);
      if (dx === null || dz === null) return { ok: false, reason: 'Broken mound' };
      feats.push({ k, dx, dz });
    }
  }
  const cupShift = num(r.cupShift ?? 0, -0.4, 0.4);
  const cupSand = r.cupSand ?? 0;
  if (cupShift === null || (cupSand !== -1 && cupSand !== 0 && cupSand !== 1)) return { ok: false, reason: 'Broken cup' };
  const par = num(r.par, 2, 7);
  if (par === null || !Number.isInteger(par)) return { ok: false, reason: 'Bad par' };
  return { ok: true, spec: { v: 1, name, theme, par, path, feats, cupShift, cupSand } };
};

/* ───────────────────────────── daily roll ───────────────────────────── */

/** Roll the day's hole spec. The rng draws happen in a fixed order so a date always gives the same hole. */
export const rollSpec = (key: string, opts: Options = {}): HoleSpec => {
  const rng = mulberry32(hashString(`puttergeist:${key}`));
  const minCells = opts.minCells ?? 7;
  const maxCells = opts.maxCells ?? 11;

  let grid: Array<[number, number]> | null = null;
  for (let i = 0; i < 400 && !grid; i++) grid = tryPath(rng, rng.int(minCells, maxCells));
  const path: Array<[number, number]> = grid ?? [0, 1, 2, 3, 4, 5].map((i): [number, number] => [i, 2]);
  const feats: Array<FeatureSpec | null> = path.map(() => null);
  const shape = (i: number) => cellShape(path, i);

  const straightIdx = path.map((_, i) => (shape(i) === 'straight' && i >= 2 && i <= path.length - 2 ? i : -1)).filter((i) => i >= 0);
  const takeStraight = (): number | null => {
    const free = straightIdx.filter((i) => !feats[i] && !feats[i - 1] && !feats[i + 1]);
    if (!free.length) return null;
    return free[rng.int(0, free.length - 1)] ?? null;
  };

  let mill = false;
  let brook = false;
  if (opts.forceWindmill || rng.next() < 0.6) {
    const i = takeStraight();
    if (i !== null) {
      feats[i] = { k: 'windmill' };
      mill = true;
    }
  }
  if (opts.forceBrook || rng.next() < 0.5) {
    const i = takeStraight();
    if (i !== null) {
      feats[i] = { k: 'brook', o: rng.range(-0.55, 0.55) };
      brook = true;
    }
  }
  const turns = path.map((_, i) => (shape(i) === 'turn' && !feats[i] ? i : -1)).filter((i) => i >= 0);
  const sandCount = rng.next() < 0.75 ? rng.int(1, 2) : 0;
  let sands = 0;
  for (let n = 0; n < sandCount && turns.length; n++) {
    const pick = turns.splice(rng.int(0, turns.length - 1), 1)[0];
    if (pick === undefined) continue;
    feats[pick] = { k: 'sand' };
    sands++;
  }
  let bumpers = false;
  if (rng.next() < 0.55) {
    const i = takeStraight();
    if (i !== null) {
      feats[i] = { k: 'bumpers', l: rng.int(0, 2) as 0 | 1 | 2 };
      bumpers = true;
    }
  }
  let mound = false;
  if (rng.next() < 0.45) {
    const i = takeStraight();
    if (i !== null) {
      const dx = rng.range(-0.3, 0.3);
      const dz = rng.range(-0.3, 0.3);
      feats[i] = { k: 'mound', dx, dz };
      mound = true;
    }
  }
  // the cup slides across its cell; two draws keep the historical sequence (only one applies)
  const last = path[path.length - 1] ?? [0, 0];
  const before = path[path.length - 2] ?? last;
  const alongX = last[0] !== before[0];
  const r1 = rng.range(-0.4, 0.4);
  const r2 = rng.range(-0.4, 0.4);
  const cupShift = alongX ? r2 : r1;
  let cupSand: -1 | 0 | 1 = 0;
  if (path.length >= 8 && rng.next() < 0.3) cupSand = rng.sign() as -1 | 1;

  const short = path.length <= 7 && !mill && !brook;
  const par = short ? 2 : 3 + (mill || path.length >= 10 ? 1 : 0);
  const headline = mill ? 'windmill' : brook ? 'brook' : bumpers ? 'bumpers' : mound ? 'mound' : sands || cupSand ? 'sand' : 'none';
  const pool = NAMES[headline] ?? NAMES.none ?? ['Hole'];
  const name = pool[rng.int(0, pool.length - 1)] ?? 'Hole';
  const theme = THEMES[rng.int(0, THEMES.length - 1)] ?? 'meadow';
  return { v: 1, name, theme, par, path, feats, cupShift, cupSand };
};

/* ───────────────────────────── build ───────────────────────────── */

export const buildCourse = (spec: HoleSpec, key: string): Course => {
  const grid = spec.path;
  const gxs = grid.map((c) => c[0]);
  const gzs = grid.map((c) => c[1]);
  const ox = ((Math.min(...gxs) + Math.max(...gxs)) / 2) * CELL;
  const oz = ((Math.min(...gzs) + Math.max(...gzs)) / 2) * CELL;

  const cells: CellInfo[] = grid.map((g, i) => {
    const prev = grid[i - 1];
    const next = grid[i + 1];
    return {
      gx: g[0],
      gz: g[1],
      x: g[0] * CELL - ox,
      z: g[1] * CELL - oz,
      toPrev: prev ? dirBetween(g, prev) : null,
      toNext: next ? dirBetween(g, next) : null,
      feature: spec.feats[i]?.k ?? 'none',
    };
  });

  const isTurn = (c: CellInfo) => c.toPrev !== null && c.toNext !== null && c.toNext !== opposite(c.toPrev);

  /* walls */
  const wallMap = new Map<string, Seg>();
  const addWall = (s: Seg) => wallMap.set(segKey(s), s);
  const CHAMFER = 1.05;
  for (const c of cells) {
    const open = new Set<Dir>();
    if (c.toPrev !== null) open.add(c.toPrev);
    if (c.toNext !== null) open.add(c.toNext);
    const closed = ([0, 1, 2, 3] as Dir[]).filter((d) => !open.has(d));
    const turn = isTurn(c);
    for (const d of closed) {
      const [nx, nz] = DIRS[d] ?? [0, 0];
      // edge from -H..H along the perpendicular p
      const px = -nz;
      const pz = nx;
      let t0 = -H;
      let t1 = H;
      if (turn) {
        // shorten toward the outer corner shared with the other closed side
        for (const o of closed) {
          if (o === d) continue;
          const [qx, qz] = DIRS[o] ?? [0, 0];
          const along = qx * px + qz * pz;
          if (along > 0) t1 = H - CHAMFER;
          else if (along < 0) t0 = -H + CHAMFER;
        }
      }
      addWall({
        ax: c.x + nx * H + px * t0,
        az: c.z + nz * H + pz * t0,
        bx: c.x + nx * H + px * t1,
        bz: c.z + nz * H + pz * t1,
      });
    }
    if (turn && closed.length === 2) {
      const [d1, d2] = closed as [Dir, Dir];
      const [ax, az] = DIRS[d1] ?? [0, 0];
      const [bx, bz] = DIRS[d2] ?? [0, 0];
      addWall({
        ax: c.x + ax * H + bx * (H - CHAMFER),
        az: c.z + az * H + bz * (H - CHAMFER),
        bx: c.x + bx * H + ax * (H - CHAMFER),
        bz: c.z + bz * H + az * (H - CHAMFER),
      });
    }
  }

  /* features, built in the generator's historical order so float sums and wall order never change */
  const bumpers: Circle[] = [];
  const sand: Rect[] = [];
  const water: Rect[] = [];
  const bridges: Rect[] = [];
  const mounds: Mound[] = [];
  let windmill: Windmill | null = null;
  const travel = (c: CellInfo): readonly [number, number] => DIRS[c.toNext ?? 0] ?? [1, 0];

  const order: FeatureKind[] = ['windmill', 'brook', 'sand', 'bumpers', 'mound'];
  for (const kind of order) {
    cells.forEach((c, i) => {
      const f = spec.feats[i];
      if (!f || f.k !== kind) return;
      const [ux, uz] = travel(c);
      const vx = -uz;
      const vz = ux;
      if (f.k === 'windmill') {
        const tunnel = 1.05;
        const depth = 1.0;
        for (const side of [-1, 1]) {
          const block = rectAround(c.x, c.z, ux, uz, [-depth / 2, depth / 2], side < 0 ? [-H, -tunnel / 2] : [tunnel / 2, H]);
          for (const s of rectSegs(block)) addWall({ ...s, mill: true });
        }
        const fx = c.x - ux * (depth / 2);
        const fz = c.z - uz * (depth / 2);
        windmill = {
          x: c.x,
          z: c.z,
          ux,
          uz,
          tunnel,
          depth,
          gate: { ax: fx - vx * (tunnel / 2), az: fz - vz * (tunnel / 2), bx: fx + vx * (tunnel / 2), bz: fz + vz * (tunnel / 2) },
        };
      } else if (f.k === 'brook') {
        const bw = 1.15;
        water.push(rectAround(c.x, c.z, ux, uz, [-0.55, 0.55], [-H, f.o - bw / 2]));
        water.push(rectAround(c.x, c.z, ux, uz, [-0.55, 0.55], [f.o + bw / 2, H]));
        bridges.push(rectAround(c.x, c.z, ux, uz, [-0.75, 0.75], [f.o - bw / 2, f.o + bw / 2]));
      } else if (f.k === 'sand') {
        if (c.toPrev === null || c.toNext === null) return;
        // outer corner = opposite of both open sides
        const [ax, az] = DIRS[opposite(c.toPrev)] ?? [0, 0];
        const [bx, bz] = DIRS[opposite(c.toNext)] ?? [0, 0];
        const cx = c.x + (ax + bx) * 0.55;
        const cz = c.z + (az + bz) * 0.55;
        const s = 0.75;
        sand.push({ minX: cx - s, maxX: cx + s, minZ: cz - s, maxZ: cz + s });
      } else if (f.k === 'bumpers') {
        const spots: Array<[number, number]> =
          f.l === 0 ? [[0, 0]] : f.l === 1 ? [[-0.5, -0.6], [0.5, 0.6]] : [[-0.6, 0], [0.4, -0.75], [0.4, 0.75]];
        for (const [a, b] of spots) bumpers.push({ x: c.x + ux * a + vx * b, z: c.z + uz * a + vz * b, r: 0.32 });
      } else {
        mounds.push({ x: c.x + f.dx, z: c.z + f.dz, r: 1.25, h: 0.32 });
      }
    });
  }

  const first = cells[0] ?? { x: 0, z: 0, toNext: 0 as Dir };
  const last = cells[cells.length - 1] ?? first;
  const [tx, tz] = DIRS[first.toNext ?? 0] ?? [1, 0];
  const lastIn = 'toPrev' in last && last.toPrev !== null ? last.toPrev : 2;
  const [lx, lz] = DIRS[opposite(lastIn as Dir)] ?? [1, 0];
  const tee = { x: first.x - tx * 0.7, z: first.z - tz * 0.7 };
  const cup = { x: last.x + lx * 0.45 + spec.cupShift * Math.abs(lz), z: last.z + lz * 0.45 + spec.cupShift * Math.abs(lx) };
  // a shallow bowl around the cup helps good putts drop
  mounds.push({ x: cup.x, z: cup.z, r: 0.95, h: -0.07 });

  if (spec.cupSand !== 0) {
    const side = spec.cupSand;
    const vx = -lz * side;
    const vz = lx * side;
    const cx = last.x + vx * 1.0 - lx * 0.4;
    const cz = last.z + vz * 1.0 - lz * 0.4;
    sand.push({ minX: cx - 0.45 - Math.abs(lx) * 0.35, maxX: cx + 0.45 + Math.abs(lx) * 0.35, minZ: cz - 0.45 - Math.abs(lz) * 0.35, maxZ: cz + 0.45 + Math.abs(lz) * 0.35 });
  }

  const xs = cells.map((c) => c.x);
  const zs = cells.map((c) => c.z);
  return {
    key,
    name: spec.name,
    par: spec.par,
    theme: spec.theme,
    cells,
    walls: [...wallMap.values()],
    bumpers,
    sand,
    water,
    bridges,
    mounds,
    windmill,
    tee,
    cup,
    bounds: { minX: Math.min(...xs) - H, maxX: Math.max(...xs) + H, minZ: Math.min(...zs) - H, maxZ: Math.max(...zs) + H },
  };
};

export const generateCourse = (key: string, opts: Options = {}): Course => buildCourse(rollSpec(key, opts), key);

/** The always-available practice hole (unranked, used for the first-time walkthrough). */
export const practiceCourse = (): Course => ({
  ...generateCourse('practice-windmill-v1', { forceWindmill: true, forceBrook: true, minCells: 8, maxCells: 9 }),
  name: 'Windmill Way',
});

/** Which cell (index) a point is inside, or -1. */
export const cellAt = (course: Course, x: number, z: number): number => {
  for (let i = 0; i < course.cells.length; i++) {
    const c = course.cells[i];
    if (c && Math.abs(x - c.x) <= H && Math.abs(z - c.z) <= H) return i;
  }
  return -1;
};

export const inRect = (r: Rect, x: number, z: number): boolean => x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ;
