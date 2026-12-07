/** Tiny SVG path toolkit for building the item library procedurally (millimetre units). */
import type { Fact, Gauge, ItemDef, Layer, Material, RuleId, Category } from '../types';

const f = (n: number): string => (Math.round(n * 10) / 10).toString();

export type Pt = readonly [number, number];

/** Rounded rectangle with top-left (x,y). */
export const rect = (x: number, y: number, w: number, h: number, r = 0): string => {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  if (rr === 0) return `M${f(x)} ${f(y)}h${f(w)}v${f(h)}h${f(-w)}Z`;
  return (
    `M${f(x + rr)} ${f(y)}h${f(w - 2 * rr)}a${f(rr)} ${f(rr)} 0 0 1 ${f(rr)} ${f(rr)}` +
    `v${f(h - 2 * rr)}a${f(rr)} ${f(rr)} 0 0 1 ${f(-rr)} ${f(rr)}` +
    `h${f(-(w - 2 * rr))}a${f(rr)} ${f(rr)} 0 0 1 ${f(-rr)} ${f(-rr)}` +
    `v${f(-(h - 2 * rr))}a${f(rr)} ${f(rr)} 0 0 1 ${f(rr)} ${f(-rr)}Z`
  );
};

/** Centred rounded rectangle. */
export const crect = (cx: number, cy: number, w: number, h: number, r = 0): string => rect(cx - w / 2, cy - h / 2, w, h, r);

export const ell = (cx: number, cy: number, rx: number, ry: number): string =>
  `M${f(cx - rx)} ${f(cy)}a${f(rx)} ${f(ry)} 0 1 0 ${f(2 * rx)} 0a${f(rx)} ${f(ry)} 0 1 0 ${f(-2 * rx)} 0Z`;

export const circ = (cx: number, cy: number, r: number): string => ell(cx, cy, r, r);

export const poly = (pts: readonly Pt[], close = true): string =>
  pts.map((p, i) => `${i ? 'L' : 'M'}${f(p[0])} ${f(p[1])}`).join('') + (close ? 'Z' : '');

/** Smooth closed blob through points (Catmull-Rom → cubic Bézier). */
export const blob = (pts: readonly Pt[]): string => {
  const n = pts.length;
  const at = (i: number): Pt => pts[((i % n) + n) % n]!;
  let d = `M${f(at(0)[0])} ${f(at(0)[1])}`;
  for (let i = 0; i < n; i++) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    const c1: Pt = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2: Pt = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += `C${f(c1[0])} ${f(c1[1])} ${f(c2[0])} ${f(c2[1])} ${f(p2[0])} ${f(p2[1])}`;
  }
  return d + 'Z';
};

/** Open smooth curve through points (for cables, straps, springs). */
export const curve = (pts: readonly Pt[]): string => {
  if (pts.length < 2) return '';
  let d = `M${f(pts[0]![0])} ${f(pts[0]![1])}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)]!;
    const p1 = pts[i]!;
    const p2 = pts[i + 1]!;
    const p3 = pts[Math.min(pts.length - 1, i + 2)]!;
    const c1: Pt = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2: Pt = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += `C${f(c1[0])} ${f(c1[1])} ${f(c2[0])} ${f(c2[1])} ${f(p2[0])} ${f(p2[1])}`;
  }
  return d;
};

export const line = (pts: readonly Pt[]): string => poly(pts, false);

export const join = (...ds: readonly string[]): string => ds.filter(Boolean).join('');

/** Coil spring / zig-zag between two points, n turns, amplitude a. */
export const zigzag = (x1: number, y1: number, x2: number, y2: number, n: number, a: number): string => {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const pts: Pt[] = [[x1, y1]];
  for (let i = 1; i < n * 2; i++) {
    const t = i / (n * 2);
    const s = i % 2 ? a : -a;
    pts.push([x1 + dx * t + nx * s, y1 + dy * t + ny * s]);
  }
  pts.push([x2, y2]);
  return line(pts);
};

/** Points on a regular-ish ring (for coins, wheels, gears). */
export const ring = (cx: number, cy: number, r: number, n: number, phase = 0): Pt[] =>
  Array.from({ length: n }, (_, i): Pt => {
    const t = phase + (i / n) * Math.PI * 2;
    return [cx + Math.cos(t) * r, cy + Math.sin(t) * r];
  });

/** Gear / star outline. */
export const star = (cx: number, cy: number, r1: number, r2: number, n: number): string =>
  poly(
    Array.from({ length: n * 2 }, (_, i): Pt => {
      const t = (i / (n * 2)) * Math.PI * 2 - Math.PI / 2;
      const r = i % 2 ? r2 : r1;
      return [cx + Math.cos(t) * r, cy + Math.sin(t) * r];
    }),
  );

/** Vertical bottle silhouette: body w×bodyH, shoulder, neck, centred on (0,0) with total height h. */
export const bottle = (w: number, h: number, neckW: number, neckH: number, shoulder: number, r = 4): string => {
  const top = -h / 2;
  const bot = h / 2;
  const sh = top + neckH; // shoulder start
  const bodyTop = sh + shoulder;
  const hw = w / 2;
  const nw = neckW / 2;
  return (
    `M${f(-nw)} ${f(top)}h${f(neckW)}V${f(sh)}` +
    `C${f(nw)} ${f(sh + shoulder * 0.6)} ${f(hw)} ${f(sh + shoulder * 0.3)} ${f(hw)} ${f(bodyTop)}` +
    `V${f(bot - r)}a${f(r)} ${f(r)} 0 0 1 ${f(-r)} ${f(r)}H${f(-hw + r)}a${f(r)} ${f(r)} 0 0 1 ${f(-r)} ${f(-r)}` +
    `V${f(bodyTop)}C${f(-hw)} ${f(sh + shoulder * 0.3)} ${f(-nw)} ${f(sh + shoulder * 0.6)} ${f(-nw)} ${f(sh)}Z`
  );
};

export const L = (m: Material, d: string, a: number, p: string | null, w?: number): Layer =>
  w === undefined ? { m, d, a, p } : { m, d, a, p, w };

export interface MakeItem {
  id: string;
  name: string;
  cat: Category;
  w: number;
  h: number;
  layers: Layer[];
  facts?: Fact[];
  gauge?: Gauge;
  rule?: RuleId | null;
  reason?: string | null;
  decoy?: RuleId;
  occluder?: boolean;
}

export const make = (b: MakeItem): ItemDef => {
  const out: ItemDef = {
    id: b.id,
    name: b.name,
    cat: b.cat,
    w: Math.round(b.w),
    h: Math.round(b.h),
    layers: b.layers,
    facts: b.facts ?? [],
    rule: b.rule ?? null,
    reason: b.reason ?? null,
  };
  if (b.gauge) out.gauge = b.gauge;
  if (b.decoy) out.decoy = b.decoy;
  if (b.occluder) out.occluder = true;
  return out;
};

export const slug = (s: string): string =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');

export const oz = (ml: number): string => `${(ml / 29.5735).toFixed(1)} oz`;
export const cm = (mm: number): string => `${(mm / 10).toFixed(1)} cm`;

/** Physical-view palette. */
export const PH = {
  steel: '#9aa6b2',
  dsteel: '#5f6b78',
  chrome: '#cfd8e1',
  brass: '#c7a04a',
  copper: '#b87333',
  rubber: '#2a2e35',
  black: '#1d2026',
  wood: '#9a6a3f',
  lwood: '#c89a64',
  glass: '#b9dde4',
  amber: '#b5762d',
  paper: '#ece4cf',
  white: '#eef0f2',
  cream: '#e8dcc0',
  foil: '#c9ced6',
  leather: '#7a4a2e',
  denim: '#3f5f8f',
  red: '#c8433a',
  orange: '#e07b30',
  yellow: '#e5c140',
  green: '#4f9a5c',
  teal: '#3a9c9a',
  blue: '#3b6fc2',
  navy: '#24345a',
  purple: '#7a52a8',
  pink: '#d97aa6',
  grey: '#7d838c',
  lgrey: '#c3c8ce',
  slate: '#48505c',
  brown: '#6e4a2f',
  tan: '#c7a77c',
  olive: '#6f7a3c',
  mint: '#9fd6bb',
  cyan: '#5ec4d8',
} as const;

export type PhKey = keyof typeof PH;

/** Named colour options used to create variants. */
export const COLORWAYS: readonly { name: string; c: string }[] = [
  { name: 'Red', c: PH.red },
  { name: 'Blue', c: PH.blue },
  { name: 'Black', c: PH.black },
  { name: 'White', c: PH.white },
  { name: 'Green', c: PH.green },
  { name: 'Teal', c: PH.teal },
  { name: 'Purple', c: PH.purple },
  { name: 'Pink', c: PH.pink },
  { name: 'Orange', c: PH.orange },
  { name: 'Yellow', c: PH.yellow },
  { name: 'Grey', c: PH.grey },
  { name: 'Navy', c: PH.navy },
];

/** Builder helper: cartesian product. */
export const cross = <A, B>(as: readonly A[], bs: readonly B[]): [A, B][] => as.flatMap((a) => bs.map((b): [A, B] => [a, b]));

/**
 * Conservative [minX, minY, maxX, maxY] for the path grammar our builders emit
 * (M L C H V Z absolute; h v a relative). Bézier control points and arc radii are included.
 */
export const pathBounds = (d: string): [number, number, number, number] => {
  const toks = d.match(/[MLCHVZhva]|-?\d*\.?\d+/g) ?? [];
  let i = 0;
  let cmd = 'M';
  let x = 0;
  let y = 0;
  let sx = 0;
  let sy = 0;
  const b: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  const pt = (px: number, py: number) => {
    if (px < b[0]) b[0] = px;
    if (py < b[1]) b[1] = py;
    if (px > b[2]) b[2] = px;
    if (py > b[3]) b[3] = py;
  };
  const num = (): number => Number(toks[i++]);
  while (i < toks.length) {
    const t = toks[i]!;
    if (/[A-Za-z]/.test(t)) {
      cmd = t;
      i++;
      if (cmd === 'Z') {
        x = sx;
        y = sy;
        continue;
      }
    }
    switch (cmd) {
      case 'M':
        x = num();
        y = num();
        sx = x;
        sy = y;
        pt(x, y);
        cmd = 'L';
        break;
      case 'L':
        x = num();
        y = num();
        pt(x, y);
        break;
      case 'H':
        x = num();
        pt(x, y);
        break;
      case 'V':
        y = num();
        pt(x, y);
        break;
      case 'h':
        x += num();
        pt(x, y);
        break;
      case 'v':
        y += num();
        pt(x, y);
        break;
      case 'C':
        for (let k = 0; k < 2; k++) pt(num(), num());
        x = num();
        y = num();
        pt(x, y);
        break;
      case 'a': {
        const rx = num();
        const ry = num();
        i += 3;
        const cx = x;
        const cy = y;
        x += num();
        y += num();
        // an arc never strays further than its radii from either endpoint
        pt(Math.min(cx, x) - rx, Math.min(cy, y) - ry);
        pt(Math.max(cx, x) + rx, Math.max(cy, y) + ry);
        break;
      }
      default:
        i++;
    }
  }
  return Number.isFinite(b[0]) ? b : [0, 0, 0, 0];
};
