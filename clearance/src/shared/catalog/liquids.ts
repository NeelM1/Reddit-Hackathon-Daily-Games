/** Rule 1 family: liquids, gels and pastes (and their legal look-alikes). */
import type { Fact, ItemDef, Layer, Gauge } from '../types';
import { PH, L, make, bottle, crect, rect, ell, circ, poly, blob, line, join, oz, slug, cross, type Pt } from './shapes';

export type Fill = 'full' | 'half' | 'empty';
const FILL_FRAC: Record<Fill, number> = { full: 1, half: 0.5, empty: 0 };
const FILL_WORD: Record<Fill, string> = { full: 'Full', half: 'About half full', empty: 'Empty' };

const liquidVerdict = (cap: number, fill: Fill, what: string): { rule: 1 | null; reason: string | null; decoy?: 1 } => {
  if (fill !== 'empty' && cap > 100) return { rule: 1, reason: `${what}: ${cap} ml container holding liquid (limit 100 ml)` };
  return { rule: null, reason: null, decoy: 1 };
};

const capFacts = (cap: number, fill: Fill, contents: string): Fact[] => [
  { k: 'Capacity', v: `${cap} ml (${oz(cap)})` },
  { k: 'Contents', v: fill === 'empty' ? 'Empty' : `${contents} · ${FILL_WORD[fill]}` },
];

/** 100 ml calibration mark for a container whose interior spans [top, bottom] at this capacity. */
const gaugeFor = (cap: number, top: number, bottom: number, halfW: number): Gauge => {
  const ratio = Math.min(100 / cap, 1.22);
  return { x1: -halfW - 5, x2: halfW + 5, y: bottom - (bottom - top) * ratio };
};

interface BottleOpts {
  id: string;
  name: string;
  cap: number;
  fill: Fill;
  contents: string;
  /** Base size of a 100 ml version. */
  baseW: number;
  baseH: number;
  neck: number;
  shoulder: number;
  shell: 'inorganic' | 'metal';
  shellA: number;
  shellP: string;
  capStyle: 'flip' | 'pump' | 'disc' | 'screw' | 'sport' | 'spray' | 'cork';
  capP: string;
  liquidP?: string | null;
  liquidA?: number;
  cat?: 'liquid' | 'toiletry' | 'food';
  extra?: Layer[];
  minK?: number;
}

/** Generic upright bottle with cap, contents and a 100 ml gauge. */
export const bottleItem = (o: BottleOpts): ItemDef => {
  const k = Math.max(o.minK ?? 0, Math.cbrt(o.cap / 100));
  const w = o.baseW * k;
  const capH = o.capStyle === 'pump' ? 26 * Math.sqrt(k) : o.capStyle === 'cork' ? 14 : 12 * Math.sqrt(k);
  const bodyH = o.baseH * k;
  const h = bodyH + capH;
  const top = -h / 2 + capH;
  const neckW = Math.max(10, w * o.neck);
  const neckH = bodyH * 0.12;
  const shoulderH = bodyH * o.shoulder;
  const body = bottle(w, bodyH, neckW, neckH, shoulderH, Math.min(6, w * 0.12));
  // shift body down by capH/2 so the cap sits above it
  const layers: Layer[] = [];
  const dy = capH / 2;
  const moved = translate(body, 0, dy);
  if (o.shell === 'metal') {
    layers.push(L('metal', moved, o.shellA * 0.45, o.shellP));
    layers.push(L('metal', moved, o.shellA, null, 2.6));
  } else {
    layers.push(L('inorganic', moved, o.shellA, o.shellP));
  }
  const wall = o.shell === 'metal' ? 3.5 : 2;
  const innerTop = top + neckH + shoulderH * 0.55;
  const innerBot = h / 2 - wall;
  const frac = FILL_FRAC[o.fill];
  if (frac > 0) {
    const lt = innerBot - (innerBot - innerTop) * frac;
    layers.push(L('organic', rect(-w / 2 + wall, lt, w - wall * 2, innerBot - lt, Math.min(5, w * 0.1)), o.liquidA ?? 0.62, o.liquidP ?? null));
  }
  // caps
  const ct = -h / 2;
  if (o.capStyle === 'pump') {
    layers.push(L('inorganic', join(crect(0, ct + capH * 0.75, neckW * 1.5, capH * 0.5, 2), crect(w * 0.12, ct + capH * 0.18, w * 0.55, capH * 0.3, 2)), 0.7, o.capP));
    layers.push(L('metal', line([[0, ct + capH], [0, innerBot - 4]]), 0.75, null, 1.2));
    layers.push(L('metal', crect(0, ct + capH * 0.6, 3, capH * 0.5), 0.9, null));
  } else if (o.capStyle === 'spray') {
    layers.push(L('inorganic', crect(0, ct + capH / 2, neckW * 1.3, capH, 3), 0.6, o.capP));
    layers.push(L('metal', line([[0, ct + capH], [0, innerBot - 3]]), 0.7, null, 1));
  } else if (o.capStyle === 'cork') {
    layers.push(L('organic', crect(0, ct + capH / 2 + 4, neckW * 0.9, capH + 6, 2), 0.45, PH.tan));
    layers.push(L('metal', crect(0, ct + capH / 2, neckW * 1.1, capH, 1.5), 0.35, o.capP));
  } else if (o.capStyle === 'sport') {
    layers.push(L('inorganic', join(crect(0, ct + capH * 0.7, neckW * 1.4, capH * 0.6, 2), crect(0, ct + capH * 0.2, neckW * 0.6, capH * 0.4, 2)), 0.65, o.capP));
  } else {
    const cw = o.capStyle === 'disc' ? w * 0.82 : o.capStyle === 'flip' ? w * 0.9 : neckW * 1.25;
    layers.push(L('inorganic', crect(0, ct + capH / 2, cw, capH, 3), 0.62, o.capP));
  }
  if (o.extra) layers.push(...o.extra.map((x) => ({ ...x, d: translate(x.d, 0, dy) })));
  const v = liquidVerdict(o.cap, o.fill, o.name);
  return make({
    id: o.id,
    name: o.name,
    cat: o.cat ?? 'liquid',
    w: w + 2,
    h,
    layers,
    facts: capFacts(o.cap, o.fill, o.contents),
    gauge: gaugeFor(o.cap, innerTop, innerBot, w / 2),
    rule: v.rule,
    reason: v.reason,
    ...(v.decoy ? { decoy: v.decoy } : {}),
  });
};

/** Translate path data: only absolute commands are emitted by our builders except arcs/relative segments. */
export const translate = (d: string, dx: number, dy: number): string => {
  if (dx === 0 && dy === 0) return d;
  // Only the leading absolute M/L/C/V/H coordinates need shifting; relative segments follow.
  return d.replace(/([MLCVH])([^MLCVHZmlhvacsqtz]*)/g, (_m, cmd: string, args: string) => {
    const nums = args.trim().split(/[\s,]+/).filter(Boolean).map(Number);
    if (!nums.length) return cmd + args;
    const out = nums.map((n, i) => {
      if (cmd === 'V') return n + dy;
      if (cmd === 'H') return n + dx;
      return i % 2 === 0 ? n + dx : n + dy;
    });
    return cmd + out.map((n) => Math.round(n * 10) / 10).join(' ');
  });
};

/* ───────────── toiletry bottles ───────────── */

const PRODUCTS: readonly { name: string; style: BottleOpts['capStyle']; neck: number; shoulder: number; bw: number; bh: number; shell: string; liquid: string; cap: string }[] = [
  { name: 'Shampoo', style: 'flip', neck: 0.55, shoulder: 0.14, bw: 40, bh: 108, shell: PH.teal, liquid: PH.mint, cap: PH.white },
  { name: 'Conditioner', style: 'disc', neck: 0.6, shoulder: 0.1, bw: 42, bh: 104, shell: PH.pink, liquid: PH.cream, cap: PH.white },
  { name: 'Body Wash', style: 'flip', neck: 0.5, shoulder: 0.18, bw: 44, bh: 100, shell: PH.blue, liquid: PH.cyan, cap: PH.navy },
  { name: 'Body Lotion', style: 'pump', neck: 0.35, shoulder: 0.2, bw: 44, bh: 96, shell: PH.cream, liquid: PH.white, cap: PH.white },
  { name: 'Face Wash', style: 'disc', neck: 0.55, shoulder: 0.12, bw: 36, bh: 112, shell: PH.white, liquid: PH.mint, cap: PH.green },
  { name: 'Hair Oil', style: 'screw', neck: 0.32, shoulder: 0.26, bw: 38, bh: 104, shell: PH.amber, liquid: PH.yellow, cap: PH.black },
  { name: 'Micellar Water', style: 'flip', neck: 0.45, shoulder: 0.16, bw: 42, bh: 104, shell: PH.glass, liquid: PH.white, cap: PH.pink },
  { name: 'Toner', style: 'screw', neck: 0.3, shoulder: 0.22, bw: 40, bh: 110, shell: PH.purple, liquid: PH.pink, cap: PH.white },
];
const TOILETRY_SIZES = [30, 50, 75, 90, 100, 120, 150, 200, 250, 350] as const;

const toiletryBottles = (): ItemDef[] =>
  cross(PRODUCTS, TOILETRY_SIZES).map(([p, cap]) => {
    const travel = cap <= 100 ? 'Travel ' : '';
    return bottleItem({
      id: `liq-${slug(p.name)}-${cap}`,
      name: `${travel}${p.name} ${cap} ml`,
      cap,
      fill: 'full',
      contents: p.name.toLowerCase().includes('oil') || p.name.toLowerCase().includes('water') || p.name === 'Toner' ? 'Liquid' : 'Gel',
      baseW: p.bw,
      baseH: p.bh,
      neck: p.neck,
      shoulder: p.shoulder,
      shell: 'inorganic',
      shellA: 0.38,
      shellP: p.shell,
      capStyle: p.style,
      capP: p.cap,
      liquidP: null,
      cat: 'toiletry',
    });
  });

/* ───────────── squeeze tubes ───────────── */

const TUBES = [
  { name: 'Toothpaste', metal: false, c: PH.white, cap: PH.red },
  { name: 'Sunscreen', metal: false, c: PH.yellow, cap: PH.orange },
  { name: 'Hand Cream', metal: true, c: PH.lgrey, cap: PH.white },
  { name: 'Hair Gel', metal: false, c: PH.blue, cap: PH.black },
  { name: 'Ointment', metal: true, c: PH.chrome, cap: PH.white },
] as const;
const TUBE_SIZES = [20, 50, 75, 100, 125, 150, 200] as const;

const tube = (name: string, cap: number, metal: boolean, c: string, capC: string): ItemDef => {
  const k = Math.sqrt(cap / 100);
  const w = 46 * Math.cbrt(cap / 100);
  const h = 165 * k;
  const crimpH = 8;
  const capH = 18 * Math.cbrt(cap / 100);
  const top = -h / 2;
  const bot = h / 2;
  const outline = poly([
    [-w / 2, top + crimpH],
    [w / 2, top + crimpH],
    [w * 0.34, bot - capH - 6],
    [w * 0.16, bot - capH],
    [-w * 0.16, bot - capH],
    [-w * 0.34, bot - capH - 6],
  ]);
  const inner = poly([
    [-w / 2 + 3, top + crimpH + 4],
    [w / 2 - 3, top + crimpH + 4],
    [w * 0.3, bot - capH - 8],
    [w * 0.13, bot - capH - 2],
    [-w * 0.13, bot - capH - 2],
    [-w * 0.3, bot - capH - 8],
  ]);
  const layers: Layer[] = [
    L(metal ? 'metal' : 'inorganic', outline, metal ? 0.42 : 0.36, c),
    L(metal ? 'metal' : 'inorganic', rect(-w / 2, top, w, crimpH, 1), metal ? 0.8 : 0.6, c),
    L('organic', inner, 0.6, null),
    L('inorganic', crect(0, bot - capH / 2, w * 0.36, capH, 3), 0.62, capC),
  ];
  const fill: Fill = 'full';
  const v = liquidVerdict(cap, fill, name);
  return make({
    id: `tube-${slug(name)}-${cap}`,
    name: `${cap <= 100 ? 'Travel ' : ''}${name} Tube ${cap} ml`,
    cat: 'toiletry',
    w,
    h,
    layers,
    facts: [...capFacts(cap, fill, 'Paste / gel'), { k: 'Tube', v: metal ? 'Aluminium' : 'Plastic' }],
    gauge: gaugeFor(cap, top + crimpH + 4, bot - capH - 2, w / 2),
    rule: v.rule,
    reason: v.reason,
    ...(v.decoy ? { decoy: v.decoy } : {}),
  });
};

/* ───────────── drink bottles ───────────── */

const waterBottles = (): ItemDef[] => {
  const out: ItemDef[] = [];
  const sizes = [250, 330, 500, 750, 1000, 1500];
  const styles = [
    { key: 'ridged', name: 'Water Bottle', cap: 'screw' as const, capP: PH.blue, ridges: true },
    { key: 'sport', name: 'Sports Bottle', cap: 'sport' as const, capP: PH.orange, ridges: false },
  ];
  for (const s of styles)
    for (const cap of sizes)
      for (const fill of ['full', 'half', 'empty'] as const) {
        const k = Math.cbrt(cap / 100);
        const bodyH = 100 * k;
        const extra: Layer[] = s.ridges
          ? [L('inorganic', join(...Array.from({ length: 4 }, (_, i) => crect(0, -bodyH * 0.05 + i * bodyH * 0.12, 36 * k, 2.2))), 0.3, null)]
          : [];
        out.push(
          bottleItem({
            id: `drink-${s.key}-${cap}-${fill}`,
            name: `${s.name} ${cap} ml (${fill === 'empty' ? 'empty' : fill === 'half' ? 'half full' : 'full'})`,
            cap,
            fill,
            contents: 'Water',
            baseW: 36,
            baseH: 100,
            neck: 0.42,
            shoulder: 0.18,
            shell: 'inorganic',
            shellA: 0.22,
            shellP: PH.glass,
            capStyle: s.cap,
            capP: s.capP,
            liquidP: null,
            liquidA: 0.5,
            extra,
          }),
        );
      }
  return out;
};

/** Insulated steel bottle: blue double wall, orange core only when it holds liquid. */
const thermos = (cap: number, fill: Fill, finish: { name: string; c: string }): ItemDef => {
  const k = Math.cbrt(cap / 100);
  const w = 34 * k + 8;
  const capH = 22 * Math.sqrt(k);
  const bodyH = 92 * k + 20;
  const h = bodyH + capH;
  const top = -h / 2 + capH;
  const bot = h / 2;
  const outer = rect(-w / 2, top, w, bodyH, 7);
  const inner = rect(-w / 2 + 5, top + 6, w - 10, bodyH - 11, 5);
  const layers: Layer[] = [
    L('metal', outer, 0.36, finish.c),
    L('metal', outer, 0.95, null, 3),
    L('metal', inner, 0.7, null, 1.6),
    L('metal', crect(0, -h / 2 + capH / 2, w * 0.82, capH, 4), 0.8, PH.black),
    L('inorganic', crect(0, -h / 2 + capH - 3, w * 0.7, 5, 1), 0.5, null),
  ];
  const frac = FILL_FRAC[fill];
  if (frac > 0) {
    const lt = bot - 6 - (bodyH - 14) * frac;
    layers.push(L('organic', rect(-w / 2 + 6.5, lt, w - 13, bot - 6 - lt, 4), 0.78, null));
  }
  const v = liquidVerdict(cap, fill, 'Insulated bottle');
  return make({
    id: `thermos-${slug(finish.name)}-${cap}-${fill}`,
    name: `${finish.name} Insulated Bottle ${cap} ml (${fill === 'empty' ? 'empty' : fill === 'half' ? 'half full' : 'full'})`,
    cat: 'liquid',
    w,
    h,
    layers,
    facts: [...capFacts(cap, fill, 'Coffee / water'), { k: 'Body', v: 'Double-wall stainless steel (opaque)' }],
    gauge: gaugeFor(cap, top + 6, bot - 6, w / 2),
    rule: v.rule,
    reason: v.reason,
    decoy: 1,
  });
};

const THERMOS_FINISH = [
  { name: 'Brushed Steel', c: PH.steel },
  { name: 'Matte Black', c: PH.black },
  { name: 'Sage', c: PH.olive },
  { name: 'Copper', c: PH.copper },
];

/* ───────────── jars ───────────── */

const JARS = [
  { name: 'Strawberry Jam', liquid: PH.red, lumpy: true },
  { name: 'Honey', liquid: PH.amber, lumpy: false },
  { name: 'Peanut Butter', liquid: PH.tan, lumpy: false },
  { name: 'Salsa', liquid: PH.red, lumpy: true },
  { name: 'Pickles', liquid: PH.olive, lumpy: true },
  { name: 'Hazelnut Spread', liquid: PH.brown, lumpy: false },
  { name: 'Pesto', liquid: PH.green, lumpy: true },
] as const;

const jar = (name: string, cap: number, lumpy: boolean, liquidP: string): ItemDef => {
  const k = Math.cbrt(cap / 100);
  const w = 52 * k;
  const lidH = 12 * k;
  const bodyH = 56 * k;
  const h = bodyH + lidH;
  const top = -h / 2 + lidH;
  const bot = h / 2;
  const layers: Layer[] = [
    L('inorganic', rect(-w / 2, top, w, bodyH, 8 * k), 0.42, PH.glass),
    L('inorganic', rect(-w / 2, top, w, bodyH, 8 * k), 0.7, null, 2.4),
    L('organic', rect(-w / 2 + 4, top + 8, w - 8, bodyH - 12, 6 * k), 0.6, liquidP),
    L('metal', rect(-w / 2 - 1, -h / 2, w + 2, lidH, 2), 0.72, PH.chrome),
  ];
  if (lumpy) {
    const lumps: string[] = [];
    for (let i = 0; i < 6; i++) lumps.push(circ(-w / 4 + (i % 3) * (w / 4), top + 16 + Math.floor(i / 3) * (bodyH / 3), 5 * k));
    layers.push(L('organic', join(...lumps), 0.4, null));
  }
  const v = liquidVerdict(cap, 'full', name);
  return make({
    id: `jar-${slug(name)}-${cap}`,
    name: `${name} Jar ${cap} g`,
    cat: 'food',
    w: w + 2,
    h,
    layers,
    facts: [
      { k: 'Capacity', v: `${cap} ml (${oz(cap)})` },
      { k: 'Contents', v: `${name} · spreadable gel/paste` },
    ],
    gauge: gaugeFor(cap, top + 8, bot - 4, w / 2),
    rule: v.rule,
    reason: v.reason,
    ...(v.decoy ? { decoy: v.decoy } : {}),
  });
};

/* ───────────── perfume ───────────── */

const PERFUME_SHAPES = ['Square', 'Round', 'Faceted'] as const;
const perfume = (cap: number, shape: (typeof PERFUME_SHAPES)[number]): ItemDef => {
  const k = Math.cbrt(cap / 50);
  const w = (shape === 'Round' ? 52 : 46) * k;
  const bodyH = (shape === 'Round' ? 52 : 60) * k;
  const capH = 20 * Math.sqrt(k);
  const h = bodyH + capH + 6;
  const top = -h / 2 + capH + 6;
  const bot = h / 2;
  const glass =
    shape === 'Square'
      ? rect(-w / 2, top, w, bodyH, 3)
      : shape === 'Round'
        ? ell(0, top + bodyH / 2, w / 2, bodyH / 2)
        : poly([
            [-w * 0.3, top],
            [w * 0.3, top],
            [w / 2, top + bodyH * 0.3],
            [w / 2, bot - bodyH * 0.2],
            [w * 0.3, bot],
            [-w * 0.3, bot],
            [-w / 2, bot - bodyH * 0.2],
            [-w / 2, top + bodyH * 0.3],
          ]);
  const liquid =
    shape === 'Round'
      ? ell(0, top + bodyH / 2 + 3, w / 2 - 6, bodyH / 2 - 8)
      : rect(-w / 2 + 6, top + 8, w - 12, bodyH - 14, 2);
  const layers: Layer[] = [
    L('inorganic', glass, 0.62, PH.glass),
    L('organic', liquid, 0.55, PH.pink),
    L('metal', crect(0, -h / 2 + capH + 3, 12, 8, 1), 0.9, PH.brass),
    L('metal', line([[0, top], [0, bot - 6]]), 0.8, null, 1),
    L('inorganic', crect(0, -h / 2 + capH / 2, w * 0.6, capH, 4), 0.5, PH.black),
  ];
  const v = liquidVerdict(cap, 'full', 'Perfume');
  return make({
    id: `perfume-${slug(shape)}-${cap}`,
    name: `${shape} Perfume Bottle ${cap} ml`,
    cat: 'toiletry',
    w,
    h,
    layers,
    facts: capFacts(cap, 'full', 'Eau de parfum'),
    gauge: gaugeFor(cap, top + 8, bot - 6, w / 2),
    rule: v.rule,
    reason: v.reason,
    ...(v.decoy ? { decoy: v.decoy } : {}),
  });
};

/* ───────────── wine & spirits ───────────── */

const SPIRITS = [
  { name: 'Mini Spirit', cap: 50, bw: 30, bh: 92, neck: 0.4, shoulder: 0.2, glass: PH.glass, cork: false },
  { name: 'Mini Wine', cap: 187, bw: 52, bh: 170, neck: 0.36, shoulder: 0.2, glass: PH.green, cork: false },
  { name: 'Half Wine Bottle', cap: 375, bw: 60, bh: 230, neck: 0.32, shoulder: 0.22, glass: PH.green, cork: true },
  { name: 'Wine Bottle', cap: 750, bw: 74, bh: 290, neck: 0.3, shoulder: 0.2, glass: PH.green, cork: true },
  { name: 'Whiskey Bottle', cap: 700, bw: 82, bh: 255, neck: 0.32, shoulder: 0.12, glass: PH.amber, cork: true },
  { name: 'Vodka Bottle', cap: 1000, bw: 84, bh: 300, neck: 0.32, shoulder: 0.18, glass: PH.glass, cork: false },
  { name: 'Gin Bottle', cap: 500, bw: 76, bh: 220, neck: 0.36, shoulder: 0.12, glass: PH.cyan, cork: true },
  { name: 'Sake Bottle', cap: 300, bw: 66, bh: 200, neck: 0.3, shoulder: 0.3, glass: PH.white, cork: false },
  { name: 'Liqueur Bottle', cap: 200, bw: 58, bh: 175, neck: 0.32, shoulder: 0.22, glass: PH.amber, cork: false },
] as const;

const spirit = (s: (typeof SPIRITS)[number], fill: Fill): ItemDef => {
  const capH = s.cork ? 14 : 12;
  const h = s.bh + capH;
  const top = -h / 2 + capH;
  const body = translate(bottle(s.bw, s.bh, s.bw * s.neck, s.bh * 0.28, s.bh * s.shoulder, 6), 0, capH / 2);
  const layers: Layer[] = [L('inorganic', body, 0.4, s.glass), L('inorganic', body, 0.85, null, 3)];
  const innerTop = top + s.bh * (0.28 + s.shoulder * 0.6);
  const innerBot = h / 2 - 5;
  if (fill !== 'empty') {
    const lt = innerBot - (innerBot - innerTop) * FILL_FRAC[fill];
    layers.push(L('organic', rect(-s.bw / 2 + 4, lt, s.bw - 8, innerBot - lt, 5), 0.6, null));
  }
  layers.push(
    s.cork
      ? L('organic', crect(0, -h / 2 + capH, s.bw * s.neck * 0.8, capH * 1.6, 2), 0.5, PH.tan)
      : L('metal', crect(0, -h / 2 + capH / 2, s.bw * s.neck * 1.1, capH, 2), 0.7, PH.chrome),
  );
  if (s.cork) layers.push(L('metal', crect(0, -h / 2 + capH * 0.8, s.bw * s.neck * 1.1, capH * 1.6, 2), 0.25, PH.red));
  const v = liquidVerdict(s.cap, fill, s.name);
  return make({
    id: `spirit-${slug(s.name)}-${fill}`,
    name: `${s.name} ${s.cap} ml (${fill === 'empty' ? 'empty' : fill === 'half' ? 'half full' : 'sealed'})`,
    cat: 'liquid',
    w: s.bw + 2,
    h,
    layers,
    facts: capFacts(s.cap, fill, 'Alcohol'),
    gauge: gaugeFor(s.cap, innerTop, innerBot, s.bw / 2),
    rule: v.rule,
    reason: v.reason,
    ...(v.decoy ? { decoy: v.decoy } : {}),
  });
};

/* ───────────── cans (lying on their side) ───────────── */

const can = (cap: number, full: boolean, brand: { name: string; c: string }): ItemDef => {
  const k = Math.cbrt(cap / 330);
  const len = 115 * k * (cap > 400 ? 1.25 : 1);
  const dia = 66 * k;
  const layers: Layer[] = [];
  if (full) {
    layers.push(L('metal', rect(-len / 2, -dia / 2, len, dia, 6), 0.32, brand.c));
    layers.push(L('metal', join(crect(-len / 2 + 3, 0, 6, dia - 4, 2), crect(len / 2 - 3, 0, 6, dia - 4, 2)), 0.85, PH.chrome));
    layers.push(L('organic', rect(-len / 2 + 7, -dia / 2 + 4, len - 14, dia - 8, 4), 0.62, null));
  } else {
    const pts: Pt[] = [];
    for (let i = 0; i <= 8; i++) pts.push([-len * 0.38 + (i / 8) * len * 0.76, -dia / 2 + (i % 2 ? 8 : 0)]);
    for (let i = 8; i >= 0; i--) pts.push([-len * 0.38 + (i / 8) * len * 0.76, dia / 2 - (i % 2 ? 0 : 9)]);
    layers.push(L('metal', poly(pts), 0.4, brand.c));
    layers.push(L('metal', poly(pts), 0.85, null, 1.6));
  }
  const capV = full ? liquidVerdict(cap, 'full', 'Drink can') : { rule: null, reason: null, decoy: 1 as const };
  return make({
    id: `can-${slug(brand.name)}-${cap}-${full ? 'full' : 'crushed'}`,
    name: `${brand.name} Can ${cap} ml (${full ? 'unopened' : 'crushed, empty'})`,
    cat: 'liquid',
    w: len,
    h: dia,
    layers,
    facts: capFacts(cap, full ? 'full' : 'empty', 'Soda'),
    rule: capV.rule,
    reason: capV.reason,
    ...(capV.decoy ? { decoy: capV.decoy } : {}),
  });
};

/* ───────────── odds and ends ───────────── */

const snowGlobe = (dia: number, theme: { name: string; fig: string }): ItemDef => {
  const r = dia / 2;
  const cap = Math.round(((4 / 3) * Math.PI * (r / 10) ** 3) * 0.85);
  const h = dia + 26;
  const cy = -13;
  const layers: Layer[] = [
    L('inorganic', circ(0, cy, r), 0.35, PH.glass),
    L('organic', circ(0, cy, r - 3), 0.5, null),
    L('inorganic', theme.fig === 'tree' ? poly([[0, cy - r * 0.6], [r * 0.4, cy + r * 0.5], [-r * 0.4, cy + r * 0.5]]) : join(crect(0, cy + r * 0.2, r * 0.8, r * 0.6, 2), poly([[-r * 0.5, cy - r * 0.1], [0, cy - r * 0.5], [r * 0.5, cy - r * 0.1]])), 0.55, PH.green),
    L('inorganic', rect(-r * 0.9, h / 2 - 26, r * 1.8, 26, 4), 0.7, PH.wood),
  ];
  const v = liquidVerdict(cap, 'full', 'Snow globe');
  return make({
    id: `snowglobe-${slug(theme.name)}-${dia}`,
    name: `${theme.name} Snow Globe ${dia} mm`,
    cat: 'misc',
    w: dia,
    h,
    layers,
    facts: capFacts(cap, 'full', 'Water & glitter'),
    gauge: gaugeFor(cap, cy - r + 3, cy + r - 3, r),
    rule: v.rule,
    reason: v.reason,
    ...(v.decoy ? { decoy: v.decoy } : {}),
  });
};

const simpleBottles = (): ItemDef[] => {
  const out: ItemDef[] = [];
  const push = (o: Omit<BottleOpts, 'id' | 'name' | 'fill'> & { label: string; fill?: Fill; key: string }) =>
    out.push(bottleItem({ ...o, id: `${o.key}-${o.cap}${o.fill && o.fill !== 'full' ? '-' + o.fill : ''}`, name: o.label, fill: o.fill ?? 'full' }));

  for (const [style, c] of [['pump', PH.white], ['flip', PH.blue]] as const)
    for (const cap of [30, 50, 60, 90, 100, 236, 500])
      push({ key: `sanitizer-${style}`, label: `Hand Sanitizer ${cap} ml (${style} cap)`, cap, contents: 'Alcohol gel', baseW: 38, baseH: 98, neck: 0.4, shoulder: 0.16, shell: 'inorganic', shellA: 0.3, shellP: PH.glass, capStyle: style, capP: c, cat: 'toiletry' });
  for (const [col, c] of [['Mint', PH.mint], ['Blue', PH.cyan]] as const)
    for (const cap of [50, 90, 250, 500, 1000])
      push({ key: `mouthwash-${slug(col)}`, label: `${col} Mouthwash ${cap} ml`, cap, contents: 'Liquid', baseW: 40, baseH: 100, neck: 0.5, shoulder: 0.1, shell: 'inorganic', shellA: 0.35, shellP: c, capStyle: 'screw', capP: PH.white, cat: 'toiletry' });
  for (const cap of [60, 100, 120, 360])
    push({ key: 'contact-solution', label: `Contact Lens Solution ${cap} ml`, cap, contents: 'Saline', baseW: 38, baseH: 104, neck: 0.36, shoulder: 0.24, shell: 'inorganic', shellA: 0.3, shellP: PH.white, capStyle: 'screw', capP: PH.blue, cat: 'toiletry' });
  for (const [nm, c] of [['Red Hot Sauce', PH.red], ['Green Hot Sauce', PH.green]] as const)
    for (const cap of [60, 150, 250])
      push({ key: `hotsauce-${slug(nm)}`, label: `${nm} ${cap} ml`, cap, contents: 'Sauce', baseW: 32, baseH: 118, neck: 0.36, shoulder: 0.3, shell: 'inorganic', shellA: 0.5, shellP: PH.glass, liquidP: c, capStyle: 'screw', capP: c, cat: 'food' });
  for (const cap of [350, 470, 600])
    for (const fill of ['full', 'empty'] as const)
      push({ key: 'tumbler', label: `Travel Tumbler ${cap} ml (${fill === 'full' ? 'with coffee' : 'empty'})`, cap, fill, contents: 'Coffee', baseW: 44, baseH: 88, neck: 0.95, shoulder: 0.02, shell: 'inorganic', shellA: 0.32, shellP: PH.slate, capStyle: 'disc', capP: PH.black });
  for (const [nm, c] of [['Rose Face Mist', PH.pink], ['Aloe Face Mist', PH.mint]] as const)
    for (const cap of [50, 100, 150])
      push({ key: `mist-${slug(nm)}`, label: `${nm} ${cap} ml`, cap, contents: 'Water mist (pump, not pressurized)', baseW: 34, baseH: 104, neck: 0.4, shoulder: 0.14, shell: 'inorganic', shellA: 0.35, shellP: c, capStyle: 'spray', capP: PH.white, cat: 'toiletry' });
  for (const [nm, c] of [['Red', PH.red], ['Nude', PH.tan], ['Navy', PH.navy], ['Coral', PH.orange]] as const)
    for (const cap of [10, 15])
      push({ key: `nailpolish-${slug(nm)}`, label: `${nm} Nail Polish ${cap} ml`, cap, contents: 'Lacquer', baseW: 30, baseH: 70, neck: 0.4, shoulder: 0.06, shell: 'inorganic', shellA: 0.55, shellP: PH.glass, liquidP: c, capStyle: 'screw', capP: PH.black, cat: 'toiletry', minK: 0.9, extra: [L('metal', circ(0, 18, 3), 0.9, null)] });
  for (const cap of [30, 50])
    for (const [nm, c] of [['Ivory', PH.cream], ['Honey', PH.tan]] as const)
      push({ key: `foundation-${slug(nm)}`, label: `${nm} Liquid Foundation ${cap} ml`, cap, contents: 'Liquid makeup', baseW: 42, baseH: 86, neck: 0.4, shoulder: 0.05, shell: 'inorganic', shellA: 0.6, shellP: PH.glass, liquidP: c, capStyle: 'pump', capP: PH.black, cat: 'toiletry' });
  for (const cap of [400, 700])
    for (const fill of ['full', 'empty'] as const)
      push({ key: 'shaker', label: `Protein Shaker ${cap} ml (${fill === 'full' ? 'mixed shake' : 'empty'})`, cap, fill, contents: 'Protein shake', baseW: 48, baseH: 84, neck: 0.8, shoulder: 0.05, shell: 'inorganic', shellA: 0.3, shellP: PH.black, capStyle: 'sport', capP: PH.black, extra: [L('metal', circ(0, 20, 12), 0.6, null, 1.4)] });
  return out;
};

const pouches = (): ItemDef[] => {
  const out: ItemDef[] = [];
  const mk = (key: string, name: string, cap: number, contents: string, w: number, h: number, p: string, cat: 'food' | 'misc' | 'toiletry') => {
    const layers: Layer[] = [
      L('inorganic', rect(-w / 2, -h / 2, w, h, 8), 0.22, p),
      L('organic', blob([[-w / 2 + 6, -h / 2 + 10], [w / 2 - 6, -h / 2 + 8], [w / 2 - 5, h / 2 - 8], [-w / 2 + 5, h / 2 - 7]]), 0.62, null),
    ];
    if (key.startsWith('pouch')) layers.push(L('inorganic', crect(0, -h / 2 - 6, 16, 14, 2), 0.6, PH.orange));
    const v = liquidVerdict(cap, 'full', name);
    out.push(
      make({
        id: `${key}-${cap}`,
        name: `${name} ${cap} ml`,
        cat,
        w,
        h: h + (key.startsWith('pouch') ? 12 : 0),
        layers,
        facts: capFacts(cap, 'full', contents),
        rule: v.rule,
        reason: v.reason,
        ...(v.decoy ? { decoy: v.decoy } : {}),
      }),
    );
  };
  for (const cap of [90, 120]) mk('pouch-fruit', 'Fruit Purée Pouch', cap, 'Purée', 80 * Math.sqrt(cap / 100), 110 * Math.sqrt(cap / 100), PH.green, 'food');
  for (const cap of [100, 150, 170, 500]) mk('yogurt', 'Yogurt Cup', cap, 'Yogurt', 70 * Math.cbrt(cap / 100), 60 * Math.cbrt(cap / 100), PH.white, 'food');
  mk('gel-eyemask', 'Cooling Gel Eye Mask', 80, 'Gel', 190, 70, PH.cyan, 'toiletry');
  mk('gel-icepack', 'Gel Ice Pack', 250, 'Gel (thawed)', 160, 120, PH.blue, 'misc');
  mk('gel-icepack', 'Gel Ice Pack', 450, 'Gel (thawed)', 200, 150, PH.blue, 'misc');
  mk('gel-heatpad', 'Reusable Heat Gel Pad', 150, 'Gel', 140, 100, PH.red, 'misc');
  return out;
};

export const liquidItems = (): ItemDef[] => [
  ...toiletryBottles(),
  ...cross(TUBES, TUBE_SIZES).map(([t, cap]) => tube(t.name, cap, t.metal, t.c, t.cap)),
  ...waterBottles(),
  ...cross(THERMOS_FINISH, [350, 500, 750, 1000]).flatMap(([fin, cap]) => (['full', 'empty'] as const).map((fill) => thermos(cap, fill, fin))),
  ...cross(JARS, [90, 200, 350]).map(([j, cap]) => jar(j.name, cap, j.lumpy, j.liquid)),
  ...cross([15, 30, 50, 75, 100, 125, 150, 200], PERFUME_SHAPES).map(([cap, sh]) => perfume(cap, sh)),
  ...SPIRITS.flatMap((s) => (['full', 'empty'] as const).map((fill) => spirit(s, fill))),
  ...cross([150, 250, 330, 355, 473, 500], [{ name: 'Cola', c: PH.red }, { name: 'Lemon Soda', c: PH.yellow }]).flatMap(([cap, b]) => [can(cap, true, b), can(cap, false, b)]),
  ...cross([65, 100, 120, 150], [{ name: 'Winter Village', fig: 'house' }, { name: 'Pine Forest', fig: 'tree' }]).map(([d, t]) => snowGlobe(d, t)),
  ...simpleBottles(),
  ...pouches(),
];
