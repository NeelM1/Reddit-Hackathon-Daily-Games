/**
 * The 30 daily blueprints: a foundation, an exact 7-block queue, a par height and a seeded
 * record silhouette. The seeds come from `npm run seed` (tools/seed.ts), which searches each
 * blueprint with the same physics the game runs, so every seeded record is a real, settled tower.
 *
 * Coordinates: metres, y down, ground datum y = 0 (height = -y). Playable width is about x ±7.
 */
import type { MaterialId, PlacedBlock, ShapeId, Vec } from './shapes';
import seeds from './seeds.json';

export type FoundationPart =
  | { kind: 'static'; verts: Vec[] }
  /** A plank on a pin. Tilts until it rests on the shoulders of its base. */
  | { kind: 'seesaw'; x: number; top: number; w: number; h: number };

export interface QueueBlock {
  s: ShapeId;
  m: MaterialId;
}

export interface Blueprint {
  /** 1-based number shown as "07 // ..." */
  no: number;
  name: string;
  /** One line shown under the title on the start card. */
  brief: string;
  foundation: FoundationPart[];
  queue: QueueBlock[];
  par: number;
  record: { height: number; blocks: PlacedBlock[] } | null;
}

/* ───────── foundation helpers ───────── */

/** How far foundations reach down into the void (drawn as a fading section cut). */
export const FOOT = 9;

const P = (x: number, h: number): Vec => ({ x, y: -h });

/** Column from the void up to `top`, centred on x. */
const pillar = (x: number, w: number, top: number): FoundationPart => ({
  kind: 'static',
  verts: [P(x - w / 2, top), P(x + w / 2, top), P(x + w / 2, -FOOT), P(x - w / 2, -FOOT)],
});

/** Column between two x edges. */
const mass = (x0: number, x1: number, top: number): FoundationPart => ({
  kind: 'static',
  verts: [P(x0, top), P(x1, top), P(x1, -FOOT), P(x0, -FOOT)],
});

/** Free polygon given as [x, height] pairs (must be convex). */
const poly = (...pts: [number, number][]): FoundationPart => ({ kind: 'static', verts: pts.map(([x, h]) => P(x, h)) });

/** Floating slab; `top` is the height of its centre-top before tilting, `deg` tilts clockwise. */
const slab = (cx: number, top: number, w: number, h: number, deg = 0): FoundationPart => {
  const a = (deg * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  const cy = -top + h / 2;
  const corners: Vec[] = [
    { x: -w / 2, y: -h / 2 },
    { x: w / 2, y: -h / 2 },
    { x: w / 2, y: h / 2 },
    { x: -w / 2, y: h / 2 },
  ];
  return { kind: 'static', verts: corners.map((v) => ({ x: cx + v.x * c - v.y * s, y: cy + v.x * s + v.y * c })) };
};

/** A bowl made of short convex segments along a circle (centre height ch, radius r). */
const arc = (cx: number, ch: number, r: number, fromDeg: number, toDeg: number, n: number, thick = 0.5): FoundationPart[] => {
  const pts: Vec[] = [];
  for (let i = 0; i <= n; i++) {
    const t = ((fromDeg + ((toDeg - fromDeg) * i) / n) * Math.PI) / 180;
    pts.push({ x: Math.sin(t), y: Math.cos(t) });
  }
  const out: FoundationPart[] = [];
  for (let i = 0; i < n; i++) {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    out.push({
      kind: 'static',
      verts: [
        { x: cx + a.x * r, y: -ch + a.y * r },
        { x: cx + b.x * r, y: -ch + b.y * r },
        { x: cx + b.x * (r + thick), y: -ch + b.y * (r + thick) },
        { x: cx + a.x * (r + thick), y: -ch + a.y * (r + thick) },
      ],
    });
  }
  return out;
};

/** A seesaw plank on a pin with its supporting base. Max tilt is atan(0.3 / (baseW / 2)). */
const seesaw = (x: number, top: number, w: number, baseW = 3.2): FoundationPart[] => [
  pillar(x, baseW, top - 0.3),
  poly([x - 0.4, top - 0.3], [x, top - 0.02], [x + 0.4, top - 0.3]),
  { kind: 'seesaw', x, top, w, h: 0.45 },
];

/* ───────── queue helper ───────── */

const Q = (...items: string[]): QueueBlock[] =>
  items.map((it) => {
    const [s, m] = it.split(':') as [ShapeId, MaterialId];
    return { s, m };
  });

type Draft = Omit<Blueprint, 'no' | 'par' | 'record'>;

const DRAFTS: Draft[] = [
  {
    name: 'Twin Piers',
    brief: 'Two narrow piers. Bridge them first.',
    foundation: [pillar(-2.4, 1.2, 3), pillar(2.4, 1.2, 3)],
    queue: Q('beam6:oak', 'slab:slate', 'column:oak', 'column:oak', 'plank3:terra', 'cube:oak', 'weight:brass'),
  },
  {
    name: 'The Fulcrum',
    brief: 'The deck pivots. Keep the weight centred.',
    foundation: seesaw(0, 3, 7),
    queue: Q('cube:slate', 'beam4:oak', 'post:oak', 'post:oak', 'plank3:oak', 'weight:brass', 'tri:terra'),
  },
  {
    name: 'Cliffside',
    brief: 'Stepped rock, open air to the right.',
    foundation: [mass(-6.5, -3.5, 5), mass(-3.5, -1.2, 3.5), mass(-1.2, 0.6, 2)],
    queue: Q('slab:oak', 'lbracket:oak', 'beam4:slate', 'column:oak', 'cube:terra', 'plank3:oak', 'weight:brass'),
  },
  {
    name: 'Curved Cradle',
    brief: 'A shallow bowl. Things roll to the middle.',
    foundation: [...arc(0, 5.5, 3.4, -62, 62, 8), pillar(0, 1.6, 2.1)],
    queue: Q('slab:slate', 'beam6:oak', 'post:oak', 'post:oak', 'beam4:oak', 'tri:terra', 'cube:oak'),
  },
  {
    name: 'The Needle',
    brief: 'One thin pier. Balance is everything.',
    foundation: [pillar(0, 0.9, 4)],
    queue: Q('plank3:oak', 'cube:slate', 'post:oak', 'beam4:oak', 'weight:brass', 'post:terra', 'cube:oak'),
  },
  {
    name: 'Ziggurat',
    brief: 'Three stepped terraces.',
    foundation: [mass(-4.2, 4.2, 1.5), mass(-2.6, 2.6, 3), mass(-1.1, 1.1, 4.5)],
    queue: Q('tri:oak', 'arch:oak', 'column:slate', 'beam4:terra', 'post:oak', 'wedge:oak', 'weight:brass'),
  },
  {
    name: 'Leaning Mast',
    brief: 'The pier leans right. Lean back.',
    foundation: [poly([-1.4, -FOOT], [-0.2, -FOOT], [-0.2, 0], [-1.4, 0]), poly([-1.4, 0], [-0.2, 0], [1.1, 4.2], [-0.1, 4.2])],
    queue: Q('slab:oak', 'weight:brass', 'beam4:oak', 'column:oak', 'lbracket:terra', 'cube:slate', 'plank3:oak'),
  },
  {
    name: 'Three Stones',
    brief: 'Three stumps, the middle one taller.',
    foundation: [pillar(-3.2, 1, 2), pillar(0, 1, 3), pillar(3.2, 1, 2)],
    queue: Q('beam6:oak', 'trap:slate', 'post:oak', 'post:oak', 'beam4:oak', 'column:terra', 'weight:brass'),
  },
  {
    name: 'The Gap',
    brief: 'Two cliffs, a gap between. Span it.',
    foundation: [mass(-6.5, -1.3, 3), mass(1.3, 6.5, 3)],
    queue: Q('beam4:slate', 'ibeam:oak', 'column:oak', 'cube:oak', 'plank3:terra', 'tbeam:oak', 'weight:brass'),
  },
  {
    name: 'Tilted Deck',
    brief: 'A deck tipped six degrees.',
    foundation: [pillar(0, 1.2, 2.6), slab(0, 3.2, 5.2, 0.6, 6)],
    queue: Q('wedge:oak', 'beam4:oak', 'column:oak', 'slab:slate', 'post:terra', 'cube:oak', 'tri:oak'),
  },
  {
    name: 'Stilts',
    brief: 'Four thin stilts. Spread the load.',
    foundation: [pillar(-3, 0.5, 3), pillar(-1, 0.5, 3), pillar(1, 0.5, 3), pillar(3, 0.5, 3)],
    queue: Q('beam6:oak', 'beam4:slate', 'arch:oak', 'column:oak', 'cube:terra', 'post:oak', 'weight:brass'),
  },
  {
    name: 'Overhang',
    brief: 'A ledge reaching out over nothing.',
    foundation: [mass(-6.5, -3.4, 4), poly([-3.4, 4], [0.6, 4], [0.6, 3.4], [-3.4, 3.0])],
    queue: Q('cube:slate', 'lbracket:oak', 'column:oak', 'beam4:oak', 'weight:brass', 'post:oak', 'plank3:terra'),
  },
  {
    name: 'Keystone Peak',
    brief: 'A tapered peak with a small flat top.',
    foundation: [poly([-4, 0], [-0.6, 4], [0.6, 4], [4, 0]), mass(-4, 4, 0)],
    queue: Q('slab:oak', 'beam4:slate', 'post:oak', 'post:oak', 'trap:oak', 'column:terra', 'weight:brass'),
  },
  {
    name: 'Saddle',
    brief: 'Two humps with a dip between.',
    foundation: [mass(-5, -2.6, 3.2), mass(-2.6, 2.6, 1.8), mass(2.6, 5, 3.2)],
    queue: Q('beam6:slate', 'cube:oak', 'cube:oak', 'beam6:oak', 'column:oak', 'tri:terra', 'weight:brass'),
  },
  {
    name: 'Pedestal',
    brief: 'A broad, honest plinth. Go tall.',
    foundation: [pillar(0, 3, 2)],
    queue: Q('column:oak', 'column:oak', 'beam4:slate', 'column:terra', 'plank3:oak', 'post:oak', 'cube:oak'),
  },
  {
    name: 'Balance Beam',
    brief: 'A long pivoting beam on a narrow pin.',
    foundation: seesaw(0, 2.6, 9, 3),
    queue: Q('weight:brass', 'weight:brass', 'beam4:oak', 'post:oak', 'post:oak', 'slab:oak', 'tri:terra'),
  },
  {
    name: 'Offset Piers',
    brief: 'One short pier, one tall.',
    foundation: [pillar(-3, 1.2, 2), pillar(2.2, 1.2, 4)],
    queue: Q('wedge:slate', 'beam6:oak', 'column:oak', 'cube:oak', 'beam4:terra', 'post:oak', 'weight:brass'),
  },
  {
    name: 'The Ramp',
    brief: 'A slope with a lip at the top.',
    foundation: [poly([-5, 0.8], [3.5, 2.8], [3.5, 0.8]), mass(-5, 4.5, 0.8), mass(3.5, 4.5, 3.4)],
    queue: Q('cube:slate', 'slab:oak', 'column:oak', 'beam4:oak', 'post:terra', 'weight:brass', 'plank3:oak'),
  },
  {
    name: 'Hammock',
    brief: 'Two slabs meeting in a V.',
    foundation: [slab(-2, 3, 4.4, 0.5, 14), slab(2, 3, 4.4, 0.5, -14), pillar(0, 0.8, 2.2), pillar(-4.1, 0.6, 3.2), pillar(4.1, 0.6, 3.2)],
    queue: Q('trap:slate', 'beam4:oak', 'post:oak', 'post:oak', 'plank3:oak', 'column:terra', 'cube:oak'),
  },
  {
    name: 'Spire',
    brief: 'A pin-thin spire. Start light.',
    foundation: [pillar(0, 0.7, 5)],
    queue: Q('cube:oak', 'plank3:slate', 'post:oak', 'cube:oak', 'beam4:oak', 'weight:brass', 'post:terra'),
  },
  {
    name: 'Stair',
    brief: 'Four steps climbing to the right.',
    foundation: [mass(-5, -2.5, 1), mass(-2.5, 0, 2), mass(0, 2.5, 3), mass(2.5, 5, 4)],
    queue: Q('lbracket:oak', 'slab:slate', 'column:oak', 'wedge:oak', 'beam4:terra', 'post:oak', 'weight:brass'),
  },
  {
    name: 'Floating Isles',
    brief: 'Two islands at different heights.',
    foundation: [slab(-2.8, 2.4, 3, 0.8), slab(2.6, 3.6, 2.6, 0.8), pillar(-2.8, 0.5, 1.6), pillar(2.6, 0.5, 2.8)],
    queue: Q('beam6:oak', 'cube:slate', 'post:oak', 'column:oak', 'plank3:oak', 'tri:terra', 'weight:brass'),
  },
  {
    name: 'The Fork',
    brief: 'One trunk, two arms.',
    foundation: [pillar(0, 0.9, 2.4), poly([-0.45, 2.4], [0.45, 2.4], [-2.2, 4.2], [-3, 4.2]), poly([-0.45, 2.4], [0.45, 2.4], [3, 4.2], [2.2, 4.2])],
    queue: Q('beam6:slate', 'arch:oak', 'post:oak', 'column:oak', 'cube:terra', 'plank3:oak', 'weight:brass'),
  },
  {
    name: 'Deep Bowl',
    brief: 'A steep bowl. Wedge something in.',
    foundation: [...arc(0, 6, 2.6, -75, 75, 9), pillar(0, 1.2, 3.1)],
    queue: Q('slab:oak', 'beam4:slate', 'column:oak', 'beam4:oak', 'post:terra', 'cube:oak', 'tri:oak'),
  },
  {
    name: 'Twin Spires',
    brief: 'Two spires, close together.',
    foundation: [pillar(-1.6, 0.6, 4), pillar(1.6, 0.6, 4)],
    queue: Q('beam4:oak', 'cube:slate', 'column:oak', 'plank3:oak', 'post:terra', 'ibeam:oak', 'weight:brass'),
  },
  {
    name: 'Crooked Table',
    brief: 'A tabletop on uneven legs.',
    foundation: [pillar(-2.2, 0.6, 2.4), pillar(2.2, 0.6, 2.8), slab(0, 3.05, 5.4, 0.5, -4.2)],
    queue: Q('slab:oak', 'column:oak', 'tbeam:slate', 'column:oak', 'cube:terra', 'plank3:oak', 'weight:brass'),
  },
  {
    name: 'Cantilever',
    brief: 'One pier, one long arm. The namesake.',
    foundation: [pillar(-4, 1.4, 3.6), poly([-3.3, 3.6], [2.4, 3.6], [2.4, 3.1], [-3.3, 2.6])],
    queue: Q('weight:brass', 'beam4:oak', 'column:oak', 'slab:slate', 'post:oak', 'tri:terra', 'cube:oak'),
  },
  {
    name: 'Teeter Twins',
    brief: 'Two little seesaws side by side.',
    foundation: [...seesaw(-2.6, 2.6, 4, 2.4), ...seesaw(2.6, 2.6, 4, 2.4)],
    queue: Q('cube:slate', 'cube:slate', 'beam6:oak', 'post:oak', 'column:oak', 'plank3:terra', 'weight:brass'),
  },
  {
    name: 'Broken Arch',
    brief: 'An arch with its keystone missing.',
    foundation: [poly([-4.6, 0], [-3.2, 0], [-1.2, 3.6], [-1.2, 4.3], [-2.2, 4.3]), poly([4.6, 0], [2.2, 4.3], [1.2, 4.3], [1.2, 3.6], [3.2, 0]), mass(-4.6, -3.2, 0), mass(3.2, 4.6, 0)],
    queue: Q('trap:slate', 'beam4:oak', 'column:oak', 'cube:oak', 'beam4:terra', 'post:oak', 'weight:brass'),
  },
  {
    name: 'Monolith',
    brief: 'A wide block. Everything else is up to you.',
    foundation: [pillar(0, 4.2, 3)],
    queue: Q('column:slate', 'column:oak', 'beam6:oak', 'column:oak', 'post:terra', 'tri:oak', 'weight:brass'),
  },
];

interface Seed {
  height: number;
  blocks: PlacedBlock[];
}
const SEEDS = seeds as unknown as (Seed | null)[];

/** Par: three-quarters of the seeded record, rounded down to half a metre. Fallback if unseeded. */
const parFor = (seed: Seed | null): number => (seed ? Math.max(4, Math.floor(seed.height * 0.75 * 2) / 2) : 8);

export const BLUEPRINTS: Blueprint[] = DRAFTS.map((d, i) => {
  const seed = SEEDS[i] ?? null;
  return { ...d, no: i + 1, par: parFor(seed), record: seed };
});

export const DRAFT_COUNT = DRAFTS.length;

export const blueprintLabel = (b: Blueprint): string => `${String(b.no).padStart(2, '0')} // ${b.name}`;

/** Highest foundation point, used for the camera and the starting drop line. */
export const foundationTop = (b: Blueprint): number => {
  let top = 0;
  for (const f of b.foundation) {
    if (f.kind === 'static') for (const v of f.verts) top = Math.max(top, -v.y);
    else top = Math.max(top, f.top + f.h);
  }
  return top;
};
