/** Rule 2 (blades & sharp metal) and Rule 3 (flammables & pressurized aerosols) families, plus decoys. */
import type { ItemDef, Layer } from '../types';
import { PH, L, make, crect, rect, ell, circ, poly, line, join, curve, zigzag, oz, cm, slug, cross, COLORWAYS, type Pt } from './shapes';

/* ═════════════ BLADES ═════════════ */

const HANDLES = [
  { name: 'Wood', m: 'organic' as const, a: 0.5, p: PH.wood },
  { name: 'Plastic', m: 'inorganic' as const, a: 0.45, p: PH.red },
  { name: 'Steel', m: 'metal' as const, a: 0.55, p: PH.dsteel },
];

/** A blade polygon pointing right from x0 with length len and depth dep (spine on top). */
const bladeShape = (x0: number, y0: number, len: number, dep: number, style: 'drop' | 'clip' | 'chef' | 'serrated' | 'straight' | 'cleaver' = 'drop'): string => {
  if (style === 'cleaver') return poly([[x0, y0 - dep / 2], [x0 + len, y0 - dep / 2], [x0 + len, y0 + dep / 2], [x0, y0 + dep / 2]]);
  if (style === 'straight') return poly([[x0, y0 - dep / 2], [x0 + len, y0 - dep / 2], [x0 + len, y0 + dep * 0.1], [x0, y0 + dep / 2]]);
  if (style === 'serrated') {
    const pts: Pt[] = [[x0, y0 - dep / 2], [x0 + len, y0 - dep / 2 + 2]];
    const n = Math.max(4, Math.round(len / 6));
    for (let i = 0; i <= n; i++) pts.push([x0 + len - (i / n) * len, y0 + dep / 2 - (i % 2 ? 2 : 0)]);
    return poly(pts);
  }
  const tipY = style === 'clip' ? y0 - dep * 0.2 : style === 'chef' ? y0 - dep * 0.45 : y0 - dep * 0.1;
  return poly([
    [x0, y0 - dep / 2],
    [x0 + len * (style === 'clip' ? 0.7 : 0.82), y0 - dep / 2],
    [x0 + len, tipY],
    [x0 + len * 0.86, y0 + dep * 0.25],
    [x0 + len * 0.6, y0 + dep / 2],
    [x0, y0 + dep / 2],
  ]);
};

const bladeVerdict = (bladeMm: number, what: string) =>
  bladeMm > 60
    ? { rule: 2 as const, reason: `${what}: ${cm(bladeMm)} metal blade (limit 6 cm)` }
    : { rule: null, reason: null, decoy: 2 as const };

const pocketKnife = (blade: number, handle: (typeof HANDLES)[number], open: boolean): ItemDef => {
  const hl = blade + 18;
  const hd = Math.max(14, blade * 0.22);
  const total = open ? hl + blade - 4 : hl;
  const x0 = -total / 2;
  const layers: Layer[] = [L(handle.m, rect(x0, -hd / 2, hl, hd, hd / 2), handle.a, handle.p)];
  if (handle.m !== 'metal') layers.push(L('metal', join(crect(x0 + hl / 2, -hd / 2 + 2, hl - 6, 1.6), crect(x0 + hl / 2, hd / 2 - 2, hl - 6, 1.6)), 0.75, null));
  if (open) layers.push(L('metal', bladeShape(x0 + hl - 6, -1, blade + 2, hd * 0.85, blade > 75 ? 'clip' : 'drop'), 0.88, PH.chrome));
  else layers.push(L('metal', bladeShape(x0 + 8, 0, blade, hd * 0.6, 'drop'), 0.75, null));
  layers.push(L('metal', join(circ(x0 + hl - 7, 0, 3), circ(x0 + 6, 0, 2.2)), 0.95, PH.chrome));
  const v = bladeVerdict(blade, 'Pocket knife');
  return make({
    id: `knife-pocket-${slug(handle.name)}-${blade}-${open ? 'open' : 'closed'}`,
    name: `${handle.name}-Handle Pocket Knife, ${blade} mm blade (${open ? 'open' : 'folded'})`,
    cat: 'blade',
    w: total,
    h: open ? hd * 1.1 : hd,
    layers,
    facts: [
      { k: 'Blade', v: `${cm(blade)} steel` },
      { k: 'Length', v: `${cm(total)} ${open ? 'open' : 'folded'}` },
    ],
    rule: v.rule,
    reason: v.reason,
    ...('decoy' in v ? { decoy: v.decoy } : {}),
  });
};

const boxCutter = (blade: number, col: { name: string; c: string }): ItemDef => {
  const body = blade + 50;
  const d = blade < 50 ? 14 : 20;
  const total = body + 14;
  const x0 = -total / 2;
  const layers: Layer[] = [
    L('inorganic', rect(x0, -d / 2, body, d, 5), 0.48, col.c),
    L('metal', poly([[x0 + 10, -d / 2 + 4], [x0 + body + 14, -d / 2 + 4], [x0 + body + 2, d / 2 - 5], [x0 + 10, d / 2 - 5]]), 0.85, PH.chrome),
    L('metal', join(...Array.from({ length: Math.round(blade / 9) }, (_, i) => line([[x0 + body + 6 - i * 9, -d / 2 + 4], [x0 + body - 2 - i * 9, d / 2 - 5]]))), 0.6, null, 0.6),
    L('inorganic', crect(x0 + body * 0.45, -d / 2 - 1, 14, 6, 2), 0.6, PH.black),
  ];
  const v = bladeVerdict(blade, 'Box cutter');
  return make({
    id: `boxcutter-${slug(col.name)}-${blade}`,
    name: `${col.name} Box Cutter, ${blade} mm snap-off blade`,
    cat: 'blade',
    w: total,
    h: d + 2,
    layers,
    facts: [
      { k: 'Blade', v: `${cm(blade)} snap-off steel` },
      { k: 'Length', v: cm(total) },
    ],
    rule: v.rule,
    reason: v.reason,
    ...('decoy' in v ? { decoy: v.decoy } : {}),
  });
};

const scissors = (blade: number, col: { name: string; c: string }): ItemDef => {
  const loop = Math.max(18, blade * 0.3);
  const total = blade + loop * 1.6;
  const x0 = -total / 2;
  const piv = x0 + loop * 1.5;
  const bd = Math.max(6, blade * 0.12);
  const layers: Layer[] = [
    L('inorganic', join(ell(x0 + loop * 0.75, -loop * 0.42, loop * 0.75, loop * 0.42), ell(x0 + loop * 0.75, loop * 0.42, loop * 0.75, loop * 0.42)), 0.5, col.c),
    L('metal', join(poly([[piv - 6, -bd * 0.4], [piv + blade, -1], [piv + blade * 0.3, -bd]]), poly([[piv - 6, bd * 0.4], [piv + blade, 1], [piv + blade * 0.3, bd]])), 0.86, PH.chrome),
    L('metal', circ(piv, 0, 2.6), 1, PH.chrome),
  ];
  const v = bladeVerdict(blade, 'Scissors');
  return make({
    id: `scissors-${slug(col.name)}-${blade}`,
    name: `${col.name} Scissors, ${blade} mm blades`,
    cat: 'blade',
    w: total,
    h: loop * 1.7,
    layers,
    facts: [
      { k: 'Blade', v: `${cm(blade)} from pivot` },
      { k: 'Length', v: cm(total) },
    ],
    rule: v.rule,
    reason: v.reason,
    ...('decoy' in v ? { decoy: v.decoy } : {}),
  });
};

const KITCHEN = [
  { name: "Chef's Knife", blade: 200, dep: 42, style: 'chef' as const },
  { name: 'Paring Knife', blade: 85, dep: 18, style: 'drop' as const },
  { name: 'Bread Knife', blade: 220, dep: 28, style: 'serrated' as const },
  { name: 'Steak Knife', blade: 115, dep: 18, style: 'serrated' as const },
  { name: 'Santoku Knife', blade: 170, dep: 40, style: 'drop' as const },
  { name: 'Cleaver', blade: 180, dep: 80, style: 'cleaver' as const },
];

const kitchenKnife = (k: (typeof KITCHEN)[number], wood: boolean): ItemDef => {
  const hl = 110;
  const hd = 22;
  const total = hl + k.blade;
  const x0 = -total / 2;
  const layers: Layer[] = [
    L(wood ? 'organic' : 'inorganic', rect(x0, -hd / 2, hl, hd, 8), 0.5, wood ? PH.wood : PH.black),
    L('metal', rect(x0 + 6, -3, hl - 4, 6, 2), 0.8, null),
    L('metal', join(circ(x0 + 25, 0, 2.5), circ(x0 + 55, 0, 2.5), circ(x0 + 85, 0, 2.5)), 1, PH.chrome),
    L('metal', bladeShape(x0 + hl, k.style === 'cleaver' ? 0 : -k.dep * 0.1, k.blade, k.dep, k.style), 0.82, PH.chrome),
  ];
  return make({
    id: `knife-${slug(k.name)}-${wood ? 'wood' : 'black'}`,
    name: `${k.name} (${wood ? 'wooden' : 'black'} handle)`,
    cat: 'blade',
    w: total,
    h: Math.max(hd, k.dep) + 4,
    layers,
    facts: [
      { k: 'Blade', v: `${cm(k.blade)} steel` },
      { k: 'Length', v: cm(total) },
    ],
    rule: 2,
    reason: `${k.name}: ${cm(k.blade)} metal blade (limit 6 cm)`,
  });
};

const multiTool = (blade: number, col: { name: string; c: string }): ItemDef => {
  const len = blade + 30;
  const d = 26;
  const layers: Layer[] = [
    L('metal', rect(-len / 2, -d / 2, len, d, 6), 0.55, col.c),
    L('metal', join(...[0, 1, 2, 3].map((i) => crect(0, -d / 2 + 5 + i * 5, len - 14, 2.4, 1))), 0.85, null),
    L('metal', join(circ(-len / 2 + 7, 0, 3), circ(len / 2 - 7, 0, 3)), 1, PH.chrome),
  ];
  const v = bladeVerdict(blade, 'Multi-tool');
  return make({
    id: `multitool-${slug(col.name)}-${blade}`,
    name: `${col.name} Multi-Tool with ${blade} mm blade`,
    cat: 'blade',
    w: len,
    h: d,
    layers,
    facts: [
      { k: 'Blade', v: `${cm(blade)} folding` },
      { k: 'Tools', v: 'Blade, pliers, screwdrivers' },
    ],
    rule: v.rule,
    reason: v.reason,
    ...('decoy' in v ? { decoy: v.decoy } : {}),
  });
};

/** The classic decoy: knife-shaped but pure plastic. Vanishes in METAL mode. */
const comb = (len: number, col: { name: string; c: string }): ItemDef => {
  const hl = len * 0.55;
  const d = 18;
  const x0 = -len / 2;
  const teeth: string[] = [];
  const n = Math.round((len - hl) / 3.2);
  for (let i = 0; i < n; i++) teeth.push(rect(x0 + hl + 2 + i * 3.2, -1, 1.6, d / 2 + 1));
  const layers: Layer[] = [
    L('inorganic', rect(x0, -d / 2, hl, d, d / 2), 0.5, col.c),
    L('inorganic', join(bladeShape(x0 + hl - 4, -3, len - hl + 4, d * 0.5, 'drop'), ...teeth), 0.46, col.c),
    L('inorganic', circ(x0 + hl - 6, 0, 3), 0.7, PH.white),
  ];
  return make({
    id: `comb-folding-${slug(col.name)}-${len}`,
    name: `${col.name} Folding Plastic Comb ${len} mm`,
    cat: 'toiletry',
    w: len,
    h: d + 2,
    layers,
    facts: [
      { k: 'Material', v: 'Plastic (no metal)' },
      { k: 'Length', v: cm(len) },
    ],
    decoy: 2,
  });
};

const smallMetal = (): ItemDef[] => {
  const out: ItemDef[] = [];
  // nail clippers
  for (const len of [55, 65, 80])
    for (const fin of [{ name: 'Steel', c: PH.steel }, { name: 'Gold', c: PH.brass }])
      out.push(
        make({
          id: `clippers-${slug(fin.name)}-${len}`,
          name: `${fin.name} Nail Clippers ${len} mm`,
          cat: 'toiletry',
          w: len,
          h: 16,
          layers: [
            L('metal', poly([[-len / 2, -6], [len / 2, -2], [len / 2, 2], [-len / 2, 6]]), 0.85, fin.c),
            L('metal', poly([[-len / 2 + 4, -8], [len / 2 - 6, -4], [-len / 2 + 4, -4]]), 0.6, fin.c),
            L('metal', circ(len / 2 - 8, 0, 2.5), 1, PH.chrome),
          ],
          facts: [
            { k: 'Cutting edge', v: '0.9 cm jaw' },
            { k: 'Length', v: cm(len) },
          ],
          decoy: 2,
        }),
      );
  for (const len of [90, 130, 160])
    out.push(
      make({
        id: `nailfile-metal-${len}`,
        name: `Metal Nail File ${len} mm`,
        cat: 'toiletry',
        w: len,
        h: 12,
        layers: [L('metal', poly([[-len / 2, -4], [len * 0.25, -5], [len / 2, 0], [len * 0.25, 5], [-len / 2, 4]]), 0.82, PH.steel), L('inorganic', rect(-len / 2, -5, len * 0.35, 10, 3), 0.5, PH.pink)],
        facts: [
          { k: 'Cutting edge', v: 'None (blunt file)' },
          { k: 'Length', v: cm(len) },
        ],
        decoy: 2,
      }),
    );
  // keyrings
  for (const n of [1, 2, 3, 4, 5, 6])
    for (const fin of [{ name: 'Brass', c: PH.brass }, { name: 'Steel', c: PH.steel }]) {
      const keys: string[] = [];
      for (let i = 0; i < n; i++) {
        const ang = -0.9 + (i / Math.max(1, n - 1)) * 1.8;
        const cx = Math.cos(ang) * 36;
        const cy = Math.sin(ang) * 36;
        keys.push(keyShape(cx, cy, ang));
      }
      out.push(
        make({
          id: `keys-${slug(fin.name)}-${n}`,
          name: `Keyring with ${n} ${fin.name.toLowerCase()} key${n > 1 ? 's' : ''}`,
          cat: 'misc',
          w: 110,
          h: 90,
          layers: [L('metal', circ(-8, 0, 11), 0.9, null, 2), L('metal', join(...keys), 0.88, fin.c)],
          facts: [
            { k: 'Keys', v: `${n}` },
            { k: 'Longest', v: '5.8 cm' },
          ],
          decoy: 2,
        }),
      );
    }
  for (const fin of [{ name: 'Steel', c: PH.steel }, { name: 'Rose Gold', c: PH.pink }])
    out.push(
      make({
        id: `tweezers-${slug(fin.name)}`,
        name: `${fin.name} Tweezers`,
        cat: 'toiletry',
        w: 92,
        h: 12,
        layers: [L('metal', join(poly([[-46, -1], [46, -5], [46, -3], [-46, 1]]), poly([[-46, -1], [46, 5], [46, 3], [-46, 1]])), 0.85, fin.c)],
        facts: [{ k: 'Length', v: '9.2 cm, blunt tips' }],
        decoy: 2,
      }),
    );
  for (const col of [{ name: 'Black', c: PH.black }, { name: 'Wood', c: PH.wood }])
    out.push(
      make({
        id: `corkscrew-${slug(col.name)}`,
        name: `${col.name} Waiter's Corkscrew`,
        cat: 'misc',
        w: 120,
        h: 30,
        layers: [
          L(col.name === 'Wood' ? 'organic' : 'inorganic', rect(-60, -8, 120, 16, 7), 0.45, col.c),
          L('metal', zigzag(-20, 10, 20, 10, 5, 5), 0.85, PH.chrome, 2),
          L('metal', bladeShape(30, -2, 30, 6, 'drop'), 0.85, PH.chrome),
          L('metal', rect(-58, -4, 22, 8, 2), 0.7, null),
        ],
        facts: [
          { k: 'Blade', v: '3.0 cm foil cutter' },
          { k: 'Length', v: '12.0 cm' },
        ],
        decoy: 2,
      }),
    );
  for (const [nm, d] of [
    ['Fork', join(rect(-75, -4, 100, 8, 3), ...[0, 1, 2, 3].map((i) => rect(25, -12 + i * 6.6, 50, 3.4, 1.5)), rect(22, -13, 10, 26, 4))],
    ['Spoon', join(rect(-75, -4, 100, 8, 3), ell(50, 0, 26, 16))],
  ] as const)
    for (const fin of [{ name: 'Steel', c: PH.steel }, { name: 'Gold', c: PH.brass }])
      out.push(
        make({ id: `cutlery-${slug(nm)}-${slug(fin.name)}`, name: `${fin.name} ${nm}`, cat: 'misc', w: 152, h: 32, layers: [L('metal', d, 0.82, fin.c)], facts: [{ k: 'Length', v: '15.2 cm, no edge' }], decoy: 2 }),
      );
  for (const len of [250, 350])
    out.push(
      make({
        id: `knitting-needles-${len}`,
        name: `Metal Knitting Needles ${len} mm (pair)`,
        cat: 'misc',
        w: len,
        h: 24,
        layers: [L('metal', join(poly([[-len / 2, -8], [len / 2 - 14, -9], [len / 2, -6.5], [len / 2 - 14, -4], [-len / 2, -5]]), poly([[-len / 2, 5], [len / 2 - 14, 4], [len / 2, 6.5], [len / 2 - 14, 9], [-len / 2, 8]])), 0.8, PH.steel), L('inorganic', join(circ(-len / 2, -6.5, 5), circ(-len / 2, 6.5, 5)), 0.6, PH.purple)],
        facts: [
          { k: 'Length', v: cm(len) },
          { k: 'Cutting edge', v: 'None (blunt points)' },
        ],
        decoy: 2,
      }),
    );
  out.push(
    make({
      id: 'crochet-hook',
      name: 'Aluminium Crochet Hook',
      cat: 'misc',
      w: 150,
      h: 10,
      layers: [L('metal', join(rect(-75, -2.5, 150, 5, 2.5), crect(10, 0, 20, 8, 2)), 0.75, PH.teal)],
      facts: [{ k: 'Length', v: '15.0 cm, no edge' }],
      decoy: 2,
    }),
  );
  return out;
};

const keyShape = (cx: number, cy: number, ang: number): string => {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  const pt = (x: number, y: number): Pt => [cx + x * c - y * s, cy + x * s + y * c];
  const bow: Pt[] = Array.from({ length: 10 }, (_, i): Pt => {
    const t = (i / 10) * Math.PI * 2;
    return pt(-14 + Math.cos(t) * 11, Math.sin(t) * 11);
  });
  return join(poly(bow), poly([pt(-4, -4), pt(40, -4), pt(44, 0), pt(40, 4), pt(34, 4), pt(32, 7), pt(28, 4), pt(24, 7), pt(20, 4), pt(-4, 4)]));
};

const miscBlades = (): ItemDef[] => {
  const out: ItemDef[] = [];
  for (const col of [{ name: 'Black', c: PH.black }, { name: 'Ivory', c: PH.cream }])
    out.push(
      make({
        id: `straight-razor-${slug(col.name)}`,
        name: `${col.name} Straight Razor`,
        cat: 'blade',
        w: 160,
        h: 26,
        layers: [L('inorganic', rect(-80, -9, 90, 18, 8), 0.5, col.c), L('metal', bladeShape(4, -3, 76, 20, 'straight'), 0.9, PH.chrome), L('metal', circ(6, 0, 3), 1, PH.chrome)],
        facts: [{ k: 'Blade', v: '7.6 cm, open' }],
        rule: 2,
        reason: 'Straight razor: 7.6 cm metal blade (limit 6 cm)',
      }),
    );
  for (const col of [{ name: 'Blue', c: PH.blue }, { name: 'Pink', c: PH.pink }, { name: 'Black', c: PH.black }])
    out.push(
      make({
        id: `razor-cartridge-${slug(col.name)}`,
        name: `${col.name} Cartridge Razor`,
        cat: 'toiletry',
        w: 140,
        h: 40,
        layers: [L('inorganic', join(rect(-70, -7, 110, 14, 7), crect(52, 0, 18, 40, 4)), 0.5, col.c), L('metal', join(rect(48, -16, 2, 32), rect(53, -16, 2, 32), rect(58, -16, 2, 32)), 0.9, null)],
        facts: [{ k: 'Blade', v: '3.6 cm cartridge, guarded' }],
        decoy: 2,
      }),
    );
  out.push(
    make({
      id: 'safety-razor',
      name: 'Chrome Safety Razor',
      cat: 'toiletry',
      w: 110,
      h: 44,
      layers: [L('metal', join(rect(-55, -6, 80, 12, 5), crect(36, 0, 14, 44, 3)), 0.8, PH.chrome), L('metal', crect(36, 0, 3, 39), 1, null)],
      facts: [{ k: 'Blade', v: '3.9 cm double-edge, enclosed' }],
      decoy: 2,
    }),
  );
  for (const len of [150, 200])
    out.push(
      make({
        id: `letter-opener-${len}`,
        name: `Brass Letter Opener ${len} mm`,
        cat: 'blade',
        w: len,
        h: 18,
        layers: [L('metal', join(rect(-len / 2, -7, len * 0.32, 14, 5), bladeShape(-len / 2 + len * 0.32, 0, len * 0.68, 12, 'drop')), 0.86, PH.brass)],
        facts: [{ k: 'Blade', v: cm(len * 0.68) }],
        rule: 2,
        reason: `Letter opener: ${cm(len * 0.68)} metal blade (limit 6 cm)`,
      }),
    );
  out.push(
    make({
      id: 'machete',
      name: 'Folding Machete',
      cat: 'blade',
      w: 330,
      h: 50,
      layers: [L('inorganic', rect(-165, -11, 120, 22, 8), 0.5, PH.olive), L('metal', bladeShape(-50, -4, 215, 44, 'clip'), 0.9, PH.chrome)],
      facts: [{ k: 'Blade', v: '21.5 cm' }],
      rule: 2,
      reason: 'Machete: 21.5 cm metal blade (limit 6 cm)',
    }),
  );
  out.push(
    make({
      id: 'throwing-star',
      name: 'Novelty Throwing Star',
      cat: 'blade',
      w: 100,
      h: 100,
      layers: [L('metal', poly(Array.from({ length: 8 }, (_, i): Pt => [Math.cos((i / 8) * Math.PI * 2) * (i % 2 ? 14 : 50), Math.sin((i / 8) * Math.PI * 2) * (i % 2 ? 14 : 50)])), 0.9, PH.dsteel), L('metal', circ(0, 0, 6), 0.4, null)],
      facts: [{ k: 'Points', v: '4 sharpened, 10 cm across' }],
      rule: 2,
      reason: 'Throwing star: sharpened metal over 6 cm',
    }),
  );
  for (const col of COLORWAYS.slice(0, 3))
    out.push(
      make({
        id: `plastic-knife-${slug(col.name)}`,
        name: `${col.name} Plastic Picnic Knife`,
        cat: 'misc',
        w: 170,
        h: 18,
        layers: [L('inorganic', join(rect(-85, -6, 85, 12, 6), bladeShape(-2, -1, 87, 16, 'serrated')), 0.42, col.c)],
        facts: [{ k: 'Material', v: 'Plastic (no metal)' }],
        decoy: 2,
      }),
    );
  for (const nm of ['Bamboo Chopsticks', 'Lacquered Chopsticks'])
    out.push(
      make({
        id: slug(nm),
        name: nm,
        cat: 'misc',
        w: 230,
        h: 18,
        layers: [L('organic', join(poly([[-115, -8], [115, -3], [115, -1], [-115, -3]]), poly([[-115, 3], [115, 1], [115, 3], [-115, 8]])), 0.45, nm.startsWith('Bamboo') ? PH.lwood : PH.red)],
        facts: [{ k: 'Material', v: 'Wood' }],
      }),
    );
  return out;
};

/* ═════════════ FLAMMABLES & AEROSOLS ═════════════ */

const AEROSOLS = [
  { name: 'Deodorant Spray', c: PH.navy, cap: PH.black },
  { name: 'Hairspray', c: PH.pink, cap: PH.white },
  { name: 'Spray Sunscreen', c: PH.orange, cap: PH.yellow },
  { name: 'Dry Shampoo', c: PH.purple, cap: PH.white },
  { name: 'Insect Repellent', c: PH.green, cap: PH.black },
  { name: 'Shaving Foam', c: PH.blue, cap: PH.white },
] as const;

const aerosolCan = (name: string, cap: number, c: string, capC: string, paint = false): ItemDef => {
  const k = Math.cbrt(cap / 100);
  const w = 36 * k + 4;
  const bodyH = 100 * k;
  const capH = 26 * Math.sqrt(k);
  const h = bodyH + capH;
  const top = -h / 2 + capH;
  const layers: Layer[] = [
    L('metal', rect(-w / 2, top, w, bodyH, 5), 0.34, c),
    L('metal', rect(-w / 2, top, w, bodyH, 5), 0.95, null, 2.4),
    L('metal', join(ell(0, top + 2, w / 2 - 2, 6), crect(0, h / 2 - 3, w - 4, 5, 2)), 0.9, null),
    L('organic', rect(-w / 2 + 4, top + bodyH * 0.3, w - 8, bodyH * 0.66, 4), 0.45, null),
    L('metal', line([[0, top], [0, h / 2 - 6]]), 0.7, null, 1),
    L('inorganic', crect(0, -h / 2 + capH / 2, w * 0.9, capH, 5), 0.5, capC),
    L('metal', crect(0, top - 4, 6, 8, 1), 0.95, null),
  ];
  const over = paint || cap > 100;
  return make({
    id: `aerosol-${slug(name)}-${cap}`,
    name: `${name} ${cap} ml`,
    cat: 'aerosol',
    w,
    h,
    layers,
    facts: [
      { k: 'Capacity', v: `${cap} ml (${oz(cap)})` },
      { k: 'Pressurized', v: paint ? 'Yes · flammable paint' : 'Yes · aerosol' },
    ],
    gauge: { x1: -w / 2 - 5, x2: w / 2 + 5, y: h / 2 - 3 - (bodyH - 6) * Math.min(1.22, 100 / cap) },
    rule: over ? 3 : null,
    reason: over ? (paint ? `Spray paint (${cap} ml): flammable aerosol, any size` : `${name}: pressurized aerosol over 100 ml (${cap} ml)`) : null,
    ...(over ? {} : { decoy: 3 as const }),
  });
};

const lighterFluid = (cap: number, brand: { name: string; c: string }): ItemDef => {
  const k = Math.cbrt(cap / 125);
  const w = 64 * k;
  const h = 120 * k;
  const layers: Layer[] = [
    L('metal', rect(-w / 2, -h / 2 + 14, w, h - 14, 4), 0.42, brand.c),
    L('metal', rect(-w / 2, -h / 2 + 14, w, h - 14, 4), 0.9, null, 2),
    L('organic', rect(-w / 2 + 4, -h / 2 + 26, w - 8, h - 32, 3), 0.6, null),
    L('inorganic', join(crect(w * 0.18, -h / 2 + 7, 10, 14, 2), crect(w * 0.18, -h / 2 + 2, 4, 6)), 0.6, PH.red),
  ];
  return make({
    id: `lighter-fluid-${slug(brand.name)}-${cap}`,
    name: `${brand.name} Lighter Fluid ${cap} ml`,
    cat: 'flammable',
    w,
    h,
    layers,
    facts: [
      { k: 'Capacity', v: `${cap} ml` },
      { k: 'Contents', v: 'Naphtha (flammable liquid)' },
    ],
    rule: 3,
    reason: `Lighter fluid (${cap} ml): flammable liquid`,
  });
};

const flammables = (): ItemDef[] => {
  const out: ItemDef[] = [];
  for (const col of [{ name: 'Red', c: PH.red }, { name: 'Blue', c: PH.blue }, { name: 'Yellow', c: PH.yellow }, { name: 'Green', c: PH.green }])
    out.push(
      make({
        id: `lighter-disposable-${slug(col.name)}`,
        name: `${col.name} Disposable Lighter`,
        cat: 'flammable',
        w: 24,
        h: 80,
        layers: [
          L('inorganic', rect(-12, -26, 24, 66, 5), 0.42, col.c),
          L('organic', rect(-9, -10, 18, 46, 4), 0.38, null),
          L('metal', join(rect(-12, -40, 24, 14, 2), circ(-4, -34, 5)), 0.85, PH.chrome),
        ],
        facts: [
          { k: 'Type', v: 'Single disposable lighter' },
          { k: 'Fuel', v: 'Butane, ~5 ml' },
        ],
        decoy: 3,
      }),
    );
  for (const fin of [{ name: 'Black', c: PH.black }, { name: 'Chrome', c: PH.chrome }, { name: 'Gunmetal', c: PH.dsteel }])
    out.push(
      make({
        id: `lighter-torch-${slug(fin.name)}`,
        name: `${fin.name} Jet Torch Lighter`,
        cat: 'flammable',
        w: 40,
        h: 104,
        layers: [
          L('metal', rect(-20, -34, 40, 86, 6), 0.55, fin.c),
          L('organic', rect(-14, -18, 28, 64, 4), 0.42, null),
          L('metal', join(crect(0, -42, 14, 18, 2), crect(0, -50, 6, 6)), 0.95, PH.chrome),
        ],
        facts: [
          { k: 'Type', v: 'Refillable jet torch' },
          { k: 'Fuel', v: 'Butane, 18 ml' },
        ],
        rule: 3,
        reason: 'Torch lighter: jet-flame lighters are prohibited',
      }),
    );
  const fireworks: { name: string; w: number; h: number; layers: Layer[] }[] = [];
  for (const sz of [1, 1.5]) {
    const tubes: string[] = [];
    for (let i = 0; i < 8; i++) tubes.push(rect(-40 * sz + i * 10 * sz, -18 * sz, 8 * sz, 36 * sz, 2));
    fireworks.push({ name: `Firecracker Strip (${sz === 1 ? '8' : '8 large'})`, w: 82 * sz, h: 50 * sz, layers: [L('organic', join(...tubes), 0.55, PH.red), L('organic', curve([[-40 * sz, -22 * sz], [0, -26 * sz], [40 * sz, -22 * sz]]), 0.6, null, 1.4), L('inorganic', join(...tubes.map((_, i) => crect(-36 * sz + i * 10 * sz, 0, 4 * sz, 26 * sz))), 0.3, null)] });
    fireworks.push({ name: `Roman Candle ${sz === 1 ? '25' : '38'} cm`, w: 250 * sz, h: 26 * sz, layers: [L('organic', rect(-125 * sz, -13 * sz, 250 * sz, 26 * sz, 4), 0.5, PH.purple), L('organic', join(...Array.from({ length: 8 }, (_, i) => circ(-100 * sz + i * 28 * sz, 0, 7 * sz))), 0.7, null), L('organic', line([[125 * sz, 0], [140 * sz, -6]]), 0.6, null, 1.4)] });
    const wires: string[] = [];
    for (let i = 0; i < 10; i++) wires.push(line([[-90 * sz, -18 + i * 4], [90 * sz, -18 + i * 4]]));
    fireworks.push({ name: `Sparklers Pack (${sz === 1 ? '10' : '10 long'})`, w: 190 * sz, h: 48, layers: [L('metal', join(...wires), 0.7, PH.steel, 1), L('organic', join(...Array.from({ length: 10 }, (_, i) => rect(-30 * sz, -19 + i * 4, 120 * sz, 2.6, 1))), 0.6, PH.dsteel), L('organic', rect(-95 * sz, -24, 50 * sz, 48, 3), 0.25, PH.orange)] });
    fireworks.push({ name: `Smoke Bomb ${sz === 1 ? 'Small' : 'Large'}`, w: 44 * sz, h: 76 * sz, layers: [L('organic', rect(-22 * sz, -30 * sz, 44 * sz, 68 * sz, 5), 0.62, PH.green), L('inorganic', crect(0, -34 * sz, 14 * sz, 8 * sz, 2), 0.6, PH.white), L('metal', crect(0, -40 * sz, 3, 8), 0.8, null)] });
    fireworks.push({ name: `Bottle Rocket ${sz === 1 ? '30' : '45'} cm`, w: 300 * sz, h: 22 * sz, layers: [L('organic', line([[-150 * sz, 0], [80 * sz, 0]]), 0.5, PH.lwood, 3), L('organic', join(rect(60 * sz, -9 * sz, 70 * sz, 18 * sz, 3), poly([[130 * sz, -9 * sz], [150 * sz, 0], [130 * sz, 9 * sz]])), 0.6, PH.red)] });
  }
  for (const fw of fireworks)
    out.push(make({ id: `firework-${slug(fw.name)}`, name: fw.name, cat: 'flammable', w: fw.w, h: fw.h, layers: fw.layers, facts: [{ k: 'Contents', v: 'Pyrotechnic powder' }], rule: 3, reason: `${fw.name}: fireworks are prohibited` }));
  for (const g of [100, 230, 450])
    for (const brand of [{ name: 'Blue', c: PH.blue }, { name: 'Orange', c: PH.orange }]) {
      const k = Math.cbrt(g / 230);
      const w = 106 * k;
      const h = 72 * k + 18;
      out.push(
        make({
          id: `butane-${slug(brand.name)}-${g}`,
          name: `${brand.name} Camp Gas Canister ${g} g`,
          cat: 'flammable',
          w,
          h,
          layers: [
            L('metal', rect(-w / 2, -h / 2 + 18, w, h - 18, 14 * k), 0.4, brand.c),
            L('metal', rect(-w / 2, -h / 2 + 18, w, h - 18, 14 * k), 0.95, null, 2.4),
            L('organic', rect(-w / 2 + 5, -h / 2 + 30, w - 10, h - 38, 10 * k), 0.36, null),
            L('metal', join(crect(0, -h / 2 + 10, 22, 16, 3), crect(0, -h / 2 + 3, 8, 6)), 0.95, PH.chrome),
          ],
          facts: [
            { k: 'Contents', v: `${g} g butane/propane` },
            { k: 'Pressurized', v: 'Yes' },
          ],
          rule: 3,
          reason: `Camp gas canister (${g} g): pressurized flammable gas`,
        }),
      );
    }
  for (const col of [{ name: 'Black', c: PH.black }, { name: 'Red', c: PH.red }])
    out.push(
      make({
        id: `matchbook-${slug(col.name)}`,
        name: `${col.name} Book of Safety Matches`,
        cat: 'flammable',
        w: 50,
        h: 40,
        layers: [L('organic', rect(-25, -20, 50, 40, 2), 0.35, col.c), L('organic', join(...Array.from({ length: 10 }, (_, i) => rect(-22 + i * 4.6, -16, 3, 26))), 0.4, PH.cream), L('organic', join(...Array.from({ length: 10 }, (_, i) => circ(-20.5 + i * 4.6, -15, 2))), 0.7, null)],
        facts: [{ k: 'Type', v: 'One book of safety matches' }],
        decoy: 3,
      }),
    );
  for (const [nm, w, h, n] of [
    ['Strike-Anywhere Matches', 110, 60, 22],
    ['Strike-Anywhere Matches (large box)', 140, 76, 30],
    ['Storm-Proof Matches', 90, 50, 14],
  ] as const)
    out.push(
      make({
        id: slug(nm),
        name: nm,
        cat: 'flammable',
        w,
        h,
        layers: [L('organic', rect(-w / 2, -h / 2, w, h, 3), 0.32, PH.yellow), L('organic', join(...Array.from({ length: n }, (_, i) => rect(-w / 2 + 8, -h / 2 + 4 + (i * (h - 8)) / n, w - 22, (h - 8) / n - 1))), 0.42, PH.cream), L('organic', join(...Array.from({ length: n }, (_, i) => ell(w / 2 - 12, -h / 2 + 4 + (i + 0.5) * ((h - 8) / n), 4, (h - 8) / n / 2))), 0.75, PH.red)],
        facts: [{ k: 'Type', v: nm.startsWith('Storm') ? 'Storm matches (flammable)' : 'Strike-anywhere (flammable)' }],
        rule: 3,
        reason: `${nm}: strike-anywhere/storm matches are prohibited`,
      }),
    );
  for (const [nm, c] of [['Road Flare', PH.red], ['Marine Distress Flare', PH.orange]] as const)
    out.push(
      make({
        id: slug(nm),
        name: nm,
        cat: 'flammable',
        w: 260,
        h: 34,
        layers: [L('organic', rect(-130, -15, 230, 30, 5), 0.55, c), L('inorganic', rect(100, -17, 30, 34, 4), 0.55, PH.black), L('metal', crect(-118, 0, 10, 24, 2), 0.7, null)],
        facts: [{ k: 'Contents', v: 'Pyrotechnic flare' }],
        rule: 3,
        reason: `${nm}: pyrotechnic, prohibited`,
      }),
    );
  for (const cap of [350, 600, 1000])
    for (const full of [true, false]) {
      const k = Math.cbrt(cap / 600);
      const w = 74 * k;
      const h = 210 * k;
      const layers: Layer[] = [
        L('metal', rect(-w / 2, -h / 2 + 24, w, h - 24, 10), 0.36, PH.red),
        L('metal', rect(-w / 2, -h / 2 + 24, w, h - 24, 10), 0.9, null, 2),
        L('metal', join(crect(0, -h / 2 + 14, w * 0.42, 22, 3), circ(0, -h / 2 + 4, 6)), 0.85, PH.chrome),
      ];
      if (full) layers.push(L('organic', rect(-w / 2 + 5, -h / 2 + 40, w - 10, h - 46, 8), 0.62, null));
      out.push(
        make({
          id: `fuel-bottle-${cap}-${full ? 'full' : 'empty'}`,
          name: `Camping Fuel Bottle ${cap} ml (${full ? 'filled' : 'empty, purged'})`,
          cat: 'flammable',
          w,
          h,
          layers,
          facts: [
            { k: 'Capacity', v: `${cap} ml` },
            { k: 'Contents', v: full ? 'White gas (flammable)' : 'Empty, vapour-free' },
          ],
          rule: full ? 3 : null,
          reason: full ? `Fuel bottle holding white gas: flammable liquid` : null,
          ...(full ? {} : { decoy: 3 as const }),
        }),
      );
    }
  return out;
};

export const bladeItems = (): ItemDef[] => [
  ...cross([40, 50, 55, 65, 70, 80, 90, 100], HANDLES).flatMap(([b, h]) => [pocketKnife(b, h, true), pocketKnife(b, h, false)]),
  ...cross([45, 80, 100, 110], [{ name: 'Yellow', c: PH.yellow }, { name: 'Orange', c: PH.orange }, { name: 'Black', c: PH.black }]).map(([b, c]) => boxCutter(b, c)),
  ...cross([30, 45, 55, 65, 80, 100, 120], [{ name: 'Red', c: PH.red }, { name: 'Blue', c: PH.blue }, { name: 'Black', c: PH.black }]).map(([b, c]) => scissors(b, c)),
  ...KITCHEN.flatMap((k) => [kitchenKnife(k, true), kitchenKnife(k, false)]),
  ...cross([50, 70, 90], [{ name: 'Red', c: PH.red }, { name: 'Steel', c: PH.steel }]).map(([b, c]) => multiTool(b, c)),
  ...cross([120, 150, 180], COLORWAYS.slice(0, 4)).map(([l, c]) => comb(l, c)),
  ...smallMetal(),
  ...miscBlades(),
];

export const flammableItems = (): ItemDef[] => [
  ...cross(AEROSOLS, [50, 75, 100, 150, 250, 400]).map(([a, cap]) => aerosolCan(a.name, cap, a.c, a.cap)),
  ...cross([150, 400], [{ name: 'Red', c: PH.red }, { name: 'Black', c: PH.black }, { name: 'Silver', c: PH.chrome }]).map(([cap, c]) => aerosolCan(`${c.name} Spray Paint`, cap, c.c, PH.black, true)),
  ...cross([125, 250, 350], [{ name: 'Classic', c: PH.yellow }, { name: 'Premium', c: PH.blue }]).map(([cap, b]) => lighterFluid(cap, b)),
  ...flammables(),
];
