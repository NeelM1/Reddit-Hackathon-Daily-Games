/**
 * Room geometry shared by client, server and tools. Every solid is a convex polygon or a circle
 * in the 600x600 logical room. Walls are thick segments turned into quads.
 */
export const ROOM = 600;
export const TARGET_R = 14;
/** Horizontal footprint of the hidden standing figure in the 3D room. */
export const FIGURE_R = 22;
/** Wall height of the 3D room (units read as cm). */
export const WALL_H = 260;
export const WALL_T = 8;

export type Pt = { x: number; y: number };
export type Poly = Pt[];
export type Circle = { x: number; y: number; r: number };

export interface RoomShape {
  polys: Poly[];
  circles: Circle[];
}

/** Axis-aligned block. */
export const R = (x: number, y: number, w: number, h: number): Poly => [
  { x, y },
  { x: x + w, y },
  { x: x + w, y: y + h },
  { x, y: y + h },
];

/** Thick wall from (x1,y1) to (x2,y2), squared off and extended by half the thickness at both ends. */
export const W = (x1: number, y1: number, x2: number, y2: number, t = WALL_T): Poly => {
  const len = Math.hypot(x2 - x1, y2 - y1) || 1;
  const ux = (x2 - x1) / len;
  const uy = (y2 - y1) / len;
  const h = t / 2;
  const ax = x1 - ux * h;
  const ay = y1 - uy * h;
  const bx = x2 + ux * h;
  const by = y2 + uy * h;
  const nx = -uy * h;
  const ny = ux * h;
  return [
    { x: ax + nx, y: ay + ny },
    { x: bx + nx, y: by + ny },
    { x: bx - nx, y: by - ny },
    { x: ax - nx, y: ay - ny },
  ];
};

export const C = (x: number, y: number, r: number): Circle => ({ x, y, r });

/** Segments of every polygon edge plus the outer boundary. */
export type Seg = { ax: number; ay: number; bx: number; by: number };

export const segmentsOf = (shape: RoomShape): Seg[] => {
  const out: Seg[] = [
    { ax: 0, ay: 0, bx: ROOM, by: 0 },
    { ax: ROOM, ay: 0, bx: ROOM, by: ROOM },
    { ax: ROOM, ay: ROOM, bx: 0, by: ROOM },
    { ax: 0, ay: ROOM, bx: 0, by: 0 },
  ];
  for (const p of shape.polys) {
    for (let i = 0; i < p.length; i++) {
      const a = p[i]!;
      const b = p[(i + 1) % p.length]!;
      out.push({ ax: a.x, ay: a.y, bx: b.x, by: b.y });
    }
  }
  return out;
};

const distToSeg = (px: number, py: number, s: Seg): number => {
  const dx = s.bx - s.ax;
  const dy = s.by - s.ay;
  const l2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((px - s.ax) * dx + (py - s.ay) * dy) / l2));
  return Math.hypot(px - (s.ax + t * dx), py - (s.ay + t * dy));
};

const insidePoly = (px: number, py: number, p: Poly): boolean => {
  let inside = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const a = p[i]!;
    const b = p[j]!;
    if (a.y > py !== b.y > py && px < ((b.x - a.x) * (py - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
};

/** Distance from a point to the nearest solid surface (negative inside a solid). */
export const clearance = (shape: RoomShape, px: number, py: number): number => {
  let best = Math.min(px, py, ROOM - px, ROOM - py);
  if (best < 0) return best;
  for (const p of shape.polys) {
    let d = Infinity;
    for (let i = 0; i < p.length; i++) {
      const a = p[i]!;
      const b = p[(i + 1) % p.length]!;
      d = Math.min(d, distToSeg(px, py, { ax: a.x, ay: a.y, bx: b.x, by: b.y }));
    }
    if (insidePoly(px, py, p)) return -d;
    best = Math.min(best, d);
  }
  for (const c of shape.circles) {
    const d = Math.hypot(px - c.x, py - c.y) - c.r;
    if (d < 0) return d;
    best = Math.min(best, d);
  }
  return best;
};

/** True if the point is open floor at least `margin` away from any solid. */
export const isFloor = (shape: RoomShape, px: number, py: number, margin = 3): boolean => clearance(shape, px, py) >= margin;

const segCross = (ax: number, ay: number, bx: number, by: number, s: Seg): boolean => {
  const d1x = bx - ax;
  const d1y = by - ay;
  const d2x = s.bx - s.ax;
  const d2y = s.by - s.ay;
  const den = d1x * d2y - d1y * d2x;
  if (Math.abs(den) < 1e-9) return false;
  const t = ((s.ax - ax) * d2y - (s.ay - ay) * d2x) / den;
  const u = ((s.ax - ax) * d1y - (s.ay - ay) * d1x) / den;
  return t > 1e-6 && t < 1 - 1e-6 && u >= 0 && u <= 1;
};

/** Unobstructed straight line between two points. */
export const lineOfSight = (shape: RoomShape, segs: Seg[], a: Pt, b: Pt): boolean => {
  for (const s of segs) if (segCross(a.x, a.y, b.x, b.y, s)) return false;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy || 1;
  for (const c of shape.circles) {
    const t = Math.max(0, Math.min(1, ((c.x - a.x) * dx + (c.y - a.y) * dy) / l2));
    if (Math.hypot(c.x - (a.x + t * dx), c.y - (a.y + t * dy)) < c.r) return false;
  }
  return true;
};
