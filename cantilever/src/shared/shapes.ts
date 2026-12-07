/**
 * Block geometry and materials. Pure data + math, no physics engine, so the server can use it
 * to re-measure submitted towers.
 *
 * Coordinates are metres, y DOWN (screen convention, same as Matter.js). Ground datum is y = 0,
 * so a point's height above the datum is -y. Angles are radians, clockwise on screen.
 */

export type Vec = { x: number; y: number };

export type MaterialId = 'oak' | 'slate' | 'brass' | 'terra';

export interface Material {
  id: MaterialId;
  name: string;
  role: string;
  density: number;
  friction: number;
  frictionStatic: number;
  restitution: number;
  fill: string;
  /** Lighter edge used for the top-light inset. */
  light: string;
  /** Darker tone for grain / texture strokes. */
  dark: string;
}

export const MATERIALS: Record<MaterialId, Material> = {
  oak: { id: 'oak', name: 'Oak', role: 'Standard', density: 0.002, friction: 0.8, frictionStatic: 1, restitution: 0.02, fill: '#D4A373', light: '#E6C29A', dark: '#B07F4F' },
  slate: { id: 'slate', name: 'Slate', role: 'Heavy', density: 0.005, friction: 0.9, frictionStatic: 1.1, restitution: 0.01, fill: '#3D405B', light: '#5A5E7E', dark: '#2A2C40' },
  brass: { id: 'brass', name: 'Brass', role: 'Anchor', density: 0.008, friction: 0.7, frictionStatic: 0.9, restitution: 0.04, fill: '#C9A227', light: '#E3C75A', dark: '#9C7C14' },
  terra: { id: 'terra', name: 'Terracotta', role: 'Slick', density: 0.0018, friction: 0.35, frictionStatic: 0.45, restitution: 0.03, fill: '#C85A32', light: '#DE8261', dark: '#9E4322' },
};

export type ShapeId =
  | 'beam6'
  | 'beam4'
  | 'plank3'
  | 'slab'
  | 'cube'
  | 'weight'
  | 'column'
  | 'post'
  | 'tri'
  | 'wedge'
  | 'trap'
  | 'lbracket'
  | 'tbeam'
  | 'arch'
  | 'ibeam';

export interface ShapeDef {
  id: ShapeId;
  name: string;
  /** Convex parts, centred on the shape's centre of mass. */
  parts: Vec[][];
  /** Radius of the bounding circle around the centre of mass. */
  radius: number;
}

const rect = (cx: number, cy: number, w: number, h: number): Vec[] => [
  { x: cx - w / 2, y: cy - h / 2 },
  { x: cx + w / 2, y: cy - h / 2 },
  { x: cx + w / 2, y: cy + h / 2 },
  { x: cx - w / 2, y: cy + h / 2 },
];

const polyArea = (p: Vec[]): number => {
  let a = 0;
  for (let i = 0; i < p.length; i++) {
    const q = p[i]!;
    const r = p[(i + 1) % p.length]!;
    a += q.x * r.y - r.x * q.y;
  }
  return a / 2;
};

export const polyCentroid = (p: Vec[]): Vec => {
  let cx = 0;
  let cy = 0;
  const a = polyArea(p);
  for (let i = 0; i < p.length; i++) {
    const q = p[i]!;
    const r = p[(i + 1) % p.length]!;
    const f = q.x * r.y - r.x * q.y;
    cx += (q.x + r.x) * f;
    cy += (q.y + r.y) * f;
  }
  return { x: cx / (6 * a), y: cy / (6 * a) };
};

const RAW: Record<ShapeId, { name: string; parts: Vec[][] }> = {
  beam6: { name: 'Long beam', parts: [rect(0, 0, 6, 0.6)] },
  beam4: { name: 'Beam', parts: [rect(0, 0, 4, 0.6)] },
  plank3: { name: 'Plank', parts: [rect(0, 0, 3, 0.5)] },
  slab: { name: 'Slab', parts: [rect(0, 0, 2.4, 1.2)] },
  cube: { name: 'Block', parts: [rect(0, 0, 1.2, 1.2)] },
  weight: { name: 'Counterweight', parts: [rect(0, 0, 0.9, 0.9)] },
  column: { name: 'Column', parts: [rect(0, 0, 0.7, 3)] },
  post: { name: 'Post', parts: [rect(0, 0, 0.6, 2)] },
  tri: {
    name: 'Triangle',
    parts: [[{ x: -1.1, y: 0.635 }, { x: 0, y: -1.27 }, { x: 1.1, y: 0.635 }]],
  },
  wedge: {
    name: 'Wedge',
    parts: [[{ x: -1.2, y: 0.6 }, { x: -1.2, y: -0.6 }, { x: 1.2, y: 0.6 }]],
  },
  trap: {
    name: 'Keystone',
    parts: [[{ x: -1.5, y: 0.5 }, { x: -0.9, y: -0.5 }, { x: 0.9, y: -0.5 }, { x: 1.5, y: 0.5 }]],
  },
  lbracket: { name: 'L-bracket', parts: [rect(0, 0, 3, 0.6), rect(-1.2, -1.2, 0.6, 1.8)] },
  tbeam: { name: 'T-beam', parts: [rect(0, -1.85, 3.6, 0.5), rect(0, -0.8, 0.6, 1.6)] },
  arch: { name: 'Arch', parts: [rect(0, -1.7, 3.2, 0.6), rect(-1.3, -0.7, 0.6, 1.4), rect(1.3, -0.7, 0.6, 1.4)] },
  ibeam: { name: 'I-beam', parts: [rect(0, -0.2, 2.4, 0.4), rect(0, -1, 0.5, 1.2), rect(0, -1.8, 2.4, 0.4)] },
};

/** Clockwise-on-screen winding, which is what Matter expects for y-down coordinates. */
const wind = (p: Vec[]): Vec[] => (polyArea(p) < 0 ? [...p].reverse() : p);

const build = (id: ShapeId): ShapeDef => {
  const raw = RAW[id];
  let A = 0;
  let cx = 0;
  let cy = 0;
  for (const part of raw.parts) {
    const a = Math.abs(polyArea(part));
    const c = polyCentroid(part);
    A += a;
    cx += c.x * a;
    cy += c.y * a;
  }
  cx /= A;
  cy /= A;
  const parts = raw.parts.map((p) => wind(p.map((v) => ({ x: v.x - cx, y: v.y - cy }))));
  let radius = 0;
  for (const p of parts) for (const v of p) radius = Math.max(radius, Math.hypot(v.x, v.y));
  return { id, name: raw.name, parts, radius };
};

export const SHAPES: Record<ShapeId, ShapeDef> = Object.fromEntries((Object.keys(RAW) as ShapeId[]).map((id) => [id, build(id)])) as Record<
  ShapeId,
  ShapeDef
>;

export const isShapeId = (v: unknown): v is ShapeId => typeof v === 'string' && v in RAW;
export const isMaterialId = (v: unknown): v is MaterialId => typeof v === 'string' && v in MATERIALS;

export const rotate = (v: Vec, a: number): Vec => {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return { x: v.x * c - v.y * s, y: v.x * s + v.y * c };
};

/** A block as it sits in the world: shape + material + COM position + angle. */
export interface PlacedBlock {
  s: ShapeId;
  m: MaterialId;
  x: number;
  y: number;
  a: number;
}

export const worldParts = (b: { s: ShapeId; x: number; y: number; a: number }): Vec[][] =>
  SHAPES[b.s].parts.map((p) =>
    p.map((v) => {
      const r = rotate(v, b.a);
      return { x: r.x + b.x, y: r.y + b.y };
    }),
  );

/** Highest point (metres above datum) over a set of placed blocks. */
export const towerHeight = (blocks: readonly PlacedBlock[]): number => {
  let top = 0;
  for (const b of blocks) for (const p of worldParts(b)) for (const v of p) top = Math.max(top, -v.y);
  return top;
};

/** Lowest point of a shape at an angle, relative to its COM (positive = below). */
export const shapeBottom = (s: ShapeId, a: number): number => {
  let m = -Infinity;
  for (const p of SHAPES[s].parts) for (const v of p) m = Math.max(m, rotate(v, a).y);
  return m;
};

export const fmtM = (h: number): string => `${h.toFixed(1)}m`;
