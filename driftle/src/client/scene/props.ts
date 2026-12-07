import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { PropId } from '../../shared/biomes';

/**
 * Procedural low-poly prop library (73 items). Every prop is a single vertex-colored,
 * flat-shaded geometry built from three.js primitives, so each prop type renders as one
 * InstancedMesh no matter how many are placed. Units are metres; y = 0 is the ground.
 */

type G = THREE.BufferGeometry;

const paint = (g: G, hex: string): G => {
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

type Xf = { x?: number; y?: number; z?: number; rx?: number; ry?: number; rz?: number; sx?: number; sy?: number; sz?: number };
const place = (g: G, t: Xf): G => {
  g.scale(t.sx ?? 1, t.sy ?? 1, t.sz ?? 1);
  if (t.rx) g.rotateX(t.rx);
  if (t.rz) g.rotateZ(t.rz);
  if (t.ry) g.rotateY(t.ry);
  g.translate(t.x ?? 0, t.y ?? 0, t.z ?? 0);
  return g;
};

/** cylinder whose base sits at t.y */
const cyl = (rTop: number, rBot: number, h: number, seg: number, hex: string, t: Xf = {}): G => {
  const g = new THREE.CylinderGeometry(rTop, rBot, h, seg);
  g.translate(0, h / 2, 0);
  return paint(place(g, t), hex);
};
const cone = (r: number, h: number, seg: number, hex: string, t: Xf = {}): G => {
  const g = new THREE.ConeGeometry(r, h, seg);
  g.translate(0, h / 2, 0);
  return paint(place(g, t), hex);
};
const box = (w: number, h: number, d: number, hex: string, t: Xf = {}): G => {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(0, h / 2, 0);
  return paint(place(g, t), hex);
};
const blob = (r: number, hex: string, t: Xf = {}, detail = 0): G => paint(place(new THREE.IcosahedronGeometry(r, detail), t), hex);
const dome = (r: number, hex: string, t: Xf = {}): G => paint(place(new THREE.SphereGeometry(r, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), t), hex);
const octa = (r: number, hex: string, t: Xf = {}): G => paint(place(new THREE.OctahedronGeometry(r, 0), t), hex);
const merge = (...parts: G[]): G => mergeGeometries(parts, false) ?? parts[0] ?? new THREE.BufferGeometry();

const BARK = '#6b4a2f';
const PINE = '#2f6b3a';
const PINE_D = '#25592f';

const pineGeo = (s: number, snow: boolean): G => {
  const parts: G[] = [cyl(0.22 * s, 0.3 * s, 1.3 * s, 6, BARK)];
  const layers: Array<[number, number, number]> = [
    [1.9, 2.5, 1.0],
    [1.5, 2.2, 2.2],
    [1.05, 1.9, 3.3],
    [0.6, 1.5, 4.3],
  ];
  layers.forEach(([r, h, y], i) => {
    parts.push(cone(r * s, h * s, 7, i % 2 ? PINE : PINE_D, { y: y * s, ry: i * 0.4 }));
    if (snow) parts.push(cone(r * s * 0.7, h * s * 0.45, 7, '#f4f8fb', { y: (y + h * 0.55) * s, ry: i * 0.4 }));
  });
  return merge(...parts);
};

const roundTree = (s: number, leaf: string, leaf2: string, trunk = BARK): G =>
  merge(
    cyl(0.25 * s, 0.35 * s, 2.4 * s, 6, trunk),
    blob(1.9 * s, leaf, { y: 3.6 * s, sy: 0.9 }),
    blob(1.3 * s, leaf2, { x: 1.1 * s, y: 3.1 * s, z: 0.4 * s }),
    blob(1.2 * s, leaf2, { x: -0.9 * s, y: 3.4 * s, z: -0.6 * s })
  );

const palmGeo = (lean: number): G => {
  const parts: G[] = [];
  let x = 0;
  let y = 0;
  for (let i = 0; i < 6; i++) {
    parts.push(cyl(0.2, 0.26, 1.0, 6, i % 2 ? '#8a6a45' : '#7a5c3a', { x, y, rz: -lean * 0.12 * i }));
    x += lean * 0.18 * i;
    y += 0.97;
  }
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * Math.PI * 2;
    parts.push(box(0.5, 0.08, 2.6, k % 2 ? '#3f9a3a' : '#2f8a32', { x: x + Math.sin(a) * 1.1, y: y + 0.1, z: Math.cos(a) * 1.1, rx: 0.45, ry: a }));
  }
  parts.push(blob(0.22, '#5a3d22', { x: x + 0.2, y: y - 0.2 }), blob(0.22, '#5a3d22', { x: x - 0.2, y: y - 0.25, z: 0.15 }));
  return merge(...parts);
};

const deadTreeGeo = (hex: string): G =>
  merge(
    cyl(0.18, 0.32, 3.2, 6, hex),
    cyl(0.07, 0.12, 1.6, 5, hex, { y: 2.2, rz: 0.9 }),
    cyl(0.06, 0.11, 1.4, 5, hex, { y: 2.6, rz: -0.8, ry: 1.2 }),
    cyl(0.05, 0.09, 1.1, 5, hex, { y: 3.0, rz: 0.6, ry: 2.4 })
  );

const crystal = (hex: string, s = 1): G => octa(0.6 * s, hex, { sy: 2.4, y: 1.3 * s });

const BUILDERS: Record<PropId, () => G> = {
  pine: () => pineGeo(1, false),
  pineTall: () => pineGeo(1.5, false),
  pineSmall: () => pineGeo(0.65, false),
  snowPine: () => pineGeo(1, true),
  snowPineTall: () => pineGeo(1.5, true),
  oak: () => roundTree(1, '#4c9a3c', '#57a845'),
  oakLarge: () => roundTree(1.5, '#468f37', '#509d40'),
  birch: () =>
    merge(
      cyl(0.18, 0.22, 3.4, 6, '#ece8df'),
      box(0.4, 0.12, 0.05, '#2b2b2b', { y: 1.1, z: 0.18 }),
      box(0.4, 0.12, 0.05, '#2b2b2b', { y: 2.2, z: -0.18, ry: 1 }),
      blob(1.3, '#d8c24a', { y: 4.0, sy: 1.2 }),
      blob(0.9, '#e2cd56', { x: 0.7, y: 3.5 })
    ),
  autumnOrange: () => roundTree(1.1, '#e07a2c', '#ea8b35'),
  autumnRed: () => roundTree(1.1, '#c8402e', '#d24d36'),
  autumnYellow: () => roundTree(1.1, '#e3b52f', '#ecc240'),
  palm: () => palmGeo(0.3),
  palmLeaning: () => palmGeo(1),
  acacia: () =>
    merge(
      cyl(0.18, 0.28, 2.6, 6, '#6a4b2c'),
      cyl(0.1, 0.14, 1.6, 5, '#6a4b2c', { y: 2.2, rz: 0.6 }),
      cyl(0.1, 0.14, 1.6, 5, '#6a4b2c', { y: 2.2, rz: -0.6 }),
      cyl(3.0, 3.4, 0.6, 9, '#7d8a3a', { y: 3.3 }),
      cyl(2.2, 2.8, 0.5, 9, '#6f7c33', { y: 3.85 })
    ),
  cherry: () => roundTree(1, '#f2a6c4', '#f7bad2', '#5a3b2b'),
  cherryLarge: () => roundTree(1.45, '#ee9abc', '#f5b4cd', '#5a3b2b'),
  willow: () => {
    const parts: G[] = [cyl(0.3, 0.45, 2.6, 6, '#5a4632'), blob(2.2, '#5f8f3a', { y: 3.6, sy: 0.7 })];
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2;
      parts.push(box(0.35, 2.4, 0.12, k % 2 ? '#6f9e44' : '#5f8f3a', { x: Math.sin(a) * 1.9, y: 1.3, z: Math.cos(a) * 1.9, ry: a }));
    }
    return merge(...parts);
  },
  deadTree: () => deadTreeGeo('#8a7a66'),
  deadTreeBlack: () => deadTreeGeo('#1d1a19'),
  saguaro: () =>
    merge(
      cyl(0.42, 0.45, 4.6, 8, '#4f8a3c'),
      dome(0.42, '#4f8a3c', { y: 4.6 }),
      cyl(0.22, 0.24, 1.1, 7, '#4f8a3c', { x: 0.75, y: 1.9, rz: Math.PI / 2 }),
      cyl(0.24, 0.24, 1.5, 7, '#4f8a3c', { x: 1.2, y: 1.9 }),
      cyl(0.2, 0.22, 0.9, 7, '#4f8a3c', { x: -0.6, y: 2.6, rz: -Math.PI / 2 }),
      cyl(0.2, 0.2, 1.2, 7, '#4f8a3c', { x: -1.0, y: 2.6 })
    ),
  barrelCactus: () => merge(cyl(0.55, 0.6, 0.9, 10, '#5d9a46'), dome(0.55, '#5d9a46', { y: 0.9 }), blob(0.16, '#f06a9a', { y: 1.4 })),
  pricklyPear: () =>
    merge(
      blob(0.5, '#6fa64a', { y: 0.5, sz: 0.3 }),
      blob(0.42, '#78b052', { x: 0.45, y: 1.1, sz: 0.3, rz: -0.5 }),
      blob(0.4, '#6fa64a', { x: -0.4, y: 1.15, sz: 0.3, rz: 0.4 }),
      blob(0.1, '#e8506a', { x: 0.6, y: 1.55 })
    ),
  bush: () => merge(blob(0.9, '#3f8f37', { y: 0.6 }), blob(0.7, '#4a9d40', { x: 0.7, y: 0.5 }), blob(0.6, '#378230', { x: -0.6, y: 0.45, z: 0.3 })),
  bushFlower: () =>
    merge(
      blob(0.9, '#3f8f37', { y: 0.6 }),
      blob(0.7, '#4a9d40', { x: 0.7, y: 0.5 }),
      blob(0.15, '#f472b6', { y: 1.4 }),
      blob(0.15, '#fde047', { x: 0.8, y: 1.1 }),
      blob(0.15, '#f8fafc', { x: -0.5, y: 1.2, z: 0.4 })
    ),
  bushDry: () => {
    const parts: G[] = [];
    for (let k = 0; k < 9; k++) parts.push(cone(0.08, 1.1, 4, k % 2 ? '#a88a55' : '#8f7444', { rz: 0.5 * Math.sin(k), rx: 0.5 * Math.cos(k * 1.7) }));
    return merge(...parts);
  },
  grassTuft: () => {
    const parts: G[] = [];
    for (let k = 0; k < 7; k++) parts.push(cone(0.07, 0.9, 3, k % 2 ? '#c8b25a' : '#b8a04a', { x: Math.sin(k * 2.1) * 0.2, z: Math.cos(k * 2.1) * 0.2, rz: 0.3 * Math.sin(k) }));
    return merge(...parts);
  },
  reeds: () => {
    const parts: G[] = [];
    for (let k = 0; k < 6; k++) {
      const x = Math.sin(k * 2.4) * 0.3;
      const z = Math.cos(k * 2.4) * 0.3;
      parts.push(cyl(0.03, 0.04, 1.8, 4, '#6b8a3a', { x, z }), cyl(0.07, 0.07, 0.35, 5, '#5a3b22', { x, y: 1.6, z }));
    }
    return merge(...parts);
  },
  fern: () => {
    const parts: G[] = [];
    for (let k = 0; k < 7; k++) parts.push(box(0.25, 0.05, 1.3, '#3f8a39', { y: 0.3, z: 0.55, rx: -0.5, ry: (k / 7) * Math.PI * 2 }));
    return merge(...parts);
  },
  mushroomRed: () => merge(cyl(0.12, 0.16, 0.6, 6, '#f1ece2'), dome(0.45, '#d8352a', { y: 0.55 }), blob(0.07, '#ffffff', { x: 0.2, y: 0.85 }), blob(0.06, '#ffffff', { x: -0.15, y: 0.9, z: 0.15 })),
  mushroomBrown: () => merge(cyl(0.12, 0.16, 0.5, 6, '#efe6d6'), dome(0.42, '#8a5a35', { y: 0.45, sy: 0.6 })),
  mushroomGiant: () => merge(cyl(0.45, 0.6, 3.2, 8, '#efe6d6'), dome(2.2, '#c8402e', { y: 3.0, sy: 0.6 }), blob(0.3, '#ffffff', { x: 1, y: 3.9 }), blob(0.25, '#ffffff', { x: -0.8, y: 4.0, z: 0.6 })),
  pumpkin: () => merge(blob(0.5, '#e8781e', { y: 0.4, sy: 0.75 }, 1), cyl(0.05, 0.07, 0.25, 5, '#4f6b2a', { y: 0.75 })),
  crystalPurple: () => crystal('#b06bff'),
  crystalCyan: () => crystal('#4ee6f0'),
  crystalCluster: () =>
    merge(octa(0.5, '#c084fc', { sy: 2.6, y: 1.2 }), octa(0.35, '#67e8f9', { sy: 2.4, x: 0.6, y: 0.8, rz: -0.4 }), octa(0.3, '#f0abfc', { sy: 2.2, x: -0.55, y: 0.7, rz: 0.45 })),
  alienPod: () => merge(cyl(0.12, 0.18, 1.4, 6, '#2f7d6d'), blob(0.55, '#3df0c2', { y: 1.7, sy: 1.3 }, 1), blob(0.2, '#0d3b33', { y: 2.2 })),
  boulder: () => blob(1, '#8c8f96', { y: 0.55, sy: 0.75 }),
  boulderLarge: () => merge(blob(2.2, '#808590', { y: 1.2, sy: 0.7 }), blob(1.2, '#8f949e', { x: 1.6, y: 0.7 })),
  rockSpire: () => cone(1.6, 8, 5, '#9a8f84', { ry: 0.4 }),
  rockFlat: () => blob(1.4, '#9b968c', { y: 0.25, sy: 0.3 }),
  mesa: () => merge(cyl(9, 11, 6, 7, '#b4643a'), cyl(7.5, 9, 6, 7, '#c8774a', { y: 6 }), cyl(6.5, 7.5, 4, 7, '#a95a33', { y: 12 })),
  lavaRock: () => merge(blob(1.1, '#1f1a19', { y: 0.6, sy: 0.75 }), blob(0.35, '#ff6a1f', { x: 0.55, y: 0.9, z: 0.3 })),
  iceBlock: () => box(1.4, 1.4, 1.4, '#bfe6f2', { ry: 0.6, rz: 0.15 }),
  snowman: () => merge(blob(0.75, '#ffffff', { y: 0.7 }, 1), blob(0.55, '#ffffff', { y: 1.7 }, 1), blob(0.4, '#ffffff', { y: 2.45 }, 1), cone(0.08, 0.4, 5, '#f97316', { y: 2.45, z: 0.35, rx: Math.PI / 2 }), cyl(0.3, 0.3, 0.45, 8, '#111827', { y: 2.75 })),
  log: () => cyl(0.35, 0.35, 3, 7, '#7a5634', { rz: Math.PI / 2, x: 1.5, y: 0.35 }),
  stump: () => merge(cyl(0.45, 0.55, 0.6, 7, '#6e4c2e'), cyl(0.44, 0.44, 0.02, 7, '#c9a46e', { y: 0.6 })),
  bones: () => {
    const parts: G[] = [blob(0.35, '#ede6d6', { y: 0.3, x: 1.2 })];
    for (let k = 0; k < 5; k++) parts.push(box(0.1, 0.1, 1.1, '#ede6d6', { x: k * 0.25 - 0.4, y: 0.25, rx: 0.6 }));
    return merge(...parts);
  },
  termiteMound: () => merge(cone(1.1, 3.4, 6, '#a15f37'), cone(0.5, 1.6, 5, '#b06a3e', { x: 0.6, y: 0.4 })),
  stoneLantern: () => merge(box(0.6, 0.2, 0.6, '#8e8b86'), cyl(0.15, 0.15, 0.8, 6, '#8e8b86', { y: 0.2 }), box(0.7, 0.45, 0.7, '#9b9893', { y: 1.0 }), box(0.3, 0.2, 0.75, '#fde68a', { y: 1.1 }), cone(0.6, 0.4, 4, '#7d7a75', { y: 1.45, ry: Math.PI / 4 })),
  toriiGate: () =>
    merge(
      cyl(0.25, 0.28, 5, 8, '#d0342c', { x: -2.4 }),
      cyl(0.25, 0.28, 5, 8, '#d0342c', { x: 2.4 }),
      box(6.4, 0.4, 0.5, '#d0342c', { y: 4.0 }),
      box(7.2, 0.45, 0.7, '#1f1a19', { y: 4.9 })
    ),
  beachUmbrella: () => merge(cyl(0.05, 0.05, 2.4, 5, '#e5e7eb'), cone(1.4, 0.6, 8, '#f43f5e', { y: 2.0 }), cone(1.0, 0.5, 8, '#fef3c7', { y: 2.15 }), box(0.9, 0.03, 1.8, '#38bdf8', { x: 1.2 })),
  tent: () => merge(cone(1.6, 1.8, 4, '#f97316', { ry: Math.PI / 4, sz: 1.4 }), box(0.5, 0.9, 0.05, '#7c2d12', { z: 1.15 })),
  cabin: () =>
    merge(
      box(4, 2.6, 3.2, '#8a5a35'),
      cone(3.2, 1.6, 4, '#7f1d1d', { y: 2.6, ry: Math.PI / 4, sx: 1.25, sz: 1.0 }),
      box(0.8, 1.6, 0.1, '#3f2a1a', { z: 1.62 }),
      box(0.7, 0.6, 0.1, '#bfdbfe', { x: 1.2, y: 1.3, z: 1.62 }),
      box(0.5, 1.3, 0.5, '#6b6b6b', { x: -1.3, y: 2.8 })
    ),
  campfire: () =>
    merge(
      cyl(0.08, 0.08, 1.0, 5, '#6b4a2f', { rz: 1.2, x: 0.4, y: 0.1 }),
      cyl(0.08, 0.08, 1.0, 5, '#6b4a2f', { rz: -1.2, x: -0.4, y: 0.1 }),
      cone(0.35, 0.8, 5, '#f97316', { y: 0.1 }),
      cone(0.2, 0.55, 5, '#fde047', { y: 0.15 })
    ),
  windmill: () => {
    const parts: G[] = [cyl(0.8, 1.4, 7, 8, '#e7e2d6'), cone(1.0, 1.2, 8, '#7f1d1d', { y: 7 })];
    for (let k = 0; k < 4; k++) parts.push(box(0.5, 4, 0.08, '#f4f1ea', { y: 6.3, z: 1.1, rz: (k * Math.PI) / 2 + 0.3 }));
    return merge(...parts);
  },
  lighthouse: () =>
    merge(
      cyl(1.0, 1.6, 3, 10, '#f8fafc'),
      cyl(0.9, 1.0, 3, 10, '#dc2626', { y: 3 }),
      cyl(0.8, 0.9, 3, 10, '#f8fafc', { y: 6 }),
      cyl(0.7, 0.7, 1.0, 10, '#fde047', { y: 9 }),
      cone(0.9, 1.0, 10, '#dc2626', { y: 10 })
    ),
  buoy: () => merge(cyl(0.4, 0.5, 0.8, 8, '#ef4444', { y: -0.3 }), cyl(0.38, 0.4, 0.3, 8, '#f8fafc', { y: 0.5 }), cone(0.2, 0.5, 6, '#ef4444', { y: 0.8 })),
  boat: () => merge(box(1.6, 0.6, 4, '#f8fafc', { y: -0.2 }), cone(0.8, 1.2, 4, '#f8fafc', { z: 2.4, rx: Math.PI / 2, ry: Math.PI / 4, y: 0.1 }), cyl(0.05, 0.05, 3, 4, '#78716c', { y: 0.4 }), box(0.05, 2.2, 1.4, '#fef3c7', { y: 0.9, z: -0.6 })),
  radioTower: () => merge(cyl(0.15, 0.6, 14, 4, '#d1d5db'), box(1.0, 0.3, 1.0, '#dc2626', { y: 7 }), blob(0.25, '#ef4444', { y: 14.2 })),
  bench: () => merge(box(1.8, 0.08, 0.5, '#8a5a35', { y: 0.45 }), box(1.8, 0.5, 0.08, '#8a5a35', { y: 0.55, z: -0.25 }), box(0.08, 0.45, 0.45, '#374151', { x: -0.8 }), box(0.08, 0.45, 0.45, '#374151', { x: 0.8 })),
  fence: () => merge(box(0.12, 1.1, 0.12, '#7a5634', { x: -2 }), box(0.12, 1.1, 0.12, '#7a5634'), box(0.12, 1.1, 0.12, '#7a5634', { x: 2 }), box(4.2, 0.1, 0.06, '#8a6440', { y: 0.45 }), box(4.2, 0.1, 0.06, '#8a6440', { y: 0.85 })),
  billboard: () => merge(cyl(0.1, 0.1, 3, 5, '#374151', { x: -1.6 }), cyl(0.1, 0.1, 3, 5, '#374151', { x: 1.6 }), box(4.2, 2, 0.12, '#f8fafc', { y: 2.4 }), box(4.2, 0.6, 0.14, '#22d3ee', { y: 2.6 }), box(2.4, 0.3, 0.14, '#0f172a', { y: 3.6 })),
  cone: () => merge(box(0.5, 0.05, 0.5, '#111827'), cone(0.22, 0.7, 8, '#f97316', { y: 0.05 }), cyl(0.15, 0.17, 0.12, 8, '#f8fafc', { y: 0.3 })),
  coneTall: () => merge(cyl(0.2, 0.25, 0.08, 8, '#111827'), cyl(0.07, 0.07, 1.1, 6, '#f97316', { y: 0.08 }), cyl(0.075, 0.075, 0.18, 6, '#f8fafc', { y: 0.7 })),
  tireStack: () => merge(cyl(0.55, 0.55, 0.3, 10, '#1f2328'), cyl(0.55, 0.55, 0.3, 10, '#2a2f35', { y: 0.3 }), cyl(0.55, 0.55, 0.3, 10, '#1f2328', { y: 0.6 }), cyl(0.3, 0.3, 0.02, 10, '#f8fafc', { y: 0.9 })),
  barrel: () => merge(cyl(0.4, 0.4, 1.0, 10, '#2563eb'), cyl(0.41, 0.41, 0.08, 10, '#1e3a8a', { y: 0.3 }), cyl(0.41, 0.41, 0.08, 10, '#1e3a8a', { y: 0.7 })),
  hayBale: () => cyl(0.6, 0.6, 1.4, 10, '#e2c158', { rz: Math.PI / 2, x: 0.7, y: 0.6 }),
  crate: () => merge(box(1, 1, 1, '#b07a45'), box(1.02, 0.12, 1.02, '#8a5a35', { y: 0.44 })),
  barrier: () => merge(box(2, 0.8, 0.6, '#f8fafc'), box(0.5, 0.82, 0.62, '#dc2626', { x: -0.5 }), box(0.5, 0.82, 0.62, '#dc2626', { x: 0.5 })),
  chevronL: () => merge(cyl(0.06, 0.06, 1.0, 5, '#374151'), box(1.4, 0.8, 0.06, '#111827', { y: 1.0 }), box(0.18, 0.5, 0.08, '#facc15', { y: 1.15, x: -0.25, rz: -0.6 }), box(0.18, 0.5, 0.08, '#facc15', { y: 1.15, x: 0.25, rz: -0.6 })),
  chevronR: () => merge(cyl(0.06, 0.06, 1.0, 5, '#374151'), box(1.4, 0.8, 0.06, '#111827', { y: 1.0 }), box(0.18, 0.5, 0.08, '#facc15', { y: 1.15, x: -0.25, rz: 0.6 }), box(0.18, 0.5, 0.08, '#facc15', { y: 1.15, x: 0.25, rz: 0.6 })),
  lamp: () => merge(cyl(0.08, 0.12, 5, 6, '#4b5563'), box(1.4, 0.1, 0.12, '#4b5563', { y: 4.9, x: 0.6 }), box(0.5, 0.15, 0.3, '#fef9c3', { y: 4.75, x: 1.2 })),
  flag: () => merge(cyl(0.04, 0.05, 3.2, 5, '#e5e7eb'), box(1.2, 0.7, 0.04, '#22d3ee', { y: 2.4, x: 0.6 }), box(0.6, 0.35, 0.05, '#0f172a', { y: 2.6, x: 0.9 })),
};

export const PROP_COUNT = Object.keys(BUILDERS).length;

const cache = new Map<PropId, G>();

/** Shared geometry for a prop type (built once). */
export const propGeometry = (id: PropId): G => {
  const hit = cache.get(id);
  if (hit) return hit;
  const g = BUILDERS[id]();
  g.computeBoundingSphere();
  cache.set(id, g);
  return g;
};
