import * as THREE from 'three';
import { createNoise2D } from 'simplex-noise';
import type { Biome, PropId } from '../../shared/biomes';
import { mulberry32, type Rng } from '../../shared/rng';
import { ROAD_HALF, WALL, type Track } from '../../shared/track';
import type { GroundSampler } from '../../shared/sim/physics';

/**
 * Swervle-style world around the daily road: a faceted simplex-noise heightfield (hills, cliffs,
 * lakes, beaches) carved to cradle the course, coloured per biome, plus scattered and trackside
 * props. Deterministic from the track seed, so every player sees the same world.
 */
export type WorldData = {
  terrain: THREE.BufferGeometry;
  waterLevel: number;
  center: THREE.Vector2;
  size: number;
  props: Map<PropId, THREE.Matrix4[]>;
};

const CELL = 4;

/** Ground height samplers per track day, so cars can ride the terrain off-road. */
const samplers = new Map<string, GroundSampler>();
/** Terrain height + liquid surface under a point (the physics drives on this). */
export const terrainSampler = (day: string): GroundSampler | null => samplers.get(day) ?? null;

/** Collision heightfield for the rigid-body physics (road corridor at the exact road surface). */
export type TerrainGrid = { x0: number; z0: number; nx: number; nz: number; cell: number; heights: Float32Array; waterLevel: number | null };
const grids = new Map<string, TerrainGrid>();
export const terrainGrid = (day: string): TerrainGrid | null => grids.get(day) ?? null;
const MARGIN = 170;

/** Nearest-centerline lookup with a coarse hash (good to ~60 m, then "far"). */
class Corridor {
  private readonly grid = new Map<number, number[]>();
  private readonly size = 30;
  constructor(private readonly track: Track) {
    for (let i = 0; i < track.count; i += 2) {
      const k = this.key(Math.floor((track.x[i] ?? 0) / this.size), Math.floor((track.z[i] ?? 0) / this.size));
      const b = this.grid.get(k);
      if (b) b.push(i);
      else this.grid.set(k, [i]);
    }
  }
  private key(a: number, b: number) {
    return (a + 2048) * 4096 + (b + 2048);
  }
  /** distance to centerline, nearest index, signed lateral (positive = right) */
  query(x: number, z: number): { d: number; i: number; lateral: number } {
    const t = this.track;
    const cx = Math.floor(x / this.size);
    const cz = Math.floor(z / this.size);
    let best = -1;
    let bestD = Infinity;
    for (let ox = -2; ox <= 2; ox++) {
      for (let oz = -2; oz <= 2; oz++) {
        const b = this.grid.get(this.key(cx + ox, cz + oz));
        if (!b) continue;
        for (const i of b) {
          const d = ((t.x[i] ?? 0) - x) ** 2 + ((t.z[i] ?? 0) - z) ** 2;
          if (d < bestD) {
            bestD = d;
            best = i;
          }
        }
      }
    }
    if (best < 0) return { d: Infinity, i: 0, lateral: 0 };
    // refine with the exact neighbours (samples were taken every 2 m)
    for (const j of [best - 1, best + 1]) {
      if (j < 0 || j >= t.count) continue;
      const d = ((t.x[j] ?? 0) - x) ** 2 + ((t.z[j] ?? 0) - z) ** 2;
      if (d < bestD) {
        bestD = d;
        best = j;
      }
    }
    const h = t.heading[best] ?? 0;
    const lateral = (x - (t.x[best] ?? 0)) * -Math.cos(h) + (z - (t.z[best] ?? 0)) * Math.sin(h);
    return { d: Math.sqrt(bestD), i: best, lateral };
  }
}

const smooth = (a: number, b: number, v: number) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export const buildWorld = (track: Track, biome: Biome): WorldData => {
  const rng = mulberry32(track.seed ^ 0x7f4a7c15);
  const noise = createNoise2D(() => rng.next());
  const corridor = new Corridor(track);

  let minY = Infinity;
  let sumY = 0;
  for (let i = 0; i < track.count; i++) {
    minY = Math.min(minY, track.y[i] ?? 0);
    sumY += track.y[i] ?? 0;
  }
  const baseY = sumY / track.count;
  const water = biome.water !== null;
  // water always sits safely below the road
  const waterLevel = water ? Math.min(baseY + biome.waterLevel, minY - 1.6) : -999;

  const fbm = (x: number, z: number): number => {
    let amp = 1;
    let freq = 1 / 170;
    let sum = 0;
    let norm = 0;
    for (let o = 0; o < 5; o++) {
      sum += noise(x * freq, z * freq) * amp;
      norm += amp;
      amp *= biome.roughness;
      freq *= 2.05;
    }
    return sum / norm;
  };
  const natural = (x: number, z: number): number => {
    const n = fbm(x, z);
    // ridged bias lifts hills and keeps valleys broad (room for lakes)
    return baseY + biome.relief * (n * 0.85 + Math.abs(n) * 0.45) - 2;
  };

  /** final terrain height: natural ground blended into a berm-lined corridor around the road */
  const heightAt = (x: number, z: number): { h: number; d: number } => {
    const c = corridor.query(x, z);
    const nat = natural(x, z);
    if (!Number.isFinite(c.d)) return { h: nat, d: c.d };
    const road = (track.y[c.i] ?? 0) + Math.max(-WALL, Math.min(WALL, c.lateral)) * Math.sin(track.bank[c.i] ?? 0);
    if (c.d < WALL + 0.6) return { h: road - 0.3, d: c.d };
    const berm = road + 1.2 * smooth(WALL + 0.6, WALL + 2.2, c.d);
    if (c.d < WALL + 3) return { h: berm, d: c.d };
    return { h: THREE.MathUtils.lerp(road + 1.2, nat, smooth(WALL + 3, WALL + 24, c.d)), d: c.d };
  };

  /* ── heightfield ── */
  const { minX, maxX, minZ, maxZ } = track.bounds;
  const x0 = Math.floor((minX - MARGIN) / CELL) * CELL;
  const z0 = Math.floor((minZ - MARGIN) / CELL) * CELL;
  const nx = Math.ceil((maxX + MARGIN - x0) / CELL);
  const nz = Math.ceil((maxZ + MARGIN - z0) / CELL);
  const H = new Float32Array((nx + 1) * (nz + 1));
  const D = new Float32Array((nx + 1) * (nz + 1));
  for (let j = 0; j <= nz; j++) {
    for (let i = 0; i <= nx; i++) {
      const r = heightAt(x0 + i * CELL, z0 + j * CELL);
      H[j * (nx + 1) + i] = r.h;
      D[j * (nx + 1) + i] = r.d;
    }
  }

  const grassA = new THREE.Color(biome.grass[0]);
  const grassB = new THREE.Color(biome.grass[1]);
  const rock = new THREE.Color(biome.rock);
  const rock2 = new THREE.Color(biome.rock).multiplyScalar(0.86);
  const sand = new THREE.Color(biome.sand);
  const dirt = new THREE.Color(biome.dirt);
  const snow = biome.snow ? new THREE.Color(biome.snow) : null;
  const tmp = new THREE.Color();
  const pos = new Float32Array(nx * nz * 18);
  const col = new Float32Array(nx * nz * 18);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const n = new THREE.Vector3();
  let p = 0;
  const tri = (ia: number[], ib: number[], ic: number[], cellParity: number) => {
    const at = (q: number[]) => H[(q[1] ?? 0) * (nx + 1) + (q[0] ?? 0)] ?? 0;
    a.set(x0 + (ia[0] ?? 0) * CELL, at(ia), z0 + (ia[1] ?? 0) * CELL);
    b.set(x0 + (ib[0] ?? 0) * CELL, at(ib), z0 + (ib[1] ?? 0) * CELL);
    c.set(x0 + (ic[0] ?? 0) * CELL, at(ic), z0 + (ic[1] ?? 0) * CELL);
    n.subVectors(c, b).cross(new THREE.Vector3().subVectors(a, b)).normalize();
    if (n.y < 0) n.negate();
    const hy = (a.y + b.y + c.y) / 3;
    const dd = Math.min(
      D[(ia[1] ?? 0) * (nx + 1) + (ia[0] ?? 0)] ?? 1e9,
      D[(ib[1] ?? 0) * (nx + 1) + (ib[0] ?? 0)] ?? 1e9,
      D[(ic[1] ?? 0) * (nx + 1) + (ic[0] ?? 0)] ?? 1e9
    );
    const slope = 1 - n.y;
    if (dd < WALL + 1.2) tmp.copy(dirt);
    else if (water && hy < waterLevel + 0.9) tmp.copy(sand);
    else if (slope > 0.42) tmp.copy(biome.strata ? (Math.floor(hy / 2.4) % 2 === 0 ? rock : rock2) : rock);
    else if (snow && hy > baseY + biome.snowLine) tmp.copy(snow);
    else tmp.copy(cellParity ? grassA : grassB);
    // tiny per-facet jitter gives the hand-painted, pixel-y look
    const j = 0.94 + ((Math.sin(a.x * 12.9898 + a.z * 78.233) * 43758.5453) % 1 + 1) % 1 * 0.1;
    tmp.multiplyScalar(j);
    for (const v of [a, b, c]) {
      pos[p] = v.x;
      pos[p + 1] = v.y;
      pos[p + 2] = v.z;
      col[p] = tmp.r;
      col[p + 1] = tmp.g;
      col[p + 2] = tmp.b;
      p += 3;
    }
  };
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const parity = (i + j) % 2;
      // alternate the diagonal for a less regular facet pattern
      if ((i + j) % 2 === 0) {
        tri([i, j], [i, j + 1], [i + 1, j], parity);
        tri([i + 1, j], [i, j + 1], [i + 1, j + 1], parity);
      } else {
        tri([i, j], [i, j + 1], [i + 1, j + 1], parity);
        tri([i, j], [i + 1, j + 1], [i + 1, j], parity);
      }
    }
  }
  const terrain = new THREE.BufferGeometry();
  terrain.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  terrain.setAttribute('color', new THREE.BufferAttribute(col, 3));
  terrain.computeVertexNormals();

  // the visual ground dips 0.3 m under the road ribbon; physics drives on the road surface itself
  const HP = new Float32Array(H.length);
  for (let k = 0; k < H.length; k++) HP[k] = (H[k] ?? 0) + ((D[k] ?? 1e9) < WALL + 0.6 ? 0.3 : 0);
  grids.set(track.day, { x0, z0, nx, nz, cell: CELL, heights: HP, waterLevel: water ? waterLevel : null });

  // bilinear sample of the built heightfield (matches the rendered mesh), floored at the water
  samplers.set(track.day, (x: number, z: number) => {
    const fx = Math.max(0, Math.min(nx - 1e-3, (x - x0) / CELL));
    const fz = Math.max(0, Math.min(nz - 1e-3, (z - z0) / CELL));
    const i = Math.floor(fx);
    const j = Math.floor(fz);
    const u = fx - i;
    const v = fz - j;
    const at = (ii: number, jj: number) => H[jj * (nx + 1) + ii] ?? 0;
    const h = (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
    return { h, water: water ? waterLevel : -Infinity };
  });

  const center = new THREE.Vector2(x0 + (nx * CELL) / 2, z0 + (nz * CELL) / 2);
  const size = Math.max(nx, nz) * CELL;

  /* ── props ── */
  const props = new Map<PropId, THREE.Matrix4[]>();
  const add = (id: PropId, x: number, y: number, z: number, yaw: number, s: number) => {
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw),
      new THREE.Vector3(s, s, s)
    );
    const list = props.get(id);
    if (list) list.push(m);
    else props.set(id, [m]);
  };
  const groundAt = (x: number, z: number) => heightAt(x, z).h;

  scatter(rng, biome, track, x0, z0, nx * CELL, nz * CELL, heightAt, waterLevel, add);
  trackside(rng, biome, track, groundAt, add);
  if (water && !biome.lava) {
    let placed = 0;
    for (let k = 0; k < 600 && placed < 14; k++) {
      const x = x0 + rng.next() * nx * CELL;
      const z = z0 + rng.next() * nz * CELL;
      if (heightAt(x, z).h > waterLevel - 1.5) continue;
      add(placed % 5 === 0 ? 'boat' : 'buoy', x, waterLevel, z, rng.range(0, Math.PI * 2), 1);
      placed++;
    }
  }
  return { terrain, waterLevel, center, size, props };
};

const BIG: ReadonlySet<PropId> = new Set<PropId>(['mesa', 'lighthouse', 'windmill', 'cabin', 'radioTower', 'toriiGate', 'boulderLarge']);

const scatter = (
  rng: Rng,
  biome: Biome,
  track: Track,
  x0: number,
  z0: number,
  w: number,
  h: number,
  heightAt: (x: number, z: number) => { h: number; d: number },
  waterLevel: number,
  add: (id: PropId, x: number, y: number, z: number, yaw: number, s: number) => void
) => {
  const weights = biome.props.map(([, wt]) => wt);
  const count = Math.min(2200, Math.round(((w * h) / 1000) * biome.density));
  for (let k = 0; k < count; k++) {
    // clumped placement: half the props gather around seed points, like real forests
    let x = x0 + rng.next() * w;
    let z = z0 + rng.next() * h;
    if (k % 2 === 1 && k > 10) {
      x += rng.range(-14, 14);
      z += rng.range(-14, 14);
    }
    const g = heightAt(x, z);
    const [id] = biome.props[rng.weighted(weights)] ?? biome.props[0] ?? ['boulder', 1];
    const clearance = BIG.has(id) ? WALL + 30 : WALL + 4.5;
    if (g.d < clearance) continue;
    if (biome.water && g.h < waterLevel + 0.4) continue;
    const s = BIG.has(id) ? rng.range(0.9, 1.15) : rng.range(0.75, 1.3);
    add(id, x, g.h - 0.15, z, rng.range(0, Math.PI * 2), s);
  }
  void track;
};

const trackside = (
  rng: Rng,
  biome: Biome,
  track: Track,
  groundAt: (x: number, z: number) => number,
  add: (id: PropId, x: number, y: number, z: number, yaw: number, s: number) => void
) => {
  const has = (id: PropId) => biome.trackside.includes(id);
  const at = (s: number, lateral: number) => {
    const i = Math.max(0, Math.min(track.count - 1, Math.round(s)));
    const hd = track.heading[i] ?? 0;
    const x = (track.x[i] ?? 0) - Math.cos(hd) * lateral;
    const z = (track.z[i] ?? 0) + Math.sin(hd) * lateral;
    return { x, z, y: groundAt(x, z), heading: hd };
  };

  for (const piece of track.pieces) {
    if (piece.type === 'straight') {
      const len = piece.endS - piece.startS;
      if (has('lamp')) for (let s = piece.startS + 8; s < piece.endS - 6; s += 26) {
        const side = Math.floor(s / 26) % 2 ? 1 : -1;
        const q = at(s, side * (WALL + 1.6));
        add('lamp', q.x, q.y, q.z, q.heading + (side > 0 ? 0 : Math.PI), 1);
      }
      if (has('billboard') && len > 40 && rng.next() < 0.6) {
        const side = rng.sign();
        const q = at(piece.startS + len / 2, side * (WALL + 6));
        add('billboard', q.x, q.y, q.z, q.heading + (side > 0 ? -Math.PI / 2 : Math.PI / 2), 1);
      }
      const edge = biome.trackside.filter((id) => id === 'hayBale' || id === 'barrel' || id === 'crate' || id === 'fence');
      if (edge.length && len > 30) {
        const id = edge[rng.int(0, edge.length - 1)] ?? 'barrel';
        const side = rng.sign();
        for (let s = piece.startS + 10; s < piece.endS - 10; s += id === 'fence' ? 4.2 : 9) {
          const q = at(s, side * (WALL + 1.4));
          add(id, q.x, q.y, q.z, q.heading + (id === 'fence' ? Math.PI / 2 : 0), 1);
        }
      }
      continue;
    }
    // corners: tyre wall on the outside, chevrons before turn-in, cones on the apex
    const dir = piece.dir;
    const outside = dir > 0 ? 1 : -1; // left turn → outside is the right (+lateral)
    if (has('tireStack')) for (let s = piece.startS + 2; s <= piece.endS - 2; s += 3.2) {
      const q = at(s, outside * (WALL + 0.5));
      add('tireStack', q.x, q.y, q.z, 0, 1);
    }
    const chevron: PropId = dir > 0 ? 'chevronL' : 'chevronR';
    if (has(chevron)) for (const back of [10, 18, 26]) {
      const q = at(piece.startS - back, outside * (WALL - 0.2));
      add(chevron, q.x, q.y, q.z, q.heading + Math.PI, 1);
    }
    if (has('cone') || has('coneTall')) {
      const id: PropId = has('cone') ? 'cone' : 'coneTall';
      const mid = (piece.startS + piece.endS) / 2;
      for (const off of [-3, 0, 3]) {
        const q = at(mid + off, -outside * (ROAD_HALF + 0.7));
        add(id, q.x, q.y, q.z, rng.range(0, 6), 1);
      }
    }
  }

  // start / finish dressing and end-of-road barriers
  for (const s of [track.startS, track.finishS]) {
    if (has('flag')) for (const side of [1, -1]) {
      const q = at(s + 4, side * (WALL + 1.2));
      add('flag', q.x, q.y, q.z, q.heading + Math.PI / 2, 1);
    }
  }
  for (const s of [1.5, track.length - 1.5]) {
    for (let l = -WALL + 1; l <= WALL - 1; l += 2.1) {
      const q = at(s, l);
      add('barrier', q.x, q.y + 0.3, q.z, q.heading, 1);
    }
  }
};
