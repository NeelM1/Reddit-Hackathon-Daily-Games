/**
 * 3D LiDAR raycaster. The room is the 2D floorplan extruded to full-height walls (WALL_H), with a floor
 * at y=0 and a ceiling at y=WALL_H. Because every wall spans floor to ceiling, a wall hit is the 2D
 * ray/segment hit along the ray's horizontal projection. The hidden target is a standing figure built
 * from spheres. Coordinates: 2D (x, y) maps to 3D (x, height, z=y).
 */
import { segmentsOf, WALL_H, type Circle, type RoomShape, type Seg } from '../../shared/geometry';
import { rayCircle, raySeg } from './raycast';

export type Kind3 = 0 | 1 | 2 | 3; // wall, floor, ceiling, target
export const K_WALL = 0;
export const K_FLOOR = 1;
export const K_CEIL = 2;
export const K_TARGET = 3;

export interface Sphere {
  x: number;
  y: number;
  z: number;
  r: number;
}

export interface Scene3 {
  segs: Seg[];
  circles: Circle[];
  figure: Sphere[];
  figX: number;
  figZ: number;
}

const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};

/**
 * A standing figure (about 175 tall, arms a little out) made of overlapping spheres, rotated to face
 * a per-room direction. Footprint stays inside FIGURE_R.
 */
export const buildFigure = (x: number, z: number, seed: string): Sphere[] => {
  const yaw = ((hash(seed) % 360) * Math.PI) / 180;
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  // local (lx = sideways, lz = forward)
  const parts: [number, number, number, number][] = [];
  const limb = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, r: number, n: number) => {
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      parts.push([ax + (bx - ax) * t, ay + (by - ay) * t, az + (bz - az) * t, r]);
    }
  };
  limb(-7, 6, 0, -6, 84, 0, 6.5, 7); // left leg
  limb(7, 6, 0, 6, 84, 0, 6.5, 7); // right leg
  limb(0, 92, 0, 0, 140, 0, 13, 5); // torso
  limb(-17, 138, 0, -21, 88, 4, 4.8, 6); // left arm
  limb(17, 138, 0, 21, 88, 4, 4.8, 6); // right arm
  limb(0, 146, 0, 0, 150, 0, 5, 1); // neck
  parts.push([0, 162, 0, 10.5]); // head
  return parts.map(([lx, y, lz, r]) => ({ x: x + lx * c - lz * s, y, z: z + lx * s + lz * c, r }));
};

export const buildScene3 = (shape: RoomShape, target: { x: number; y: number }, seed: string): Scene3 => ({
  segs: segmentsOf(shape),
  circles: shape.circles,
  figure: buildFigure(target.x, target.y, seed),
  figX: target.x,
  figZ: target.y,
});

const raySphere = (ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, s: Sphere): number => {
  const fx = ox - s.x;
  const fy = oy - s.y;
  const fz = oz - s.z;
  const b = fx * dx + fy * dy + fz * dz;
  const c = fx * fx + fy * fy + fz * fz - s.r * s.r;
  const disc = b * b - c;
  if (disc < 0) return Infinity;
  const t = -b - Math.sqrt(disc);
  return t > 1e-4 ? t : Infinity;
};

export interface Hit3 {
  t: number;
  x: number;
  y: number;
  z: number;
  kind: Kind3;
}

/** Cast one ray with a unit direction. */
export const cast3 = (sc: Scene3, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number): Hit3 => {
  let best = Infinity;
  let kind: Kind3 = K_WALL;
  const h = Math.hypot(dx, dz);
  if (h > 1e-6) {
    const ux = dx / h;
    const uz = dz / h;
    let b2 = Infinity;
    for (const s of sc.segs) {
      const t = raySeg(ox, oz, ux, uz, s);
      if (t < b2) b2 = t;
    }
    for (const c of sc.circles) {
      const t = rayCircle(ox, oz, ux, uz, c);
      if (t < b2) b2 = t;
    }
    best = b2 / h;
  }
  if (dy < -1e-6) {
    const t = -oy / dy;
    if (t < best) {
      best = t;
      kind = K_FLOOR;
    }
  } else if (dy > 1e-6) {
    const t = (WALL_H - oy) / dy;
    if (t < best) {
      best = t;
      kind = K_CEIL;
    }
  }
  // Figure: cheap bounding-cylinder reject on the horizontal projection first.
  if (h > 1e-6) {
    const ux = dx / h;
    const uz = dz / h;
    const px = sc.figX - ox;
    const pz = sc.figZ - oz;
    const along = px * ux + pz * uz;
    const perp = Math.abs(px * uz - pz * ux);
    if (perp < 30 && along > -30 && (along - 30) / h < best) {
      for (const s of sc.figure) {
        const t = raySphere(ox, oy, oz, dx, dy, dz, s);
        if (t < best) {
          best = t;
          kind = K_TARGET;
        }
      }
    }
  }
  if (!Number.isFinite(best)) best = 2000;
  return { t: best, x: ox + dx * best, y: oy + dy * best, z: oz + dz * best, kind };
};

/** Uniformly random unit directions (seeded), so each ping scatters like a real LiDAR spray. */
export const sphereDirs = (n: number, seed: number): Float32Array => {
  const out = new Float32Array(n * 3);
  let st = (seed * 2654435761) >>> 0 || 1;
  const rnd = () => {
    st = (st + 0x6d2b79f5) >>> 0;
    let t = st;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = 0; i < n; i++) {
    const y = rnd() * 2 - 1;
    const r = Math.sqrt(1 - y * y);
    const th = rnd() * Math.PI * 2;
    out[i * 3] = Math.cos(th) * r;
    out[i * 3 + 1] = y;
    out[i * 3 + 2] = Math.sin(th) * r;
  }
  return out;
};
