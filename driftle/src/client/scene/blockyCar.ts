import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ATLAS_H, ATLAS_W, FACES, type FaceName } from '../../shared/paint';
import type { ChassisId } from '../../shared/livery';
import { CHASSIS_SPECS } from '../../shared/sim/chassis';

/**
 * Procedural blocky cars in the Swervle style: a handful of flat panels, every one of them
 * mapped into the shared paint atlas so the whole body can be pixel-painted, plus dark glass,
 * lights, chrome bumpers and chunky wheels as vertex-colored trim.
 *
 * Car space: +Z forward (nose), +X is the car's left, +Y up, wheels on y = 0.
 */
type Profile = {
  length: number;
  width: number;
  bottom: number;
  belt: number;
  nose: number;
  hoodZ: number;
  roofFront: number;
  roofRear: number;
  roofY: number;
  tailZ: number;
  wheelR: number;
  axle: number;
  bed?: boolean;
};

const PROFILES: Record<ChassisId, Profile> = {
  hatch: { length: 3.8, width: 1.8, bottom: 0.3, belt: 0.95, nose: 0.8, hoodZ: 0.72, roofFront: 0.02, roofRear: -1.3, roofY: 1.66, tailZ: -1.72, wheelR: 0.37, axle: 1.2 },
  sedan: { length: 4.5, width: 1.85, bottom: 0.3, belt: 0.92, nose: 0.78, hoodZ: 1.0, roofFront: 0.28, roofRear: -0.92, roofY: 1.56, tailZ: -1.45, wheelR: 0.37, axle: 1.45 },
  wedge: { length: 4.3, width: 1.95, bottom: 0.26, belt: 0.76, nose: 0.48, hoodZ: 0.55, roofFront: -0.3, roofRear: -1.15, roofY: 1.24, tailZ: -1.8, wheelR: 0.38, axle: 1.35 },
  kei: { length: 4.0, width: 1.75, bottom: 0.34, belt: 0.98, nose: 0.88, hoodZ: 1.22, roofFront: 0.92, roofRear: -0.08, roofY: 1.8, tailZ: -0.12, wheelR: 0.38, axle: 1.3, bed: true },
};

type V = THREE.Vector3;
const v3 = (x: number, y: number, z: number): V => new THREE.Vector3(x, y, z);

type Panel = { face: FaceName; pts: V[]; u: V; v: V; out: V };

const newell = (pts: V[]): V => {
  const n = v3(0, 0, 0);
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    if (!a || !b) continue;
    n.x += (a.y - b.y) * (a.z + b.z);
    n.y += (a.z - b.z) * (a.x + b.x);
    n.z += (a.x - b.x) * (a.y + b.y);
  }
  return n.normalize();
};

/** Fan-triangulates a convex panel and maps it into its atlas rectangle. */
const panelGeometry = (panels: Panel[]): THREE.BufferGeometry => {
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  for (const p of panels) {
    let pts = p.pts;
    if (newell(pts).dot(p.out) < 0) pts = [...pts].reverse();
    const n = newell(pts);
    const us = pts.map((q) => q.dot(p.u));
    const vs = pts.map((q) => q.dot(p.v));
    const u0 = Math.min(...us);
    const u1 = Math.max(...us);
    const v0 = Math.min(...vs);
    const v1 = Math.max(...vs);
    const r = FACES[p.face];
    const toUv = (q: V): [number, number] => {
      const fu = (q.dot(p.u) - u0) / Math.max(1e-6, u1 - u0);
      const fv = (q.dot(p.v) - v0) / Math.max(1e-6, v1 - v0);
      // half-texel inset so neighbouring panels never bleed in
      const x = r.x + 0.02 + fu * (r.w - 0.04);
      const y = r.y + 0.02 + (1 - fv) * (r.h - 0.04);
      return [x / ATLAS_W, y / ATLAS_H];
    };
    const first = pts[0];
    if (!first) continue;
    for (let i = 1; i < pts.length - 1; i++) {
      const b = pts[i];
      const c = pts[i + 1];
      if (!b || !c) continue;
      for (const q of [first, b, c]) {
        pos.push(q.x, q.y, q.z);
        nor.push(n.x, n.y, n.z);
        uv.push(...toUv(q));
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
};

const colored = (g: THREE.BufferGeometry, hex: string): THREE.BufferGeometry => {
  const geo = g.index ? g.toNonIndexed() : g;
  geo.deleteAttribute('uv');
  const c = new THREE.Color(hex);
  const n = geo.getAttribute('position').count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) arr.set([c.r, c.g, c.b], i * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  geo.computeVertexNormals();
  return geo;
};

/** A flat colored quad (for glass), offset slightly off its panel. */
const quad = (pts: V[], out: V, hex: string): THREE.BufferGeometry => {
  let q = pts;
  if (newell(q).dot(out) < 0) q = [...q].reverse();
  const off = out.clone().multiplyScalar(0.008);
  const p = q.map((x) => x.clone().add(off));
  const a = p[0] ?? v3(0, 0, 0);
  const b = p[1] ?? a;
  const c = p[2] ?? a;
  const d = p[3] ?? a;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([a, b, c, a, c, d].flatMap((x) => [x.x, x.y, x.z]), 3));
  return colored(g, hex);
};

const box = (w: number, h: number, l: number, x: number, y: number, z: number, hex: string): THREE.BufferGeometry => {
  const g = new THREE.BoxGeometry(w, h, l);
  g.translate(x, y, z);
  return colored(g, hex);
};

export type BlockyCar = {
  paint: THREE.BufferGeometry;
  trim: THREE.BufferGeometry;
  wheel: THREE.BufferGeometry;
  wheels: Array<{ position: THREE.Vector3; front: boolean }>;
  /** trim + wheels in one geometry (ghosts: 2 draw calls per car) */
  trimWithWheels: THREE.BufferGeometry;
  wheelRadius: number;
  roofY: number;
  length: number;
  width: number;
  rear: { z: number; y: number; halfWidth: number };
};

const GLASS = '#1c2433';
const TRIM = '#1a1d22';
const CHROME = '#d5dbe2';

const build = (chassis: ChassisId): BlockyCar => {
  const p = PROFILES[chassis];
  // physical length comes from the handling spec so collision and visuals agree
  const k = CHASSIS_SPECS[chassis].body.length / p.length;
  const L = p.length * k;
  const W = p.width;
  const zf = L / 2;
  const zb = -L / 2;
  const xl = W / 2;
  const hoodZ = p.hoodZ * k;
  const roofFront = p.roofFront * k;
  const roofRear = p.roofRear * k;
  const tailZ = p.tailZ * k;
  const { bottom, belt, nose, roofY } = p;

  const X = v3(1, 0, 0);
  const Y = v3(0, 1, 0);
  const Z = v3(0, 0, 1);
  const nX = v3(-1, 0, 0);
  const nZ = v3(0, 0, -1);
  const slope = (z0: number, y0: number, z1: number, y1: number) => v3(0, y1 - y0, z1 - z0).normalize();

  const panels: Panel[] = [
    { face: 'sideL', pts: [v3(xl, bottom, zb), v3(xl, bottom, zf), v3(xl, nose, zf), v3(xl, belt, hoodZ), v3(xl, belt, zb)], u: nZ, v: Y, out: X },
    { face: 'sideR', pts: [v3(-xl, bottom, zb), v3(-xl, bottom, zf), v3(-xl, nose, zf), v3(-xl, belt, hoodZ), v3(-xl, belt, zb)], u: Z, v: Y, out: nX },
    { face: 'cabinL', pts: [v3(xl, belt, tailZ), v3(xl, belt, hoodZ), v3(xl, roofY, roofFront), v3(xl, roofY, roofRear)], u: nZ, v: Y, out: X },
    { face: 'cabinR', pts: [v3(-xl, belt, tailZ), v3(-xl, belt, hoodZ), v3(-xl, roofY, roofFront), v3(-xl, roofY, roofRear)], u: Z, v: Y, out: nX },
    { face: 'front', pts: [v3(-xl, bottom, zf), v3(xl, bottom, zf), v3(xl, nose, zf), v3(-xl, nose, zf)], u: X, v: Y, out: Z },
    { face: 'back', pts: [v3(-xl, bottom, zb), v3(xl, bottom, zb), v3(xl, belt, zb), v3(-xl, belt, zb)], u: nX, v: Y, out: nZ },
    { face: 'hood', pts: [v3(-xl, belt, hoodZ), v3(xl, belt, hoodZ), v3(xl, nose, zf), v3(-xl, nose, zf)], u: nX, v: slope(hoodZ, belt, zf, nose), out: Y },
    { face: 'roof', pts: [v3(-xl, roofY, roofRear), v3(xl, roofY, roofRear), v3(xl, roofY, roofFront), v3(-xl, roofY, roofFront)], u: nX, v: Z, out: Y },
    { face: 'windshield', pts: [v3(-xl, belt, hoodZ), v3(xl, belt, hoodZ), v3(xl, roofY, roofFront), v3(-xl, roofY, roofFront)], u: nX, v: slope(hoodZ, belt, roofFront, roofY), out: v3(0, 1, 1).normalize() },
    { face: 'rearGlass', pts: [v3(-xl, belt, tailZ), v3(xl, belt, tailZ), v3(xl, roofY, roofRear), v3(-xl, roofY, roofRear)], u: X, v: slope(tailZ, belt, roofRear, roofY), out: v3(0, 1, -1).normalize() },
  ];
  if (tailZ - zb > 0.05) {
    panels.push({ face: 'trunk', pts: [v3(-xl, belt, zb), v3(xl, belt, zb), v3(xl, belt, tailZ), v3(-xl, belt, tailZ)], u: nX, v: Z, out: Y });
  }
  const paint = panelGeometry(panels);

  /* ── trim ── */
  const trim: THREE.BufferGeometry[] = [];
  const h = roofY - belt;
  const zAt = (zBelt: number, zRoof: number, y: number) => zBelt + ((zRoof - zBelt) * (y - belt)) / h;
  // side windows split by a B-pillar
  const y0 = belt + 0.09;
  const y1 = roofY - 0.08;
  for (const side of [1, -1] as const) {
    const x = side * xl;
    const out = side === 1 ? X : nX;
    const fz0 = zAt(hoodZ, roofFront, y0) - 0.1;
    const fz1 = zAt(hoodZ, roofFront, y1) - 0.1;
    const rz0 = zAt(tailZ, roofRear, y0) + 0.1;
    const rz1 = zAt(tailZ, roofRear, y1) + 0.1;
    const mid = (fz0 + fz1 + rz0 + rz1) / 4;
    trim.push(quad([v3(x, y0, mid + 0.05), v3(x, y0, fz0), v3(x, y1, fz1), v3(x, y1, mid + 0.05)], out, GLASS));
    if (!p.bed) trim.push(quad([v3(x, y0, rz0), v3(x, y0, mid - 0.05), v3(x, y1, mid - 0.05), v3(x, y1, rz1)], out, GLASS));
  }
  const glassOn = (zb0: number, zr0: number, out: V) => {
    const t0 = 0.12;
    const t1 = 0.9;
    const ya = belt + h * t0;
    const yb = belt + h * t1;
    const za = zb0 + (zr0 - zb0) * t0;
    const zbb = zb0 + (zr0 - zb0) * t1;
    const xi = xl - 0.1;
    trim.push(quad([v3(-xi, ya, za), v3(xi, ya, za), v3(xi, yb, zbb), v3(-xi, yb, zbb)], out, GLASS));
  };
  glassOn(hoodZ, roofFront, v3(0, 1, 1).normalize());
  glassOn(tailZ, roofRear, v3(0, 1, -1).normalize());
  // lights, bumpers, underbody
  for (const side of [1, -1]) {
    trim.push(box(0.36, 0.14, 0.04, side * (xl - 0.3), nose - 0.13, zf + 0.02, '#fff4c2'));
    trim.push(box(0.4, 0.13, 0.04, side * (xl - 0.3), belt - 0.16, zb - 0.02, '#e11d48'));
  }
  trim.push(box(W + 0.06, 0.16, 0.16, 0, bottom + 0.05, zf + 0.02, CHROME));
  trim.push(box(W + 0.06, 0.16, 0.16, 0, bottom + 0.05, zb - 0.02, CHROME));
  trim.push(box(W * 0.5, 0.1, 0.03, 0, bottom + 0.25, zf + 0.015, TRIM));
  trim.push(box(W - 0.04, 0.04, L - 0.1, 0, bottom + 0.01, 0, TRIM));
  if (p.bed) {
    // open pickup bed: rails along the deck
    const len = tailZ - zb;
    for (const side of [1, -1]) trim.push(box(0.08, 0.22, len, side * (xl - 0.04), belt + 0.11, zb + len / 2, TRIM));
    trim.push(box(W, 0.22, 0.08, 0, belt + 0.11, zb + 0.04, TRIM));
  }
  const trimGeo = mergeGeometries(trim, false) ?? new THREE.BufferGeometry();

  /* ── wheels ── */
  const r = p.wheelR;
  const tire = new THREE.CylinderGeometry(r, r, 0.3, 12);
  tire.rotateZ(Math.PI / 2);
  const hub = new THREE.CylinderGeometry(r * 0.52, r * 0.52, 0.32, 8);
  hub.rotateZ(Math.PI / 2);
  const wheel = mergeGeometries([colored(tire, '#1f2328'), colored(hub, '#aeb6bf')], false) ?? colored(tire, '#1f2328');
  const axle = p.axle * k;
  const wx = xl - 0.1;
  const wheels = [
    { position: v3(wx, r, axle), front: true },
    { position: v3(-wx, r, axle), front: true },
    { position: v3(wx, r, -axle), front: false },
    { position: v3(-wx, r, -axle), front: false },
  ];
  const trimWithWheels =
    mergeGeometries(
      [
        trimGeo,
        ...wheels.map((w) => {
          const g = wheel.clone();
          g.translate(w.position.x, w.position.y, w.position.z);
          return g;
        }),
      ],
      false
    ) ?? trimGeo;

  return {
    paint,
    trim: trimGeo,
    wheel,
    wheels,
    trimWithWheels,
    wheelRadius: r,
    roofY,
    length: L,
    width: W,
    rear: { z: zb, y: belt - 0.16, halfWidth: xl - 0.3 },
  };
};

const cache = new Map<ChassisId, BlockyCar>();

export const blockyCar = (chassis: ChassisId): BlockyCar => {
  const hit = cache.get(chassis);
  if (hit) return hit;
  const car = build(chassis);
  cache.set(chassis, car);
  return car;
};
