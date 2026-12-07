/**
 * Deterministic 360° sonar raycaster. One ping = RAYS rays (every 2°) from the origin; each ray stops
 * at the nearest wall edge, pillar circle, boundary or the hidden target circle.
 */
import { segmentsOf, TARGET_R, type Circle, type RoomShape, type Seg } from '../../shared/geometry';

export const RAYS = 180;

export type HitKind = 'wall' | 'target';

export interface RayHit {
  /** Ray index 0..RAYS-1 */
  i: number;
  angle: number;
  x: number;
  y: number;
  d: number;
  kind: HitKind;
}

export interface Scene {
  segs: Seg[];
  circles: Circle[];
  target: Circle;
}

export const buildScene = (shape: RoomShape, target: { x: number; y: number }): Scene => ({
  segs: segmentsOf(shape),
  circles: shape.circles,
  target: { x: target.x, y: target.y, r: TARGET_R },
});

/** Distance along a unit ray to a segment, or Infinity. */
export const raySeg = (ox: number, oy: number, dx: number, dy: number, s: Seg): number => {
  const ex = s.bx - s.ax;
  const ey = s.by - s.ay;
  const den = dx * ey - dy * ex;
  if (Math.abs(den) < 1e-12) return Infinity;
  const wx = s.ax - ox;
  const wy = s.ay - oy;
  const t = (wx * ey - wy * ex) / den;
  const u = (wx * dy - wy * dx) / den;
  return t > 1e-6 && u >= 0 && u <= 1 ? t : Infinity;
};

/** Distance along a unit ray to the near side of a circle, or Infinity. */
export const rayCircle = (ox: number, oy: number, dx: number, dy: number, c: Circle): number => {
  const fx = ox - c.x;
  const fy = oy - c.y;
  const b = fx * dx + fy * dy;
  const cc = fx * fx + fy * fy - c.r * c.r;
  const disc = b * b - cc;
  if (disc < 0) return Infinity;
  const sq = Math.sqrt(disc);
  const t = -b - sq;
  return t > 1e-6 ? t : Infinity;
};

/**
 * Cast one ping. `offsetDeg` rotates the fan so repeated pings from nearby spots fill in new dots.
 */
export const castPing = (scene: Scene, ox: number, oy: number, offsetDeg = 0, rays = RAYS): RayHit[] => {
  const out: RayHit[] = [];
  const step = (Math.PI * 2) / rays;
  const off = (offsetDeg * Math.PI) / 180;
  for (let i = 0; i < rays; i++) {
    const angle = off + i * step;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    let best = Infinity;
    for (const s of scene.segs) {
      const t = raySeg(ox, oy, dx, dy, s);
      if (t < best) best = t;
    }
    for (const c of scene.circles) {
      const t = rayCircle(ox, oy, dx, dy, c);
      if (t < best) best = t;
    }
    let kind: HitKind = 'wall';
    const tt = rayCircle(ox, oy, dx, dy, scene.target);
    if (tt < best) {
      best = tt;
      kind = 'target';
    }
    if (!Number.isFinite(best)) best = 900;
    out.push({ i, angle, x: ox + dx * best, y: oy + dy * best, d: best, kind });
  }
  return out;
};

/** Per-ping fan offset: deterministic so replays render identically. */
export const pingOffset = (n: number): number => (n * 0.77) % 2;
