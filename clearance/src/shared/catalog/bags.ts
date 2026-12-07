/** 100+ carry-on variants. Each is a layered X-ray shell plus the area items can sit in. */
import type { BagDef, BagKind, Layer } from '../types';
import { PH, L, crect, rect, ell, circ, line, join, curve, blob, slug, type Pt } from './shapes';

type Col = { name: string; c: string };
const COLS: readonly Col[] = [
  { name: 'Graphite', c: PH.slate },
  { name: 'Navy', c: PH.navy },
  { name: 'Crimson', c: PH.red },
  { name: 'Olive', c: PH.olive },
];

const dashed = (x1: number, y1: number, x2: number, y2: number, seg = 6): string => {
  const len = Math.hypot(x2 - x1, y2 - y1);
  const n = Math.max(1, Math.floor(len / (seg * 2)));
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    const t0 = (i * 2 * seg) / len;
    const t1 = Math.min(1, ((i * 2 + 1) * seg) / len);
    out.push(line([[x1 + (x2 - x1) * t0, y1 + (y2 - y1) * t0], [x1 + (x2 - x1) * t1, y1 + (y2 - y1) * t1]]));
  }
  return join(...out);
};

/** Zipper track around a rounded rectangle (as a chain of short metal teeth). */
const zipRect = (x: number, y: number, w: number, h: number): string => join(dashed(x, y, x + w, y, 3), dashed(x + w, y, x + w, y + h, 3), dashed(x + w, y + h, x, y + h, 3), dashed(x, y + h, x, y, 3));

const bag = (kind: BagKind, name: string, w: number, h: number, layers: Layer[], inset: [number, number, number, number] = [26, 26, 26, 26]): BagDef => ({
  id: `${kind}-${slug(name)}`,
  name,
  kind,
  w,
  h,
  layers,
  inner: { x: -w / 2 + inset[3], y: -h / 2 + inset[0], w: w - inset[1] - inset[3], h: h - inset[0] - inset[2] },
});

const hardshell = (): BagDef[] => {
  const out: BagDef[] = [];
  for (const col of COLS)
    for (const ribs of [0, 4, 7]) {
      const w = 560;
      const h = 345;
      const x = -w / 2;
      const y = -h / 2;
      const ribLines = join(...Array.from({ length: ribs }, (_, i) => line([[x + 40, y + ((i + 1) * h) / (ribs + 1)], [x + w - 40, y + ((i + 1) * h) / (ribs + 1)]])));
      out.push(
        bag('hardshell', `${col.name} Hard-Shell Spinner${ribs ? `, ${ribs}-rib` : ', smooth'}`, w, h, [
          L('inorganic', rect(x, y, w, h, 34), 0.13, col.c),
          L('inorganic', rect(x, y, w, h, 34), 0.5, null, 3),
          L('inorganic', ribLines, 0.28, null, 3),
          L('metal', zipRect(x + 10, y + 10, w - 20, h - 20), 0.55, null, 2),
          L('metal', join(line([[x + 22, y + 60], [x + 22, y + h - 60]]), line([[x + 46, y + 60], [x + 46, y + h - 60]])), 0.8, null, 4),
          L('metal', crect(x + 34, y + 54, 40, 12, 4), 0.75, null),
          L('metal', join(circ(x + 18, y + 18, 13), circ(x + 18, y + h - 18, 13), circ(x + w - 18, y + 18, 13), circ(x + w - 18, y + h - 18, 13)), 0.85, null),
          L('organic', join(line([[x + w * 0.45, y + 18], [x + w * 0.45, y + h - 18]]), line([[x + w * 0.62, y + 18], [x + w * 0.62, y + h - 18]])), 0.15, null, 10),
          L('metal', join(crect(x + w * 0.45, y + h / 2, 22, 16, 3), crect(x + w * 0.62, y + h / 2, 22, 16, 3)), 0.7, null),
          L('inorganic', crect(x + w / 2, y + 6, 120, 14, 6), 0.45, null),
        ], [30, 30, 30, 66]),
      );
    }
  return out;
};

const softside = (): BagDef[] => {
  const out: BagDef[] = [];
  for (const col of COLS)
    for (const pockets of [1, 2, 3]) {
      const w = 555;
      const h = 340;
      const x = -w / 2;
      const y = -h / 2;
      const pk = join(...Array.from({ length: pockets }, (_, i) => rect(x + 90 + i * ((w - 120) / pockets), y + h * 0.55, (w - 140) / pockets, h * 0.38, 12)));
      out.push(
        bag('softside', `${col.name} Soft-Side Rollaboard, ${pockets} front pocket${pockets > 1 ? 's' : ''}`, w, h, [
          L('organic', rect(x, y, w, h, 24), 0.17, col.c),
          L('organic', rect(x, y, w, h, 24), 0.45, null, 6),
          L('organic', pk, 0.12, null),
          L('metal', join(zipRect(x + 14, y + 14, w - 28, h - 28), ...Array.from({ length: pockets }, (_, i) => dashed(x + 92 + i * ((w - 120) / pockets), y + h * 0.56, x + 88 + (i + 1) * ((w - 120) / pockets) - 20, y + h * 0.56, 3))), 0.55, null, 2),
          L('metal', join(line([[x + 24, y + 30], [x + 24, y + h - 30]]), line([[x + 50, y + 30], [x + 50, y + h - 30]]), line([[x + 24, y + 30], [x + w - 24, y + 30]])), 0.75, null, 4),
          L('metal', join(circ(x + 22, y + 22, 15), circ(x + 22, y + h - 22, 15)), 0.85, null),
          L('inorganic', join(crect(x + w / 2, y + 4, 130, 16, 7), crect(x + w - 6, y + h / 2, 14, 90, 6)), 0.4, null),
        ], [30, 30, 30, 64]),
      );
    }
  return out;
};

const backpack = (): BagDef[] => {
  const out: BagDef[] = [];
  for (const col of COLS)
    for (const style of ['Daypack', 'Laptop Backpack', 'Hiking Pack']) {
      const w = 520;
      const h = 345;
      const x = -w / 2;
      const y = -h / 2;
      const shell = blob([[x + 30, y + 40], [x + w * 0.5, y + 6], [x + w - 30, y + 40], [x + w - 10, y + h / 2], [x + w - 30, y + h - 20], [x + w / 2, y + h - 8], [x + 30, y + h - 20], [x + 10, y + h / 2]]);
      const layers: Layer[] = [
        L('organic', shell, 0.16, col.c),
        L('organic', shell, 0.45, null, 5),
        L('organic', join(curve([[x + 60, y + 30], [x + 40, y + h * 0.5], [x + 70, y + h - 30]]), curve([[x + w - 60, y + 30], [x + w - 40, y + h * 0.5], [x + w - 70, y + h - 30]])), 0.2, null, 18),
        L('metal', join(curve([[x + 70, y + 60], [x + w / 2, y + 26], [x + w - 70, y + 60]]), dashed(x + 90, y + h * 0.62, x + w - 90, y + h * 0.62, 3)), 0.55, null, 2),
        L('inorganic', join(crect(x + 60, y + h - 40, 30, 18, 4), crect(x + w - 60, y + h - 40, 30, 18, 4), crect(x + w / 2, y + 14, 60, 12, 5)), 0.55, null),
      ];
      if (style === 'Laptop Backpack') layers.push(L('inorganic', rect(x + 60, y + 50, w - 120, h * 0.55, 14), 0.14, null));
      if (style === 'Hiking Pack') layers.push(L('metal', join(line([[x + w * 0.35, y + 30], [x + w * 0.35, y + h - 20]]), line([[x + w * 0.65, y + 30], [x + w * 0.65, y + h - 20]])), 0.55, null, 3), L('inorganic', join(crect(x + w / 2, y + h * 0.4, w * 0.8, 10, 4)), 0.35, null));
      out.push(bag('backpack', `${col.name} ${style}`, w, h, layers, [40, 36, 30, 36]));
    }
  return out;
};

const duffel = (): BagDef[] => {
  const out: BagDef[] = [];
  for (const col of COLS)
    for (const style of ['Barrel Duffel', 'Weekender', 'Gym Duffel']) {
      const w = 565;
      const h = style === 'Barrel Duffel' ? 300 : 325;
      const x = -w / 2;
      const y = -h / 2;
      const shell = style === 'Barrel Duffel' ? rect(x, y, w, h, h * 0.45) : rect(x, y, w, h, 40);
      out.push(
        bag('duffel', `${col.name} ${style}`, w, h, [
          L(style === 'Weekender' ? 'organic' : 'organic', shell, style === 'Weekender' ? 0.22 : 0.15, style === 'Weekender' ? PH.leather : col.c),
          L('organic', shell, 0.45, null, 5),
          L('organic', join(curve([[x + w * 0.3, y + 6], [x + w * 0.4, y - 4], [x + w * 0.6, y - 4], [x + w * 0.7, y + 6]]), line([[x + 20, y + h / 2], [x + w - 20, y + h / 2]])), 0.22, null, 14),
          L('metal', join(dashed(x + 30, y + 22, x + w - 30, y + 22, 3)), 0.6, null, 2),
          L('metal', join(ell(x + 14, y + h / 2, 10, 14), ell(x + w - 14, y + h / 2, 10, 14), crect(x + w * 0.3, y + 10, 16, 14, 3), crect(x + w * 0.7, y + 10, 16, 14, 3)), 0.85, null, 3),
          L('inorganic', join(crect(x + w * 0.2, y + h - 10, 40, 10, 4), crect(x + w * 0.8, y + h - 10, 40, 10, 4)), 0.4, null),
        ], [34, 34, 28, 34]),
      );
    }
  return out;
};

const briefcase = (): BagDef[] => {
  const out: BagDef[] = [];
  const mats = [
    { name: 'Leather', m: 'organic' as const, a: 0.24, c: PH.leather },
    { name: 'Aluminium', m: 'metal' as const, a: 0.12, c: PH.chrome },
    { name: 'Ballistic Nylon', m: 'organic' as const, a: 0.16, c: PH.black },
  ];
  for (const mat of mats)
    for (const lock of ['Combination', 'Latch'])
      for (const finish of ['Classic', 'Slim']) {
        const w = 540;
        const h = finish === 'Slim' ? 320 : 345;
        const x = -w / 2;
        const y = -h / 2;
        out.push(
          bag('briefcase', `${mat.name} ${finish} Briefcase (${lock.toLowerCase()} locks)`, w, h, [
            L(mat.m, rect(x, y + 20, w, h - 20, 14), mat.a, mat.c),
            L(mat.m, rect(x, y + 20, w, h - 20, 14), mat.m === 'metal' ? 0.65 : 0.5, null, mat.m === 'metal' ? 5 : 4),
            L('metal', join(lock === 'Combination' ? join(crect(x + w * 0.25, y + 30, 50, 18, 3), crect(x + w * 0.75, y + 30, 50, 18, 3)) : join(crect(x + w * 0.22, y + 28, 30, 22, 3), crect(x + w * 0.78, y + 28, 30, 22, 3)), curve([[x + w * 0.4, y + 22], [x + w * 0.42, y], [x + w * 0.58, y], [x + w * 0.6, y + 22]])), 0.85, null, 3),
            L('metal', join(line([[x + 12, y + 40], [x + w - 12, y + 40]]), circ(x + 16, y + h - 14, 7), circ(x + w - 16, y + h - 14, 7)), 0.6, null, 2),
            L('organic', join(rect(x + 30, y + 60, w * 0.35, h * 0.45, 8), rect(x + w * 0.55, y + 60, w * 0.38, h * 0.3, 8)), 0.08, null),
          ], [56, 26, 22, 26]),
        );
      }
  return out;
};

const messenger = (): BagDef[] => {
  const out: BagDef[] = [];
  for (const col of COLS)
    for (const flap of ['Buckle', 'Magnetic', 'Velcro']) {
      const w = 545;
      const h = 330;
      const x = -w / 2;
      const y = -h / 2;
      const layers: Layer[] = [
        L('organic', rect(x, y, w, h, 18), 0.16, col.c),
        L('organic', join(rect(x, y, w, h * 0.62, 18), line([[x - 6, y + 20], [x + w + 6, y + 20]])), 0.16, null),
        L('organic', rect(x, y, w, h, 18), 0.42, null, 4),
        L('organic', curve([[x - 10, y + 30], [x + w * 0.5, y - 30], [x + w + 10, y + 30]]), 0.25, null, 16),
      ];
      if (flap === 'Buckle') layers.push(L('metal', join(rect(x + w * 0.3, y + h * 0.56, 34, 26, 3), rect(x + w * 0.66, y + h * 0.56, 34, 26, 3)), 0.85, null, 3));
      if (flap === 'Magnetic') layers.push(L('metal', join(circ(x + w * 0.35, y + h * 0.6, 10), circ(x + w * 0.65, y + h * 0.6, 10)), 0.95, null));
      if (flap === 'Velcro') layers.push(L('inorganic', join(rect(x + w * 0.25, y + h * 0.55, 80, 18, 3), rect(x + w * 0.6, y + h * 0.55, 80, 18, 3)), 0.4, null));
      layers.push(L('metal', join(ell(x + 8, y + 26, 9, 12), ell(x + w - 8, y + 26, 9, 12)), 0.85, null, 3));
      out.push(bag('messenger', `${col.name} Messenger Bag (${flap.toLowerCase()} flap)`, w, h, layers, [34, 26, 26, 26]));
    }
  return out;
};

const tote = (): BagDef[] => {
  const out: BagDef[] = [];
  const mats = [
    { name: 'Canvas', a: 0.16 },
    { name: 'Leather', a: 0.24 },
    { name: 'Nylon', a: 0.12 },
  ];
  for (const col of COLS)
    for (const mat of mats) {
      const w = 535;
      const h = 335;
      const x = -w / 2;
      const y = -h / 2;
      const shell: Pt[] = [[x + 20, y + 30], [x + w - 20, y + 30], [x + w, y + h], [x, y + h]];
      out.push(
        bag('tote', `${col.name} ${mat.name} Tote`, w, h, [
          L('organic', join(blob(shell)), mat.a, mat.name === 'Leather' ? PH.tan : col.c),
          L('organic', blob(shell), 0.42, null, 4),
          L('organic', join(curve([[x + w * 0.25, y + 34], [x + w * 0.3, y - 6], [x + w * 0.42, y - 6], [x + w * 0.45, y + 34]]), curve([[x + w * 0.55, y + 34], [x + w * 0.58, y - 6], [x + w * 0.7, y - 6], [x + w * 0.75, y + 34]])), 0.3, null, 10),
          L('metal', join(circ(x + w * 0.25, y + 36, 6), circ(x + w * 0.45, y + 36, 6), circ(x + w * 0.55, y + 36, 6), circ(x + w * 0.75, y + 36, 6)), 0.85, null),
          L('organic', rect(x + w * 0.62, y + h * 0.35, w * 0.25, h * 0.3, 8), 0.1, null),
        ], [50, 30, 22, 30]),
      );
    }
  return out;
};

const camera = (): BagDef[] => {
  const out: BagDef[] = [];
  for (const col of COLS.slice(0, 3))
    for (const div of [2, 3, 4]) {
      const w = 530;
      const h = 330;
      const x = -w / 2;
      const y = -h / 2;
      out.push(
        bag('camera', `${col.name} Camera Bag, ${div} dividers`, w, h, [
          L('organic', rect(x, y, w, h, 22), 0.18, col.c),
          L('inorganic', rect(x + 12, y + 12, w - 24, h - 24, 14), 0.12, null),
          L('inorganic', join(...Array.from({ length: div }, (_, i) => line([[x + ((i + 1) * w) / (div + 1), y + 20], [x + ((i + 1) * w) / (div + 1), y + h - 20]]))), 0.35, null, 10),
          L('metal', zipRect(x + 8, y + 8, w - 16, h - 16), 0.55, null, 2),
          L('metal', join(ell(x + 6, y + h / 2, 8, 14), ell(x + w - 6, y + h / 2, 8, 14)), 0.85, null, 3),
        ]),
      );
    }
  return out;
};

const sleeve = (): BagDef[] => {
  const out: BagDef[] = [];
  for (const col of [...COLS, { name: 'Felt Grey', c: PH.lgrey }].slice(0, 4))
    for (const close of ['Zip', 'Magnetic']) {
      const w = 520;
      const h = 340;
      const x = -w / 2;
      const y = -h / 2;
      out.push(
        bag('sleeve', `${col.name} Laptop Sleeve & Organizer (${close.toLowerCase()})`, w, h, [
          L('inorganic', rect(x, y, w, h, 20), 0.12, col.c),
          L('organic', rect(x + 8, y + 8, w - 16, h - 16, 16), 0.1, null),
          L('inorganic', rect(x, y, w, h, 20), 0.4, null, 4),
          L('metal', close === 'Zip' ? zipRect(x + 10, y + 10, w - 20, h - 20) : join(circ(x + w * 0.3, y + 16, 8), circ(x + w * 0.7, y + 16, 8)), close === 'Zip' ? 0.55 : 0.95, null, close === 'Zip' ? 2 : undefined),
        ]),
      );
    }
  return out;
};

const handbag = (): BagDef[] => {
  const out: BagDef[] = [];
  for (const col of [...COLS.slice(1), { name: 'Blush', c: PH.pink }])
    for (const strap of ['Chain', 'Leather', 'Beaded']) {
      const w = 520;
      const h = 330;
      const x = -w / 2;
      const y = -h / 2;
      const shell = blob([[x + 30, y + 50], [x + w - 30, y + 50], [x + w - 6, y + h - 30], [x + w / 2, y + h], [x + 6, y + h - 30]]);
      const strapPath = curve([[x + 50, y + 54], [x + w * 0.25, y - 6], [x + w * 0.75, y - 6], [x + w - 50, y + 54]]);
      out.push(
        bag('handbag', `${col.name} Handbag (${strap.toLowerCase()} strap)`, w, h, [
          L('organic', shell, 0.2, col.c),
          L('organic', shell, 0.45, null, 4),
          strap === 'Chain' ? L('metal', strapPath, 0.85, null, 5) : strap === 'Beaded' ? L('inorganic', strapPath, 0.55, null, 7) : L('organic', strapPath, 0.35, null, 12),
          L('metal', join(crect(x + w / 2, y + 60, 40, 18, 4), circ(x + 50, y + 54, 8), circ(x + w - 50, y + 54, 8), dashed(x + 40, y + 56, x + w - 40, y + 56, 3)), 0.8, null, 2),
        ], [70, 34, 28, 34]),
      );
    }
  return out;
};

const bins = (): BagDef[] => {
  const out: BagDef[] = [];
  for (const [nm, c] of [['Grey', PH.grey], ['Blue', PH.blue], ['Black', PH.black], ['White', PH.white]] as const) {
    out.push(bag('bin', `${nm} Bin, loose items`, 570, 350, [L('inorganic', rect(-285, -175, 570, 350, 26), 0.06, c), L('inorganic', rect(-268, -158, 536, 316, 18), 0.18, null, 3)], [26, 26, 26, 26]));
    out.push(
      bag('toiletry', `${nm} Bin with clear liquids bag`, 570, 350, [
        L('inorganic', rect(-285, -175, 570, 350, 26), 0.06, c),
        L('inorganic', rect(-268, -158, 536, 316, 18), 0.18, null, 3),
        L('inorganic', rect(-255, -150, 230, 190, 10), 0.08, PH.glass),
        L('inorganic', line([[-255, -136], [-25, -136]]), 0.45, null, 4),
      ]),
    );
  }
  return out;
};

export const allBags = (): BagDef[] => [
  ...hardshell(),
  ...softside(),
  ...backpack(),
  ...duffel(),
  ...briefcase(),
  ...messenger(),
  ...tote(),
  ...camera(),
  ...sleeve(),
  ...handbag(),
  ...bins(),
];
