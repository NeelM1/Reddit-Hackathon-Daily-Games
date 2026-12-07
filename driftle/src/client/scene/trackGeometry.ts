import * as THREE from 'three';
import { mulberry32 } from '../../shared/rng';
import { ROAD_HALF, SURFACE_SAND, WALL, type Track } from '../../shared/track';

/** Height of the road surface at a lateral offset (bank raises the right edge when > 0). */
export const surfaceY = (track: Track, index: number, lateral: number): number =>
  (track.y[index] ?? 0) + lateral * Math.sin(track.bank[index] ?? 0);

const right = (track: Track, i: number): [number, number] => {
  const h = track.heading[i] ?? 0;
  return [-Math.cos(h), Math.sin(h)];
};

const pointAt = (track: Track, i: number, lateral: number, lift = 0): THREE.Vector3 => {
  const [rx, rz] = right(track, i);
  return new THREE.Vector3(
    (track.x[i] ?? 0) + rx * lateral,
    surfaceY(track, i, lateral) + lift,
    (track.z[i] ?? 0) + rz * lateral
  );
};

/** A ribbon between two lateral offsets over [from, to] samples (latA < latB faces up). */
const ribbon = (track: Track, from: number, to: number, latA: number, latB: number, lift: number, stride = 1): THREE.BufferGeometry => {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  let row = 0;
  for (let i = from; i <= to; i += stride) {
    const a = pointAt(track, Math.min(i, track.count - 1), latA, lift);
    const b = pointAt(track, Math.min(i, track.count - 1), latB, lift);
    pos.push(a.x, a.y, a.z, b.x, b.y, b.z);
    const v = (track.s[Math.min(i, track.count - 1)] ?? 0) / 8;
    uv.push(0, v, 1, v);
    if (row > 0) {
      const k = row * 2;
      idx.push(k - 2, k - 1, k, k - 1, k + 1, k);
    }
    row++;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
};

export const buildRoad = (track: Track): THREE.BufferGeometry => ribbon(track, 0, track.count - 1, -ROAD_HALF, ROAD_HALF, 0);

export const buildShoulders = (track: Track): THREE.BufferGeometry[] => [
  ribbon(track, 0, track.count - 1, ROAD_HALF, WALL + 0.4, -0.03),
  ribbon(track, 0, track.count - 1, -WALL - 0.4, -ROAD_HALF, -0.03),
];

export const buildSand = (track: Track): THREE.BufferGeometry[] => {
  const out: THREE.BufferGeometry[] = [];
  let start = -1;
  for (let i = 0; i <= track.count; i++) {
    const on = i < track.count && track.surface[i] === SURFACE_SAND;
    if (on && start < 0) start = i;
    if (!on && start >= 0) {
      out.push(ribbon(track, start, i - 1, -ROAD_HALF + 0.2, ROAD_HALF - 0.2, 0.012));
      start = -1;
    }
  }
  return out;
};

/** Dashed centerline + solid edge lines merged into one geometry. */
export const buildMarkings = (track: Track): THREE.BufferGeometry => {
  const parts: THREE.BufferGeometry[] = [];
  for (let s = 4; s < track.count - 4; s += 7) {
    if (track.surface[s] === SURFACE_SAND) continue;
    parts.push(ribbon(track, s, Math.min(track.count - 1, s + 3), -0.12, 0.12, 0.015));
  }
  parts.push(ribbon(track, 0, track.count - 1, ROAD_HALF - 0.45, ROAD_HALF - 0.25, 0.015, 2));
  parts.push(ribbon(track, 0, track.count - 1, -ROAD_HALF + 0.25, -ROAD_HALF + 0.45, 0.015, 2));
  return mergeSimple(parts);
};

/** Checkered strip across the road at arc length s. */
export const buildLine = (track: Track, s: number): THREE.BufferGeometry => {
  const i = Math.round(s);
  return ribbon(track, i - 1, i + 1, -ROAD_HALF, ROAD_HALF, 0.02);
};

/**
 * Canyon walls: a jagged low-poly rock face rising from the barrier line on both sides.
 * Vertex colors darken toward the base for a sun-baked look; flat shading does the rest.
 */
export const buildWalls = (track: Track): THREE.BufferGeometry => {
  const rng = mulberry32(track.seed ^ 0x51ed27);
  const pos: number[] = [];
  const col: number[] = [];
  const base = new THREE.Color('#a4552f');
  const mid = new THREE.Color('#c97a48');
  const top = new THREE.Color('#e7a86f');
  const stride = 3;
  for (const side of [1, -1] as const) {
    const rows: THREE.Vector3[][] = [];
    for (let i = 0; i < track.count; i += stride) {
      const k = track.curvature[i] ?? 0;
      // on the inside of tight bends, keep the rock from folding over itself
      const inner = Math.sign(k) === -side && Math.abs(k) > 1e-3;
      const room = inner ? Math.max(1.2, 1 / Math.abs(k) - WALL - 0.6) : 9;
      const h1 = 2.2 + rng.next() * 2.8;
      const h2 = h1 + 1.5 + rng.next() * 4.5;
      const w1 = Math.min(room, 1 + rng.next() * 1.4);
      const w2 = Math.min(room, w1 + 2 + rng.next() * 3);
      const lat = (d: number) => side * (WALL + d);
      rows.push([
        pointAt(track, i, lat(0.15), -0.3),
        pointAt(track, i, lat(w1 * 0.4), h1 * 0.55),
        pointAt(track, i, lat(w1), h1),
        pointAt(track, i, lat(w2), h2),
        pointAt(track, i, lat(w2 + 3), h2 * 0.7),
      ]);
    }
    const tones = [base, mid, mid, top];
    for (let r = 1; r < rows.length; r++) {
      const a = rows[r - 1];
      const b = rows[r];
      if (!a || !b) continue;
      for (let c = 0; c < 4; c++) {
        const a0 = a[c];
        const a1 = a[c + 1];
        const b0 = b[c];
        const b1 = b[c + 1];
        if (!a0 || !a1 || !b0 || !b1) continue;
        // winding so faces point toward the road
        const quad = side === 1 ? [a0, a1, b0, b0, a1, b1] : [a0, b0, a1, b0, b1, a1];
        const tone = tones[c] ?? mid;
        const shade = 0.88 + rng.next() * 0.2;
        for (const v of quad) {
          pos.push(v.x, v.y, v.z);
          col.push(tone.r * shade, tone.g * shade, tone.b * shade);
        }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
};

/** End caps: rock walls closing the canyon behind the grid and after the run-off. */
export const buildEndCaps = (track: Track): THREE.BufferGeometry => {
  const parts: THREE.BufferGeometry[] = [];
  for (const [i, dir] of [
    [0, -1],
    [track.count - 1, 1],
  ] as const) {
    const h = track.heading[i] ?? 0;
    const g = new THREE.BoxGeometry(2 * WALL + 6, 7, 3);
    g.rotateY(h);
    g.translate((track.x[i] ?? 0) + Math.sin(h) * dir * 1.5, (track.y[i] ?? 0) + 3, (track.z[i] ?? 0) + Math.cos(h) * dir * 1.5);
    parts.push(g.toNonIndexed());
  }
  return mergeSimple(parts);
};

export type RockInstance = { x: number; y: number; z: number; s: number; r: number };

/** Boulders and mesas scattered outside the canyon, never on the road. */
export const scatterRocks = (track: Track, count: number): RockInstance[] => {
  const rng = mulberry32(track.seed ^ 0x2545f491);
  const { minX, maxX, minZ, maxZ } = track.bounds;
  const pad = 70;
  const out: RockInstance[] = [];
  const clearance = (WALL + 9) ** 2;
  let tries = 0;
  while (out.length < count && tries++ < count * 25) {
    const x = rng.range(minX - pad, maxX + pad);
    const z = rng.range(minZ - pad, maxZ + pad);
    let near = Infinity;
    let nearY = 0;
    for (let i = 0; i < track.count; i += 4) {
      const d = ((track.x[i] ?? 0) - x) ** 2 + ((track.z[i] ?? 0) - z) ** 2;
      if (d < near) {
        near = d;
        nearY = track.y[i] ?? 0;
      }
    }
    if (near < clearance) continue;
    const far = Math.sqrt(near) > 45;
    out.push({ x, z, y: nearY - 0.6, s: far ? rng.range(4, 11) : rng.range(1.2, 3.6), r: rng.range(0, Math.PI * 2) });
  }
  return out;
};

/** Lowest point of the course, used to place the desert floor. */
export const groundLevel = (track: Track): number => {
  let min = Infinity;
  for (let i = 0; i < track.count; i++) min = Math.min(min, track.y[i] ?? 0);
  return min - 0.35;
};

/** Minimal merge for non-indexed or indexed geometries sharing the same attributes. */
export const mergeSimple = (parts: THREE.BufferGeometry[]): THREE.BufferGeometry => {
  const flat = parts.map((p) => (p.index ? p.toNonIndexed() : p));
  const names = Object.keys(flat[0]?.attributes ?? {});
  const merged = new THREE.BufferGeometry();
  for (const name of names) {
    const arrays: number[] = [];
    let itemSize = 3;
    for (const g of flat) {
      const attr = g.getAttribute(name);
      if (!attr) continue;
      itemSize = attr.itemSize;
      for (let i = 0; i < attr.count * attr.itemSize; i++) arrays.push(attr.array[i] ?? 0);
    }
    merged.setAttribute(name, new THREE.Float32BufferAttribute(arrays, itemSize));
  }
  merged.computeVertexNormals();
  return merged;
};
