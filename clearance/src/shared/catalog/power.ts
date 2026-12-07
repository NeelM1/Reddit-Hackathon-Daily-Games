/** Rule 4 family: loose high-capacity lithium packs and long tools, plus everyday electronics. */
import type { ItemDef, Layer } from '../types';
import { PH, L, make, crect, rect, ell, circ, poly, line, join, curve, blob, cm, slug, cross, COLORWAYS, type Pt } from './shapes';

/** Grid of cylindrical 18650 cells (lying flat, 65 × 18 mm each). */
const cellGrid = (cols: number, rows: number, x0: number, y0: number): { cells: string; caps: string } => {
  const cells: string[] = [];
  const caps: string[] = [];
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const x = x0 + c * 19;
      const y = y0 + r * 67;
      cells.push(rect(x, y, 18, 65, 4));
      caps.push(rect(x + 5, y - 1.5, 8, 3, 1));
    }
  return { cells: join(...cells), caps: join(...caps) };
};

const packVerdict = (cells: number, what: string) =>
  cells >= 8
    ? { rule: 4 as const, reason: `${what}: loose lithium pack with ${cells} cells (≈${cells * 12} Wh, limit 100 Wh / 8 cells)` }
    : { rule: null, reason: null, decoy: 4 as const };

const loosePack = (n: number, wrap: { name: string; c: string }): ItemDef => {
  const rows = n > 10 ? 2 : 1;
  const cols = Math.ceil(n / rows);
  const w = cols * 19 + 10;
  const h = rows * 67 + 12;
  const g = cellGrid(cols, rows, -w / 2 + 5, -h / 2 + 6);
  const layers: Layer[] = [
    L('inorganic', rect(-w / 2, -h / 2, w, h, 6), 0.3, wrap.c),
    L('metal', g.cells, 0.5, null),
    L('metal', g.cells, 0.9, null, 1.4),
    L('metal', g.caps, 1, null),
    L('metal', join(line([[-w / 2 + 5, -h / 2 + 4], [w / 2 - 5, -h / 2 + 4]]), line([[-w / 2 + 5, h / 2 - 4], [w / 2 - 5, h / 2 - 4]])), 0.9, null, 2.2),
    L('inorganic', curve([[w / 2 - 6, -h / 2 + 10], [w / 2 + 14, -h / 2 + 20], [w / 2 + 8, -h / 2 + 40]]), 0.6, PH.red, 2),
  ];
  const v = packVerdict(n, 'Battery pack');
  return make({
    id: `cellpack-${slug(wrap.name)}-${n}`,
    name: `Loose ${n}-Cell Lithium Battery Pack (${wrap.name.toLowerCase()} wrap)`,
    cat: 'battery',
    w: w + 16,
    h,
    layers,
    facts: [
      { k: 'Cells', v: `${n} × 18650 Li-ion` },
      { k: 'Energy', v: `≈ ${n * 12} Wh` },
      { k: 'Installed', v: 'No · loose pack' },
    ],
    rule: v.rule,
    reason: v.reason,
    ...('decoy' in v ? { decoy: v.decoy } : {}),
  });
};

const powerBank = (mah: number, col: { name: string; c: string }): ItemDef => {
  const n = Math.max(1, Math.round(mah / 3350));
  const cols = Math.min(n, 4);
  const rows = Math.ceil(n / 4);
  const w = cols * 19 + 14;
  const h = rows * 67 + 22;
  const g = cellGrid(cols, rows, -w / 2 + 7, -h / 2 + 8);
  const wh = Math.round((mah * 3.7) / 1000);
  const layers: Layer[] = [
    L('inorganic', rect(-w / 2, -h / 2, w, h, 8), 0.5, col.c),
    L('metal', g.cells, 0.45, null),
    L('metal', g.cells, 0.85, null, 1.2),
    L('inorganic', crect(0, h / 2 - 7, w - 12, 8, 1), 0.65, null),
    L('metal', join(crect(-8, h / 2 - 1, 9, 3), crect(8, h / 2 - 1, 9, 3)), 0.95, null),
  ];
  const v = packVerdict(n, 'Power bank');
  return make({
    id: `powerbank-${slug(col.name)}-${mah}`,
    name: `${col.name} Power Bank ${mah.toLocaleString('en-US')} mAh`,
    cat: 'battery',
    w,
    h,
    layers,
    facts: [
      { k: 'Cells', v: `${n} × 18650 Li-ion` },
      { k: 'Rating', v: `${mah.toLocaleString('en-US')} mAh · ${wh} Wh` },
    ],
    rule: v.rule,
    reason: v.reason,
    ...('decoy' in v ? { decoy: v.decoy } : {}),
  });
};

const swollen = (): ItemDef[] => {
  const out: ItemDef[] = [];
  const kinds = [
    { name: 'Swollen Phone Battery', w: 70, h: 120 },
    { name: 'Bloated Laptop Battery', w: 210, h: 80 },
    { name: 'Damaged E-Scooter Battery Module', w: 180, h: 120 },
  ];
  for (const k of kinds)
    for (const variant of ['puffed', 'leaking']) {
      const pts: Pt[] = [];
      for (let i = 0; i < 14; i++) {
        const t = (i / 14) * Math.PI * 2;
        const bulge = 1 + (i % 3 === 0 ? 0.08 : 0) + (i % 5 === 0 ? -0.05 : 0);
        pts.push([Math.cos(t) * (k.w / 2) * bulge, Math.sin(t) * (k.h / 2) * bulge * (Math.abs(Math.cos(t)) > 0.6 ? 0.9 : 1.06)]);
      }
      const layers: Layer[] = [
        L('metal', blob(pts), 0.42, PH.lgrey),
        L('metal', blob(pts), 0.85, null, 1.6),
        L('metal', join(...[0.25, 0.5, 0.75].map((f) => line([[-k.w / 2 + 10, -k.h / 2 + k.h * f], [k.w / 2 - 10, -k.h / 2 + k.h * f + (f - 0.5) * 8]]))), 0.6, null, 1.2),
        L('inorganic', crect(k.w * 0.3, -k.h / 2 + 6, 22, 10, 2), 0.6, PH.green),
      ];
      if (variant === 'leaking') layers.push(L('organic', blob([[k.w * 0.1, k.h * 0.2], [k.w * 0.35, k.h * 0.1], [k.w * 0.45, k.h * 0.4], [k.w * 0.15, k.h * 0.5]]), 0.55, PH.yellow));
      out.push(
        make({
          id: `swollen-${slug(k.name)}-${variant}`,
          name: `${k.name} (${variant})`,
          cat: 'battery',
          w: k.w * 1.12,
          h: k.h * 1.12,
          layers,
          facts: [
            { k: 'Condition', v: variant === 'leaking' ? 'Swollen, electrolyte leaking' : 'Swollen / deformed pouch' },
            { k: 'Installed', v: 'No · loose cell' },
          ],
          rule: 4,
          reason: `${k.name}: damaged lithium battery (fire risk)`,
        }),
      );
    }
  for (const size of [{ n: '14"', w: 200, h: 60, cells: 6 }, { n: '16"', w: 240, h: 66, cells: 9 }, { n: 'Workstation', w: 280, h: 70, cells: 12 }])
    for (const loose of [{ k: 'loose', c: PH.black }, { k: 'spare', c: PH.slate }]) {
      const cols = size.cells;
      const cells: string[] = [];
      for (let i = 0; i < cols; i++) cells.push(rect(-size.w / 2 + 8 + i * ((size.w - 16) / cols), -size.h / 2 + 8, (size.w - 16) / cols - 2, size.h - 16, 3));
      const over = size.cells >= 8;
      out.push(
        make({
          id: `laptop-battery-${slug(size.n)}-${loose.k}`,
          name: `Uninstalled ${size.n} Laptop Battery (${loose.k})`,
          cat: 'battery',
          w: size.w,
          h: size.h,
          layers: [L('inorganic', rect(-size.w / 2, -size.h / 2, size.w, size.h, 4), 0.45, loose.c), L('metal', join(...cells), 0.55, null), L('metal', join(...cells), 0.9, null, 1), L('metal', crect(0, -size.h / 2 + 3, 30, 5, 1), 1, PH.brass)],
          facts: [
            { k: 'Cells', v: `${size.cells} Li-ion` },
            { k: 'Energy', v: `≈ ${size.cells * 12} Wh` },
            { k: 'Installed', v: 'No · removed from laptop' },
          ],
          rule: over ? 4 : null,
          reason: over ? `Uninstalled laptop battery: ${size.cells} cells (≈${size.cells * 12} Wh, limit 100 Wh / 8 cells)` : null,
          ...(over ? {} : { decoy: 4 as const }),
        }),
      );
    }
  return out;
};

/* ───────────── electronics (legal, batteries installed) ───────────── */

const LAPTOP_STYLES = [
  { name: 'Aluminium', c: PH.lgrey, chassis: 'metal' as const },
  { name: 'Graphite', c: PH.slate, chassis: 'inorganic' as const },
  { name: 'White', c: PH.white, chassis: 'inorganic' as const },
];

const laptop = (inch: number, s: (typeof LAPTOP_STYLES)[number]): ItemDef => {
  const w = inch * 21;
  const h = inch * 14.5;
  const layers: Layer[] = [
    L(s.chassis, rect(-w / 2, -h / 2, w, h, 10), s.chassis === 'metal' ? 0.25 : 0.42, s.c),
    L('inorganic', rect(-w / 2 + 12, -h / 2 + 14, w - 24, h * 0.42, 4), 0.25, null),
    L('metal', rect(-w * 0.36, h * 0.05, w * 0.72, h * 0.36, 6), 0.62, null),
    L('metal', join(...Array.from({ length: Math.round(inch / 2) }, (_, i) => crect(-w * 0.3 + (i * w * 0.6) / Math.max(1, Math.round(inch / 2) - 1), h * 0.23, 2, h * 0.3))), 0.6, null),
    L('metal', rect(-w / 2 + 8, -h / 2 + 2, w - 16, 7, 3), 0.9, null),
    L('metal', join(crect(-w * 0.28, -h * 0.22, w * 0.3, h * 0.2, 3), circ(w * 0.18, -h * 0.2, 8)), 0.55, null),
    L('inorganic', join(...Array.from({ length: 5 }, (_, r) => crect(0, -h * 0.34 + r * h * 0.07, w * 0.78, 1.4))), 0.35, null),
  ];
  return make({
    id: `laptop-${slug(s.name)}-${inch}`,
    name: `${s.name} ${inch}" Laptop`,
    cat: 'electronics',
    w,
    h,
    layers,
    facts: [
      { k: 'Battery', v: 'Installed · 56 Wh' },
      { k: 'Size', v: `${cm(w)} × ${cm(h)}` },
    ],
    decoy: 4,
    occluder: true,
  });
};

const slab = (id: string, name: string, w: number, h: number, c: string, batt: number, cat: 'electronics' = 'electronics', occ = false): ItemDef =>
  make({
    id,
    name,
    cat,
    w,
    h,
    layers: [
      L('inorganic', rect(-w / 2, -h / 2, w, h, Math.min(w, h) * 0.12), 0.4, c),
      L('inorganic', rect(-w / 2 + 4, -h / 2 + 4, w - 8, h - 8, Math.min(w, h) * 0.08), 0.2, PH.black),
      L('metal', crect(0, h * 0.08, w * 0.7, h * 0.55, 4), 0.55, null),
      L('metal', join(crect(-w * 0.2, -h * 0.36, w * 0.36, h * 0.12, 2), circ(w * 0.3, -h * 0.4, 4)), 0.75, null),
    ],
    facts: [
      { k: 'Battery', v: `Installed · ${batt} Wh` },
      { k: 'Size', v: `${cm(w)} × ${cm(h)}` },
    ],
    decoy: 4,
    occluder: occ,
  });

const gadgets = (): ItemDef[] => {
  const out: ItemDef[] = [];
  for (const inch of [8, 10, 11, 13])
    for (const col of [{ name: 'Space Grey', c: PH.slate }, { name: 'Silver', c: PH.lgrey }])
      out.push(slab(`tablet-${slug(col.name)}-${inch}`, `${col.name} ${inch}" Tablet`, inch * 19, inch * 13.5, col.c, inch * 3, 'electronics', inch >= 10));
  for (const sz of [{ n: 'Compact', w: 66, h: 140 }, { n: 'Standard', w: 72, h: 150 }, { n: 'Max', w: 78, h: 162 }, { n: 'Fold', w: 76, h: 156 }])
    for (const col of [{ name: 'Black', c: PH.black }, { name: 'Blue', c: PH.blue }])
      out.push(slab(`phone-${slug(sz.n)}-${slug(col.name)}`, `${col.name} ${sz.n} Smartphone`, sz.w, sz.h, col.c, 15));
  for (const col of [{ name: 'Black', c: PH.black }, { name: 'Sand', c: PH.tan }])
    out.push(slab(`ereader-${slug(col.name)}`, `${col.name} E-Reader`, 116, 160, col.c, 6));
  // headphones
  for (const col of COLORWAYS.slice(0, 4))
    out.push(
      make({
        id: `headphones-${slug(col.name)}`,
        name: `${col.name} Over-Ear Headphones`,
        cat: 'electronics',
        w: 180,
        h: 170,
        layers: [
          L('inorganic', curve([[-70, 50], [-80, -40], [0, -80], [80, -40], [70, 50]]), 0.5, col.c, 10),
          L('metal', curve([[-70, 30], [-76, -36], [0, -72], [76, -36], [70, 30]]), 0.8, null, 2),
          L('organic', join(ell(-68, 52, 24, 32), ell(68, 52, 24, 32)), 0.4, PH.black),
          L('metal', join(circ(-68, 52, 13), circ(68, 52, 13)), 0.8, null),
          L('inorganic', join(ell(-68, 52, 26, 34), ell(68, 52, 26, 34)), 0.35, col.c),
        ],
        facts: [{ k: 'Battery', v: 'Installed · 2 Wh' }],
        decoy: 4,
      }),
    );
  for (const col of COLORWAYS.slice(2, 5))
    out.push(
      make({
        id: `earbuds-${slug(col.name)}`,
        name: `${col.name} Earbuds Case`,
        cat: 'electronics',
        w: 62,
        h: 50,
        layers: [L('inorganic', rect(-31, -25, 62, 50, 18), 0.5, col.c), L('metal', join(circ(-14, -4, 7), circ(14, -4, 7), crect(0, 14, 34, 8, 2)), 0.75, null)],
        facts: [{ k: 'Battery', v: 'Installed · 1.5 Wh' }],
        decoy: 4,
      }),
    );
  for (const [i, col] of COLORWAYS.slice(0, 4).entries()) {
    const loops: Pt[] = [];
    for (let t = 0; t < 24; t++) loops.push([Math.cos(t * 1.1) * (30 + (t % 4) * 4), Math.sin(t * 1.1) * (24 + (t % 3) * 4)]);
    out.push(
      make({
        id: `cable-${slug(col.name)}`,
        name: `${col.name} Coiled Charging Cable${i % 2 ? ' (braided)' : ''}`,
        cat: 'electronics',
        w: 110,
        h: 90,
        layers: [L('inorganic', curve(loops), 0.45, col.c, 3.2), L('metal', curve(loops), 0.6, null, 1), L('metal', join(crect(40, -30, 16, 8, 2), crect(-44, 32, 14, 7, 2)), 0.95, PH.chrome)],
        facts: [{ k: 'Type', v: 'USB-C cable, 1.5 m' }],
        decoy: 4,
      }),
    );
  }
  for (const [nm, w, h] of [['Wall Charger 20W', 44, 44], ['Laptop Charger 65W', 60, 60], ['Travel Adapter', 56, 70]] as const)
    out.push(
      make({
        id: slug(nm),
        name: nm,
        cat: 'electronics',
        w,
        h: h + 14,
        layers: [L('inorganic', rect(-w / 2, -h / 2 + 7, w, h, 8), 0.5, PH.white), L('metal', join(rect(-w * 0.3, -h * 0.2, w * 0.6, h * 0.5, 3), ...Array.from({ length: 3 }, (_, i) => crect(-w * 0.2 + i * w * 0.2, 0, 3, h * 0.4))), 0.6, null), L('metal', join(crect(-8, -h / 2 - 1, 4, 14), crect(8, -h / 2 - 1, 4, 14)), 1, PH.chrome)],
        facts: [{ k: 'Type', v: 'Charger (no battery)' }],
        decoy: 4,
      }),
    );
  for (const [nm, w, h, lens] of [['DSLR Camera', 140, 105, 34], ['Compact Camera', 100, 60, 18], ['Mirrorless Camera', 125, 80, 28], ['Instant Film Camera', 116, 120, 30], ['Action Camera', 62, 44, 12], ['Vintage Film Camera', 135, 85, 26]] as const)
    out.push(
      make({
        id: slug(nm),
        name: nm,
        cat: 'electronics',
        w,
        h,
        layers: [
          L('inorganic', rect(-w / 2, -h / 2 + h * 0.12, w, h * 0.88, 8), 0.45, PH.black),
          L('metal', join(rect(-w / 2 + 6, -h / 2 + h * 0.2, w * 0.28, h * 0.6, 4), rect(w * 0.22, -h / 2 + h * 0.18, w * 0.24, h * 0.14, 2)), 0.75, null),
          L('inorganic', circ(w * 0.08, h * 0.08, lens), 0.45, PH.slate),
          L('metal', join(circ(w * 0.08, h * 0.08, lens * 0.8), circ(w * 0.08, h * 0.08, lens * 0.5)), 0.6, null, 2),
          L('inorganic', circ(w * 0.08, h * 0.08, lens * 0.45), 0.5, PH.glass),
        ],
        facts: [{ k: 'Battery', v: 'Installed · 10 Wh' }],
        decoy: 4,
      }),
    );
  for (const [nm, len, dia] of [['Zoom Lens 70-200', 190, 80], ['Prime Lens 50mm', 60, 70], ['Wide Lens 16-35', 110, 82], ['Pancake Lens', 26, 64]] as const)
    out.push(
      make({
        id: slug(nm),
        name: nm,
        cat: 'electronics',
        w: len,
        h: dia,
        layers: [L('metal', rect(-len / 2, -dia / 2, len, dia, 8), 0.32, PH.black), L('inorganic', join(ell(-len / 2 + 6, 0, 6, dia / 2 - 4), ell(len / 2 - 6, 0, 6, dia / 2 - 4), ...[0.3, 0.6].map((f) => ell(-len / 2 + len * f, 0, 4, dia / 2 - 6))), 0.5, PH.glass), L('metal', join(crect(-len / 2 + 3, 0, 6, dia), crect(len * 0.1, 0, 10, dia + 2)), 0.85, null)],
        facts: [{ k: 'Type', v: 'Camera lens' }],
      }),
    );
  for (const [nm, w, h] of [['Handheld Game Console', 240, 100], ['Retro Handheld', 90, 140], ['Game Controller', 160, 110]] as const)
    out.push(
      make({
        id: slug(nm),
        name: nm,
        cat: 'electronics',
        w,
        h,
        layers: [L('inorganic', nm === 'Game Controller' ? blob([[-w / 2, -h * 0.2], [-w * 0.2, -h / 2], [w * 0.2, -h / 2], [w / 2, -h * 0.2], [w * 0.38, h / 2], [w * 0.15, h * 0.1], [-w * 0.15, h * 0.1], [-w * 0.38, h / 2]]) : rect(-w / 2, -h / 2, w, h, 14), 0.48, PH.grey), L('metal', crect(0, 0, w * 0.4, h * 0.4, 3), 0.6, null), L('inorganic', join(circ(-w * 0.32, 0, 9), circ(w * 0.32, -8, 5), circ(w * 0.36, 6, 5)), 0.5, PH.black)],
        facts: [{ k: 'Battery', v: 'Installed · 16 Wh' }],
        decoy: 4,
      }),
    );
  for (const col of [{ name: 'Black', c: PH.black }, { name: 'Pink', c: PH.pink }])
    out.push(
      make({
        id: `smartwatch-${slug(col.name)}`,
        name: `${col.name} Smartwatch`,
        cat: 'electronics',
        w: 44,
        h: 200,
        layers: [L('organic', rect(-12, -100, 24, 200, 10), 0.35, col.c), L('inorganic', rect(-22, -26, 44, 52, 10), 0.5, PH.black), L('metal', crect(0, 0, 30, 36, 6), 0.7, null), L('metal', join(crect(0, -92, 18, 4), crect(0, 92, 18, 4)), 0.9, PH.chrome)],
        facts: [{ k: 'Battery', v: 'Installed · 1 Wh' }],
      }),
    );
  for (const [nm, w, h] of [['Folding Keyboard', 250, 90], ['Wireless Mouse', 64, 110], ['USB-C Hub', 110, 34], ['Portable SSD', 74, 56], ['External Hard Drive', 82, 116], ['Mini Drone (battery installed)', 160, 160], ['Electric Toothbrush', 26, 240], ['Electric Shaver', 66, 160], ['Travel Hair Dryer', 210, 160], ['Curling Iron', 300, 40], ['Pocket Flashlight', 120, 26], ['Vape Pen', 120, 16], ['Bluetooth Speaker', 180, 70], ['Portable Fan', 110, 180]] as const) {
    const metalBits: string[] = [];
    if (nm.includes('Drone')) {
      for (const [x, y] of [[-55, -55], [55, -55], [-55, 55], [55, 55]] as const) metalBits.push(circ(x, y, 6));
      metalBits.push(crect(0, 0, 40, 30, 4));
    } else if (nm.includes('Curling')) {
      metalBits.push(rect(-150, -14, 190, 28, 14));
    } else if (nm.includes('Dryer')) {
      metalBits.push(join(circ(40, -10, 34), rect(-100, -18, 70, 36, 6)));
    } else {
      metalBits.push(crect(0, 0, w * 0.55, h * 0.45, 3));
    }
    const body = nm.includes('Drone')
      ? join(crect(0, 0, 50, 40, 8), ...[[-55, -55], [55, -55], [-55, 55], [55, 55]].map(([x, y]) => circ(x!, y!, 24)), line([[-55, -55], [55, 55]]), line([[55, -55], [-55, 55]]))
      : nm.includes('Dryer')
        ? join(circ(40, -10, 50), rect(-105, -24, 110, 48, 12), rect(-10, 10, 40, 70, 10))
        : rect(-w / 2, -h / 2, w, h, Math.min(w, h) * 0.3);
    out.push(
      make({
        id: slug(nm),
        name: nm,
        cat: 'electronics',
        w,
        h,
        layers: [L('inorganic', body, 0.45, nm.includes('Toothbrush') ? PH.white : PH.slate), L('metal', join(...metalBits), nm.includes('Curling') ? 0.65 : 0.55, null)],
        facts: [{ k: 'Battery', v: nm.includes('Dryer') || nm.includes('Curling') ? 'None (mains powered)' : 'Installed · under 20 Wh' }],
        decoy: 4,
      }),
    );
  }
  return out;
};

/* ───────────── tools (rule 4: longer than 17 cm) ───────────── */

const toolVerdict = (len: number, what: string, always = false) =>
  always || len > 170
    ? { rule: 4 as const, reason: always ? `${what}: power tools are prohibited` : `${what}: tool ${cm(len)} long (limit 17 cm)` }
    : { rule: null, reason: null, decoy: 4 as const };

const tools = (): ItemDef[] => {
  const out: ItemDef[] = [];
  const add = (id: string, name: string, len: number, h: number, layers: Layer[], always = false, kind = 'Tool') => {
    const v = toolVerdict(len, name, always);
    out.push(
      make({
        id,
        name,
        cat: 'tool',
        w: len,
        h,
        layers,
        facts: [
          { k: 'Length', v: cm(len) },
          { k: 'Type', v: kind },
        ],
        rule: v.rule,
        reason: v.reason,
        ...('decoy' in v ? { decoy: v.decoy } : {}),
      }),
    );
  };
  for (const len of [150, 180, 250, 300])
    for (const t of [
      { k: 'claw', n: 'Claw Hammer', handle: 'organic' as const, p: PH.wood },
      { k: 'ballpeen', n: 'Ball-Peen Hammer', handle: 'inorganic' as const, p: PH.black },
      { k: 'mallet', n: 'Rubber Mallet', handle: 'organic' as const, p: PH.lwood },
    ]) {
      const hd = len * 0.34;
      const x1 = len / 2 - hd * 0.35;
      const head =
        t.k === 'claw'
          ? join(rect(x1 - 10, -hd / 2, 22, hd * 0.55, 3), poly([[x1 - 8, hd * 0.05], [x1 + 4, hd * 0.05], [x1 - 6, hd / 2], [x1 - 14, hd * 0.48]]))
          : t.k === 'ballpeen'
            ? join(rect(x1 - 10, -hd / 2, 22, hd * 0.6, 3), ell(x1 + 1, hd * 0.25, 13, 12))
            : rect(x1 - 18, -hd / 2, 40, hd, 8);
      add(`hammer-${t.k}-${len}`, `${t.n} ${len} mm`, len, hd, [L(t.handle, rect(-len / 2, -7, len - hd * 0.3, 14, 6), 0.48, t.p), L(t.k === 'mallet' ? 'organic' : 'metal', head, t.k === 'mallet' ? 0.6 : 0.95, t.k === 'mallet' ? PH.black : PH.dsteel)], false, 'Hammer');
    }
  for (const len of [100, 150, 200, 250, 300])
    for (const fin of [{ n: 'Chrome', c: PH.chrome }, { n: 'Black Oxide', c: PH.black }]) {
      const hw = len * 0.22;
      add(`wrench-${slug(fin.n)}-${len}`, `${fin.n} Adjustable Wrench ${len} mm`, len, hw, [L('metal', join(rect(-len / 2, -len * 0.04, len * 0.8, len * 0.08, len * 0.04), poly([[len * 0.28, -hw / 2], [len / 2, -hw * 0.35], [len / 2, -hw * 0.05], [len * 0.38, -hw * 0.05], [len * 0.38, hw * 0.08], [len / 2, hw * 0.12], [len / 2, hw * 0.35], [len * 0.28, hw / 2]])), 0.9, fin.c), L('metal', circ(-len * 0.42, 0, len * 0.02), 0.2, null)], false, 'Wrench');
    }
  for (const len of [100, 140, 160, 190, 220])
    for (const tip of ['Flathead', 'Phillips']) {
      const hl = len * 0.45;
      add(`screwdriver-${slug(tip)}-${len}`, `${tip} Screwdriver ${len} mm`, len, 26, [L('inorganic', rect(-len / 2, -12, hl, 24, 9), 0.5, tip === 'Flathead' ? PH.yellow : PH.red), L('metal', join(rect(-len / 2 + hl - 8, -2.5, len - hl + 4, 5, 2), tip === 'Flathead' ? crect(len / 2 - 3, 0, 6, 7) : poly([[len / 2 - 8, -3], [len / 2, 0], [len / 2 - 8, 3]])), 0.9, PH.chrome)], false, 'Screwdriver');
    }
  for (const len of [120, 160, 200])
    for (const t of ['Needle-Nose', 'Slip-Joint']) {
      add(`pliers-${slug(t)}-${len}`, `${t} Pliers ${len} mm`, len, 46, [L('inorganic', join(poly([[-len / 2, -20], [0, -5], [0, 1], [-len / 2, -12]]), poly([[-len / 2, 20], [0, 5], [0, -1], [-len / 2, 12]])), 0.45, PH.red), L('metal', join(poly([[-len * 0.12, -6], [len / 2, t === 'Needle-Nose' ? -1.5 : -5], [len / 2, 0], [-len * 0.12, 1]]), poly([[-len * 0.12, 6], [len / 2, t === 'Needle-Nose' ? 1.5 : 5], [len / 2, 0], [-len * 0.12, -1]]), circ(0, 0, 5)), 0.9, PH.dsteel)], false, 'Pliers');
    }
  for (const len of [300, 450]) add(`crowbar-${len}`, `Crowbar ${len} mm`, len, 50, [L('metal', join(rect(-len / 2 + 30, -5, len - 60, 10, 5), curve([[-len / 2 + 30, 0], [-len / 2 + 6, -6], [-len / 2 + 8, -22], [-len / 2 + 20, -24]]), poly([[len / 2 - 30, -5], [len / 2, -12], [len / 2, -4], [len / 2 - 30, 5]])), 0.95, PH.red)], false, 'Pry bar');
  for (const col of [{ n: 'Yellow', c: PH.yellow }, { n: 'Teal', c: PH.teal }])
    add(`drill-cordless-${slug(col.n)}`, `${col.n} Cordless Drill`, 210, 200, [L('inorganic', join(rect(-100, -90, 170, 60, 14), rect(-40, -40, 50, 110, 10), rect(-60, 60, 90, 36, 8)), 0.5, col.c), L('metal', join(crect(-10, -60, 60, 36, 6), rect(70, -66, 35, 12, 3)), 0.9, null), L('metal', join(...Array.from({ length: 6 }, (_, i) => rect(-52 + i * 13, 64, 11, 28, 3))), 0.65, null)], true, 'Power drill (battery attached)');
  for (const len of [50, 66, 80])
    add(`tape-measure-${len}`, `Tape Measure ${len} mm`, len, len, [L('inorganic', rect(-len / 2, -len / 2, len, len, len * 0.25), 0.5, PH.yellow), L('metal', join(circ(0, 0, len * 0.38), circ(0, 0, len * 0.1)), 0.75, null), L('metal', join(...Array.from({ length: 5 }, (_, i) => circ(0, 0, len * 0.14 + i * len * 0.05))), 0.6, null, 1)], false, 'Tape measure');
  for (const n of ['Allen Key Set', 'Bike Multi-Key'])
    add(slug(n), n, 90, 40, [L('metal', join(...Array.from({ length: 6 }, (_, i) => rect(-45, -18 + i * 6, 70 - i * 5, 4, 2)), rect(20, -20, 8, 38, 2)), 0.9, PH.black)], false, 'Hex keys');
  add('socket-set-mini', 'Mini Socket Set', 160, 80, [L('inorganic', rect(-80, -40, 160, 80, 8), 0.4, PH.black), L('metal', join(...Array.from({ length: 8 }, (_, i) => circ(-60 + i * 17, -10, 5 + i * 0.4)), rect(-60, 18, 110, 10, 4)), 0.9, PH.chrome)], false, 'Socket set (sockets under 7 cm)');
  return out;
};

export const powerItems = (): ItemDef[] => [
  ...cross([2, 3, 4, 6, 8, 10, 12, 16, 20], [{ name: 'Blue', c: PH.blue }, { name: 'Clear', c: PH.glass }]).map(([n, w]) => loosePack(n, w)),
  ...cross([5000, 10000, 20000, 26800, 30000, 40000], [{ name: 'Black', c: PH.black }, { name: 'White', c: PH.white }]).map(([m, c]) => powerBank(m, c)),
  ...swollen(),
  ...cross([11, 13, 14, 15, 16, 17], LAPTOP_STYLES).map(([i, s]) => laptop(i, s)),
  ...gadgets(),
  ...tools(),
];
