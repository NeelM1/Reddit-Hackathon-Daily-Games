/** Everyday legal clutter: clothing, shoes, books, food, toiletries and miscellany. */
import type { Category, Fact, ItemDef, Layer } from '../types';
import { PH, L, make, crect, rect, ell, circ, poly, line, join, curve, blob, zigzag, ring, slug, COLORWAYS, type Pt } from './shapes';

const C4 = COLORWAYS.slice(0, 4);
const C3 = COLORWAYS.slice(3, 6);

const item = (id: string, name: string, cat: Category, w: number, h: number, layers: Layer[], facts: Fact[] = [], occluder = false): ItemDef =>
  make({ id, name, cat, w, h, layers, facts, occluder });



/* ───────────── clothing ───────────── */

const foldLines = (w: number, h: number, n: number): string =>
  join(...Array.from({ length: n }, (_, i) => line([[-w / 2 + 6, -h / 2 + ((i + 1) * h) / (n + 1)], [w / 2 - 6, -h / 2 + ((i + 1) * h) / (n + 1) + 2]])));

const GARMENTS: readonly { n: string; w: number; h: number; folds: number; a: number; metal?: (w: number, h: number) => string; plastic?: (w: number, h: number) => string }[] = [
  { n: 'Folded T-Shirt', w: 230, h: 170, folds: 2, a: 0.22 },
  { n: 'Folded Jeans', w: 260, h: 190, folds: 3, a: 0.32, metal: (w, h) => join(circ(-w * 0.3, -h * 0.3, 5), ...[0, 1, 2, 3].map((i) => circ(-w * 0.4 + i * w * 0.25, -h * 0.38, 2)), crect(-w * 0.3, -h * 0.12, 4, h * 0.3)) },
  { n: 'Knit Sweater', w: 250, h: 190, folds: 3, a: 0.34 },
  { n: 'Zip Hoodie', w: 260, h: 200, folds: 2, a: 0.32, metal: (_w, h) => join(crect(0, 0, 4, h * 0.85), circ(0, -h * 0.42, 4)) },
  { n: 'Pair of Socks', w: 110, h: 70, folds: 1, a: 0.3 },
  { n: 'Underwear', w: 120, h: 90, folds: 1, a: 0.2 },
  { n: 'Wool Scarf', w: 300, h: 80, folds: 4, a: 0.3 },
  { n: 'Puffer Jacket', w: 290, h: 220, folds: 4, a: 0.36, metal: (w, h) => join(crect(0, 0, 4, h * 0.9), crect(-w * 0.3, h * 0.1, 3, h * 0.3), crect(w * 0.3, h * 0.1, 3, h * 0.3)) },
  { n: 'Shorts', w: 200, h: 150, folds: 2, a: 0.26, metal: (w, h) => circ(-w * 0.25, -h * 0.3, 4) },
  { n: 'Dress Shirt', w: 240, h: 180, folds: 2, a: 0.22, plastic: (_w, h) => join(...[0, 1, 2, 3, 4].map((i) => circ(0, -h * 0.4 + i * h * 0.19, 3.5))) },
  { n: 'Leggings', w: 220, h: 120, folds: 3, a: 0.24 },
  { n: 'Pajama Set', w: 250, h: 180, folds: 3, a: 0.28, plastic: (_w, h) => join(...[0, 1, 2].map((i) => circ(0, -h * 0.3 + i * h * 0.22, 3.5))) },
  { n: 'Swimsuit', w: 150, h: 110, folds: 1, a: 0.22, metal: (w) => join(circ(-w * 0.3, 0, 4), circ(w * 0.3, 0, 4)) },
  { n: 'Rain Jacket', w: 270, h: 200, folds: 3, a: 0.3, metal: (_w, h) => crect(0, 0, 3, h * 0.9), plastic: (w, h) => rect(-w / 2 + 4, -h / 2 + 4, w - 8, h - 8, 10) },
  { n: 'Beanie', w: 160, h: 120, folds: 2, a: 0.34 },
  { n: 'Baseball Cap', w: 190, h: 150, folds: 0, a: 0.3, plastic: (w, h) => ell(0, h * 0.25, w * 0.45, h * 0.22), metal: (_w, h) => crect(0, -h * 0.35, 18, 5, 2) },
];

const clothing = (): ItemDef[] => {
  const out: ItemDef[] = [];
  for (const g of GARMENTS)
    for (const col of C4) {
      const shape = g.n === 'Baseball Cap' ? ell(0, -g.h * 0.1, g.w * 0.4, g.h * 0.38) : rect(-g.w / 2, -g.h / 2, g.w, g.h, 18);
      const layers: Layer[] = [L('organic', shape, g.a, col.c)];
      if (g.folds) layers.push(L('organic', foldLines(g.w, g.h, g.folds), g.a + 0.15, null, 2.4));
      if (g.plastic) layers.push(L('inorganic', g.plastic(g.w, g.h), 0.3, g.n === 'Rain Jacket' ? null : PH.white));
      if (g.metal) layers.push(L('metal', g.metal(g.w, g.h), 0.75, PH.chrome));
      out.push(item(`cloth-${slug(g.n)}-${slug(col.name)}`, `${col.name} ${g.n}`, 'clothing', g.w, g.h, layers, [{ k: 'Material', v: g.n === 'Rain Jacket' ? 'Nylon / polyester' : 'Cotton / fabric' }]));
    }
  for (const col of [{ name: 'Brown', c: PH.leather }, { name: 'Black', c: PH.black }, { name: 'Tan', c: PH.tan }, { name: 'Navy', c: PH.navy }])
    for (const buckle of ['Square', 'Western']) {
      const pts: Pt[] = [];
      for (let i = 0; i <= 20; i++) pts.push([Math.cos((i / 20) * Math.PI * 3.6) * (70 - i * 2.2), Math.sin((i / 20) * Math.PI * 3.6) * (60 - i * 2)]);
      out.push(
        item(`belt-${slug(col.name)}-${slug(buckle)}`, `${col.name} Belt (${buckle.toLowerCase()} buckle)`, 'clothing', 150, 130, [L('organic', curve(pts), 0.45, col.c, 12), L('metal', buckle === 'Square' ? rect(56, -16, 30, 32, 3) : ell(70, 0, 20, 15), 0.95, PH.chrome), L('metal', buckle === 'Square' ? rect(60, -12, 22, 24, 2) : ell(70, 0, 12, 8), 0.4, null)], [{ k: 'Buckle', v: 'Metal' }]),
      );
    }
  return out;
};

/* ───────────── footwear ───────────── */

const solePts = (len: number, wid: number, side: 1 | -1): Pt[] => [
  [-len / 2, 0],
  [-len * 0.42, -wid * 0.42 * side],
  [-len * 0.1, -wid * 0.5 * side],
  [len * 0.25, -wid * 0.36 * side],
  [len * 0.47, -wid * 0.22 * side],
  [len * 0.47, wid * 0.2 * side],
  [len * 0.2, wid * 0.38 * side],
  [-len * 0.15, wid * 0.42 * side],
  [-len * 0.45, wid * 0.3 * side],
];

const footwear = (): ItemDef[] => {
  const out: ItemDef[] = [];
  const kinds = [
    { n: 'Sneakers', len: 280, wid: 105, upper: 'organic' as const, ua: 0.35, sole: 0.42, metal: 'eyelets' },
    { n: 'Leather Dress Shoes', len: 290, wid: 100, upper: 'organic' as const, ua: 0.45, sole: 0.5, metal: 'shank' },
    { n: 'Hiking Boots', len: 300, wid: 115, upper: 'organic' as const, ua: 0.5, sole: 0.55, metal: 'hooks' },
    { n: 'Sandals', len: 260, wid: 100, upper: 'organic' as const, ua: 0.25, sole: 0.38, metal: 'buckle' },
    { n: 'High Heels', len: 240, wid: 80, upper: 'organic' as const, ua: 0.35, sole: 0.4, metal: 'heel' },
    { n: 'Flip-Flops', len: 260, wid: 100, upper: 'inorganic' as const, ua: 0.2, sole: 0.35, metal: '' },
    { n: 'House Slippers', len: 260, wid: 110, upper: 'organic' as const, ua: 0.3, sole: 0.3, metal: '' },
  ];
  for (const k of kinds)
    for (const col of C3) {
      const top = poly(solePts(k.len, k.wid, 1).map(([x, y]): Pt => [x, y - k.wid * 0.55]));
      const bot = poly(solePts(k.len, k.wid, -1).map(([x, y]): Pt => [x, y + k.wid * 0.55]));
      const layers: Layer[] = [L('inorganic', join(top, bot), k.sole, PH.black), L(k.upper, join(top, bot), k.ua, col.c)];
      const m: string[] = [];
      for (const s of [-1, 1]) {
        const yo = s * k.wid * 0.55;
        if (k.metal === 'eyelets' || k.metal === 'hooks') for (let i = 0; i < 5; i++) m.push(circ(-k.len * 0.05 + i * 16, yo - 10 * s, 2), circ(-k.len * 0.05 + i * 16, yo + 10 * s, 2));
        if (k.metal === 'shank' || k.metal === 'hooks') m.push(crect(-k.len * 0.15, yo, k.len * 0.35, 6, 2));
        if (k.metal === 'heel') m.push(crect(-k.len * 0.38, yo, 26, 8, 2), crect(-k.len * 0.1, yo, k.len * 0.3, 4, 1));
        if (k.metal === 'buckle') m.push(rect(-k.len * 0.05, yo - 20 * s - 6, 12, 12, 2));
      }
      if (m.length) layers.push(L('metal', join(...m), 0.85, PH.chrome));
      out.push(item(`shoes-${slug(k.n)}-${slug(col.name)}`, `${col.name} ${k.n} (pair)`, 'footwear', k.len, k.wid * 2.1, layers, [{ k: 'Size', v: `EU ${36 + Math.round(k.len / 30)}` }]));
    }
  return out;
};

/* ───────────── books ───────────── */

const reading = (): ItemDef[] => {
  const out: ItemDef[] = [];
  const kinds = [
    { n: 'Paperback Novel', w: 110, h: 178, a: 0.42, spiral: false, occ: false },
    { n: 'Hardcover Book', w: 160, h: 240, a: 0.55, spiral: false, occ: true },
    { n: 'Spiral Notebook', w: 150, h: 210, a: 0.35, spiral: true, occ: false },
    { n: 'Glossy Magazine', w: 210, h: 275, a: 0.32, spiral: false, occ: true },
    { n: 'Comic Book', w: 170, h: 260, a: 0.25, spiral: false, occ: false },
    { n: 'Pocket Journal', w: 90, h: 140, a: 0.4, spiral: false, occ: false },
    { n: 'Sketchbook', w: 210, h: 210, a: 0.42, spiral: true, occ: true },
    { n: 'Road Atlas', w: 230, h: 300, a: 0.45, spiral: false, occ: true },
  ];
  for (const k of kinds)
    for (const col of C3) {
      const layers: Layer[] = [L('organic', rect(-k.w / 2, -k.h / 2, k.w, k.h, 3), k.a, col.c), L('organic', rect(-k.w / 2 + 6, -k.h / 2 + 4, k.w - 10, k.h - 8, 2), 0.12, PH.paper)];
      if (k.spiral) layers.push(L('metal', join(...Array.from({ length: Math.round(k.h / 9) }, (_, i) => ell(-k.w / 2 + 2, -k.h / 2 + 6 + i * 9, 5, 3))), 0.85, PH.chrome, 1.4));
      if (k.n === 'Hardcover Book') layers.push(L('inorganic', rect(-k.w / 2, -k.h / 2, 14, k.h, 3), 0.3, null));
      out.push(item(`book-${slug(k.n)}-${slug(col.name)}`, `${col.name} ${k.n}`, 'reading', k.w, k.h, layers, [{ k: 'Pages', v: `${Math.round(k.a * 600)}` }], k.occ));
    }
  return out;
};

/* ───────────── food (solid) ───────────── */

const food = (): ItemDef[] => {
  const out: ItemDef[] = [];
  const add = (n: string, w: number, h: number, layers: Layer[], note = 'Solid food') => out.push(item(`food-${slug(n)}`, n, 'food', w, h, layers, [{ k: 'Contents', v: note }]));
  for (const v of ['Ham', 'Veggie']) add(`${v} Sandwich`, 130, 120, [L('inorganic', poly([[-65, -60], [65, -60], [-65, 60]]), 0.15, PH.glass), L('organic', poly([[-60, -54], [56, -54], [-60, 54]]), 0.55, PH.cream), L('organic', poly([[-56, -40], [36, -40], [-56, 40]]), 0.35, v === 'Ham' ? PH.pink : PH.green)]);
  for (const [n, c] of [['Red Apple', PH.red], ['Green Apple', PH.green]] as const) add(n, 80, 84, [L('organic', blob([[-38, -20], [0, -34], [38, -20], [34, 26], [0, 40], [-34, 26]]), 0.62, c), L('organic', line([[0, -34], [4, -44]]), 0.5, PH.brown, 3)]);
  for (const [n, len] of [['Banana', 190], ['Banana Bunch', 210]] as const) add(n, len, n === 'Banana' ? 60 : 110, [L('organic', join(curve([[-len / 2, 10], [-len / 4, -14], [len / 4, -14], [len / 2, 6]]), n === 'Banana' ? '' : curve([[-len / 2, 40], [-len / 4, 16], [len / 4, 16], [len / 2, 36]])), 0.55, PH.yellow, 26)]);
  for (const [n, c] of [['Orange', PH.orange], ['Grapefruit', PH.pink]] as const) add(n, n === 'Orange' ? 76 : 100, n === 'Orange' ? 76 : 100, [L('organic', circ(0, 0, n === 'Orange' ? 38 : 50), 0.6, c), L('organic', join(...ring(0, 0, n === 'Orange' ? 20 : 26, 8).map(([x, y]) => line([[0, 0], [x, y]]))), 0.3, null, 1.2)]);
  for (const [n, c] of [['Granola Bar', PH.tan], ['Protein Bar', PH.brown]] as const) add(n, 130, 40, [L('inorganic', rect(-65, -20, 130, 40, 3), 0.25, PH.green), L('metal', rect(-65, -20, 130, 40, 3), 0.12, null), L('organic', rect(-58, -15, 116, 30, 6), 0.55, c)], 'Foil-lined wrapper');
  for (const [n, c] of [['Milk Chocolate Bar', PH.brown], ['Dark Chocolate Bar', PH.black]] as const) add(n, 160, 78, [L('organic', rect(-80, -39, 160, 78, 3), 0.25, PH.red), L('metal', rect(-76, -35, 152, 70, 2), 0.2, null), L('organic', join(...Array.from({ length: 12 }, (_, i) => rect(-72 + (i % 6) * 24, -31 + Math.floor(i / 6) * 32, 21, 29, 2))), 0.55, c)], 'Chocolate in foil');
  for (const [n, c] of [['Potato Chips Bag', PH.yellow], ['Tortilla Chips Bag', PH.orange]] as const) add(n, 180, 230, [L('inorganic', rect(-90, -115, 180, 230, 10), 0.18, c), L('metal', rect(-86, -110, 172, 220, 8), 0.1, null), L('organic', join(...Array.from({ length: 14 }, (_, i) => ell(-60 + (i % 4) * 40, -70 + Math.floor(i / 4) * 45, 20, 14))), 0.35, null), L('inorganic', join(crect(0, -112, 180, 8), crect(0, 112, 180, 8)), 0.5, null)], 'Snack in metallized bag');
  for (const [n, c] of [['Butter Cookies Tin', PH.blue], ['Shortbread Tin', PH.red]] as const) add(n, 180, 180, [L('metal', circ(0, 0, 90), 0.32, c), L('metal', circ(0, 0, 90), 0.9, null, 2.4), L('organic', join(...ring(0, 0, 50, 7).map(([x, y]) => circ(x, y, 18)), circ(0, 0, 18)), 0.45, PH.tan)], 'Cookies in steel tin');
  for (const [n, c] of [['Trail Mix Bag', PH.green], ['Mixed Nuts Bag', PH.brown]] as const) add(n, 140, 190, [L('inorganic', rect(-70, -95, 140, 190, 12), 0.2, c), L('organic', join(...Array.from({ length: 30 }, (_, i) => ell(-50 + (i % 6) * 20, -70 + Math.floor(i / 6) * 32, 7, 5))), 0.5, PH.tan)]);
  for (const [n, c] of [['Fruit Candy Tin', PH.pink], ['Peppermint Tin', PH.white]] as const) add(n, 95, 60, [L('metal', rect(-47, -30, 94, 60, 12), 0.38, c), L('metal', rect(-47, -30, 94, 60, 12), 0.9, null, 2), L('organic', join(...Array.from({ length: 10 }, (_, i) => circ(-34 + (i % 5) * 17, -10 + Math.floor(i / 5) * 20, 7))), 0.5, null)], 'Candies in metal tin');
  for (const [n, c] of [['Cheddar Block', PH.yellow], ['Gouda Wedge', PH.orange]] as const) add(n, 120, 70, [L('inorganic', rect(-60, -35, 120, 70, 4), 0.15, PH.glass), L('organic', n.includes('Wedge') ? poly([[-56, -30], [56, 0], [-56, 30]]) : rect(-56, -31, 112, 62, 4), 0.7, c)], 'Hard cheese (solid)');
  for (const [n, c] of [['Glazed Donut', PH.tan], ['Chocolate Donut', PH.brown]] as const) add(n, 96, 96, [L('organic', circ(0, 0, 48), 0.5, c), L('organic', circ(0, 0, 14), 0.5, PH.black)]);
  for (const [n, c] of [['Sesame Bagel', PH.tan], ['Everything Bagel', PH.lwood]] as const) add(n, 104, 104, [L('organic', circ(0, 0, 52), 0.55, c), L('organic', circ(0, 0, 12), 0.6, PH.black)]);
  for (const [n, c] of [['Sushi Box', PH.white], ['Bento Box', PH.red]] as const) add(n, 200, 130, [L('inorganic', rect(-100, -65, 200, 130, 10), 0.35, c), L('inorganic', join(crect(-30, 0, 4, 120), crect(40, 0, 4, 120)), 0.4, null), L('organic', join(...Array.from({ length: 6 }, (_, i) => circ(-75 + (i % 2) * 34, -30 + Math.floor(i / 2) * 30, 13)), rect(-24, -55, 60, 110, 6), rect(46, -55, 50, 110, 6)), 0.5, PH.cream)]);
  for (const [n, c] of [['Croissant', PH.lwood], ['Blueberry Muffin', PH.tan]] as const) add(n, n === 'Croissant' ? 160 : 84, n === 'Croissant' ? 84 : 84, [L('organic', n === 'Croissant' ? curve([[-60, 20], [-30, -24], [30, -24], [60, 20]]) : circ(0, 0, 40), 0.55, c, n === 'Croissant' ? 36 : undefined)]);
  for (const [n, c] of [['Pretzel Bag', PH.brown], ['Beef Jerky Bag', PH.red]] as const) add(n, 150, 200, [L('inorganic', rect(-75, -100, 150, 200, 10), 0.22, c), L('metal', rect(-72, -96, 144, 192, 8), 0.08, null), L('organic', join(...Array.from({ length: 8 }, (_, i) => ell(-40 + (i % 3) * 40, -60 + Math.floor(i / 3) * 50, 24, 12))), 0.5, null)]);
  for (const [n, c] of [['Chewing Gum Pack', PH.green], ['Breath Strips', PH.blue]] as const) add(n, 80, 30, [L('inorganic', rect(-40, -15, 80, 30, 3), 0.3, c), L('metal', join(...Array.from({ length: 5 }, (_, i) => rect(-36 + i * 15, -12, 12, 24))), 0.25, null), L('organic', join(...Array.from({ length: 5 }, (_, i) => rect(-35 + i * 15, -11, 10, 22))), 0.3, null)], 'Foil-wrapped sticks');
  for (const [n, c] of [['Rice Cakes Pack', PH.cream], ['Crackers Sleeve', PH.yellow]] as const) add(n, 210, 70, [L('inorganic', rect(-105, -35, 210, 70, 30), 0.2, c), L('organic', join(...Array.from({ length: 12 }, (_, i) => crect(-90 + i * 16, 0, 12, 60, 4))), 0.42, null)]);
  return out;
};

/* ───────────── toiletries (solid / no liquid) ───────────── */

const toiletries = (): ItemDef[] => {
  const out: ItemDef[] = [];
  const add = (n: string, w: number, h: number, layers: Layer[], facts: Fact[] = []) => out.push(item(`toil-${slug(n)}`, n, 'toiletry', w, h, layers, facts));
  for (const col of C3) add(`${col.name} Toothbrush`, 190, 22, [L('inorganic', join(rect(-95, -6, 160, 12, 6), rect(60, -10, 34, 20, 6)), 0.45, col.c), L('inorganic', join(...Array.from({ length: 8 }, (_, i) => rect(64 + i * 3.6, -9, 2, 18))), 0.35, PH.white), L('metal', join(...Array.from({ length: 8 }, (_, i) => circ(65 + i * 3.6, 0, 0.8))), 0.8, null)]);
  for (const col of C3) add(`${col.name} Paddle Hairbrush`, 230, 80, [L('inorganic', join(rect(-115, -12, 110, 24, 10), rect(-10, -40, 125, 80, 32)), 0.45, col.c), L('organic', rect(-4, -34, 113, 68, 28), 0.25, PH.black), L('metal', join(...Array.from({ length: 40 }, (_, i) => circ(6 + (i % 8) * 13, -26 + Math.floor(i / 8) * 13, 1.6))), 0.8, null)]);
  for (const col of [{ name: 'Rose', c: PH.pink }, { name: 'Black', c: PH.black }]) add(`${col.name} Round Brush`, 250, 56, [L('inorganic', rect(-125, -12, 120, 24, 10), 0.45, col.c), L('metal', rect(-5, -16, 120, 32, 14), 0.55, PH.chrome), L('organic', join(...Array.from({ length: 30 }, (_, i) => line([[0 + (i % 10) * 12, -28], [0 + (i % 10) * 12, 28]]))), 0.3, null, 1)]);
  for (const col of C3) add(`${col.name} Solid Deodorant Stick`, 48, 120, [L('inorganic', rect(-24, -60, 48, 120, 10), 0.4, col.c), L('organic', rect(-19, -54, 38, 90, 8), 0.55, PH.white), L('inorganic', crect(0, 48, 30, 10, 3), 0.6, null)], [{ k: 'Contents', v: 'Solid stick (not a gel)' }]);
  for (const col of [{ name: 'Crimson', c: PH.red }, { name: 'Coral', c: PH.orange }, { name: 'Mauve', c: PH.purple }, { name: 'Nude', c: PH.tan }]) add(`${col.name} Lipstick`, 22, 80, [L('metal', rect(-11, -10, 22, 50, 3), 0.75, PH.brass), L('inorganic', rect(-11, -40, 22, 34, 3), 0.45, PH.black), L('organic', poly([[-7, -6], [7, -16], [7, 8], [-7, 8]]), 0.6, col.c)], [{ k: 'Contents', v: 'Solid wax' }]);
  for (const col of [{ name: 'Gold', c: PH.brass }, { name: 'Black', c: PH.black }, { name: 'Rose', c: PH.pink }]) add(`${col.name} Pressed Powder Compact`, 72, 72, [L('inorganic', circ(0, 0, 36), 0.45, col.c), L('metal', circ(0, 0, 30), 0.6, null), L('organic', circ(0, 0, 26), 0.35, PH.tan)], [{ k: 'Contents', v: 'Pressed powder, mirror' }]);
  for (const col of [{ name: 'Mint', c: PH.mint }, { name: 'White', c: PH.white }]) add(`${col.name} Dental Floss`, 48, 40, [L('inorganic', rect(-24, -20, 48, 40, 10), 0.45, col.c), L('organic', circ(-4, 0, 12), 0.3, null), L('metal', crect(16, -18, 10, 4), 0.9, null)]);
  for (const n of ['Cotton Swabs Pack', 'Cotton Pads Pack']) add(n, 100, 70, [L('inorganic', rect(-50, -35, 100, 70, 8), 0.15, PH.glass), L('organic', join(...Array.from({ length: 16 }, (_, i) => (n.includes('Swab') ? line([[-44, -30 + i * 4], [44, -30 + i * 4]]) : circ(-36 + (i % 4) * 24, -24 + Math.floor(i / 4) * 16, 10)))), 0.3, PH.white, n.includes('Swab') ? 1.6 : undefined)]);
  for (const [n, c] of [['Lavender Soap Bar', PH.purple], ['Oatmeal Soap Bar', PH.tan], ['Charcoal Soap Bar', PH.black]] as const) add(n, 90, 60, [L('organic', rect(-45, -30, 90, 60, 20), 0.62, c)], [{ k: 'Contents', v: 'Solid soap' }]);
  for (const [n, c] of [['Solid Shampoo Bar Tin', PH.teal], ['Solid Conditioner Bar Tin', PH.pink]] as const) add(n, 80, 80, [L('metal', circ(0, 0, 40), 0.35, c), L('metal', circ(0, 0, 40), 0.9, null, 2), L('organic', circ(0, 0, 30), 0.55, null)], [{ k: 'Contents', v: 'Solid bar (not a liquid)' }]);
  for (const col of [{ name: 'Blue', c: PH.blue }, { name: 'Green', c: PH.green }]) add(`${col.name} Contact Lens Case`, 64, 30, [L('inorganic', join(circ(-16, 0, 14), circ(16, 0, 14), crect(0, 0, 10, 8)), 0.45, col.c)], [{ k: 'Contents', v: 'Empty, dry' }]);
  for (const col of [{ name: 'Black', c: PH.black }, { name: 'Brown', c: PH.leather }, { name: 'Red', c: PH.red }]) add(`${col.name} Hard Glasses Case`, 160, 64, [L('inorganic', rect(-80, -32, 160, 64, 30), 0.38, col.c), L('metal', join(crect(0, -30, 140, 3), crect(-60, -28, 10, 6, 2)), 0.8, null), L('organic', rect(-74, -26, 148, 52, 24), 0.18, null)]);
  for (const col of [{ name: 'Gold', c: PH.brass }, { name: 'Silver', c: PH.chrome }]) add(`${col.name}-Frame Reading Glasses`, 140, 50, [L('metal', join(ell(-34, 0, 30, 22), ell(34, 0, 30, 22), curve([[-6, -6], [0, -12], [6, -6]])), 0.85, col.c, 2), L('inorganic', join(ell(-34, 0, 28, 20), ell(34, 0, 28, 20)), 0.35, PH.glass)]);
  for (const col of [{ name: 'Tortoise', c: PH.brown }, { name: 'Black', c: PH.black }, { name: 'Aviator', c: PH.brass }]) add(`${col.name} Sunglasses`, 145, 55, [L(col.name === 'Aviator' ? 'metal' : 'inorganic', join(ell(-36, 0, 32, 24), ell(36, 0, 32, 24), curve([[-4, -8], [0, -14], [4, -8]])), col.name === 'Aviator' ? 0.85 : 0.55, col.c, 4), L('inorganic', join(ell(-36, 0, 30, 22), ell(36, 0, 30, 22)), 0.5, PH.slate), L('metal', join(circ(-68, -8, 2.5), circ(68, -8, 2.5)), 0.95, null)]);
  for (const [n, c, pills] of [['Prescription Pill Bottle', PH.amber, 18], ['Pain Reliever Bottle', PH.white, 30], ['Allergy Tablets Bottle', PH.blue, 14]] as const) add(n, 50, 90, [L('inorganic', rect(-25, -32, 50, 77, 6), 0.35, c), L('inorganic', crect(0, -38, 54, 14, 3), 0.6, PH.white), L('organic', join(...Array.from({ length: pills }, (_, i) => ell(-14 + (i % 4) * 9.5, 36 - Math.floor(i / 4) * 9, 4.5, 3.4))), 0.6, PH.white)], [{ k: 'Contents', v: `${pills} solid tablets` }]);
  for (const [n, c] of [['Multivitamin Bottle', PH.orange], ['Fish Oil Capsules', PH.yellow]] as const) add(n, 66, 110, [L('inorganic', rect(-33, -42, 66, 97, 8), 0.4, c), L('inorganic', crect(0, -48, 70, 14, 3), 0.6, PH.white), L('organic', join(...Array.from({ length: 24 }, (_, i) => ell(-22 + (i % 4) * 14.5, 44 - Math.floor(i / 4) * 12, 6, 4))), 0.55, null)], [{ k: 'Contents', v: 'Solid capsules' }]);
  add('Hair Ties Bundle', 60, 60, [L('inorganic', join(...[0, 1, 2, 3].map((i) => circ(i * 3 - 4, i * 2 - 3, 22))), 0.35, PH.black, 3), L('metal', join(...[0, 1, 2, 3].map((i) => crect(i * 3 + 16, i * 2 - 3, 4, 3))), 0.8, null)]);
  add('Bobby Pins Card', 80, 60, [L('inorganic', rect(-40, -30, 80, 60, 3), 0.2, PH.paper), L('metal', join(...Array.from({ length: 10 }, (_, i) => join(line([[-32 + i * 7, -24], [-32 + i * 7, 24]]), line([[-29 + i * 7, -24], [-29 + i * 7, 20]])))), 0.85, PH.black, 1)]);
  add('Shower Cap', 120, 90, [L('inorganic', ell(0, 0, 60, 45), 0.15, PH.pink), L('inorganic', ell(0, 0, 56, 41), 0.3, null, 2)]);
  for (const col of [{ name: 'Wooden', c: PH.lwood }, { name: 'Pink', c: PH.pink }]) add(`${col.name} Wide-Tooth Comb`, 190, 50, [L(col.name === 'Wooden' ? 'organic' : 'inorganic', join(rect(-95, -25, 190, 18, 6), ...Array.from({ length: 18 }, (_, i) => rect(-88 + i * 10, -10, 5, 34, 2))), 0.5, col.c)], [{ k: 'Material', v: col.name === 'Wooden' ? 'Wood' : 'Plastic' }]);
  return out;
};

/* ───────────── miscellany ───────────── */

const misc = (): ItemDef[] => {
  const out: ItemDef[] = [];
  const add = (n: string, w: number, h: number, layers: Layer[], facts: Fact[] = [], occ = false) => out.push(item(`misc-${slug(n)}`, n, 'misc', w, h, layers, facts, occ));
  for (const col of [{ name: 'Brown Leather', c: PH.leather }, { name: 'Black Leather', c: PH.black }, { name: 'Canvas', c: PH.olive }, { name: 'Red Nylon', c: PH.red }]) {
    const coins = join(...Array.from({ length: 5 }, (_, i) => circ(-30 + i * 9, 16 + (i % 2) * 6, 11)));
    add(`${col.name} Wallet`, 115, 92, [L('organic', rect(-57, -46, 115, 92, 8), 0.45, col.c), L('inorganic', join(rect(-48, -38, 86, 54, 4), rect(-44, -34, 86, 54, 4)), 0.3, null), L('metal', coins, 0.75, null)], [{ k: 'Contents', v: 'Cards, cash, coins' }]);
  }
  for (const [n, c] of [['Burgundy Passport', PH.red], ['Navy Passport', PH.navy], ['Green Passport', PH.green]] as const) add(n, 88, 125, [L('organic', rect(-44, -62, 88, 125, 4), 0.42, c), L('inorganic', crect(10, 40, 30, 22, 2), 0.4, null), L('metal', curve([[0, 30], [24, 32], [24, 50], [0, 52]]), 0.5, null, 0.8)]);
  for (const col of [{ name: 'Floral', c: PH.pink }, { name: 'Leather', c: PH.leather }, { name: 'Beaded', c: PH.teal }]) add(`${col.name} Coin Purse`, 110, 90, [L('organic', ell(0, 6, 54, 38), 0.4, col.c), L('metal', join(curve([[-46, -14], [0, -46], [46, -14]]), circ(-10, -40, 5), circ(10, -40, 5)), 0.9, PH.brass, 3), L('metal', join(...ring(0, 10, 22, 6).map(([x, y]) => circ(x, y, 11))), 0.75, null)]);
  for (const col of C4) add(`${col.name} Compact Umbrella`, 270, 50, [L('organic', poly([[-110, -22], [130, -6], [130, 6], [-110, 22]]), 0.35, col.c), L('metal', join(line([[-130, 0], [130, 0]]), ...Array.from({ length: 8 }, (_, i) => line([[-100, -16 + i * 4.5], [120, -2 + i * 0.6]]))), 0.85, PH.chrome, 1.4), L('inorganic', rect(-135, -9, 40, 18, 8), 0.5, PH.black)], [{ k: 'Length', v: '27 cm folded' }]);
  for (const col of [{ name: 'Blue', c: PH.blue }, { name: 'Black', c: PH.black }, { name: 'Red', c: PH.red }, { name: 'Gold', c: PH.brass }]) add(`${col.name} Ballpoint Pen`, 140, 14, [L(col.name === 'Gold' ? 'metal' : 'inorganic', rect(-70, -6, 140, 12, 6), col.name === 'Gold' ? 0.5 : 0.4, col.c), L('metal', join(zigzag(10, 0, 30, 0, 6, 3), line([[-62, 0], [62, 0]])), 0.75, null, 1), L('metal', crect(-50, -7, 30, 3), 0.85, PH.chrome)]);
  for (const col of C3) add(`${col.name} Pencil Case`, 210, 70, [L('organic', rect(-105, -35, 210, 70, 30), 0.3, col.c), L('metal', line([[-95, -30], [95, -30]]), 0.8, PH.chrome, 2.4), L('inorganic', join(...[0, 1, 2, 3].map((i) => rect(-90, -20 + i * 11, 170, 7, 3))), 0.35, null), L('metal', join(...[0, 1, 2, 3].map((i) => circ(70, -16 + i * 11, 2))), 0.8, null)]);
  for (const col of [{ name: 'Black', c: PH.black }, { name: 'Red', c: PH.red }]) add(`${col.name} Desk Stapler`, 150, 40, [L('metal', join(rect(-75, -14, 150, 14, 4), rect(-72, 2, 144, 12, 3)), 0.8, PH.chrome), L('inorganic', rect(-60, -20, 140, 10, 4), 0.45, col.c)], [{ k: 'Type', v: 'Office stapler (no blade)' }]);
  for (const n of ['Clear Tape Roll', 'Masking Tape Roll']) add(n, 70, 70, [L('inorganic', circ(0, 0, 35), n.startsWith('Clear') ? 0.3 : 0.2, n.startsWith('Clear') ? PH.glass : PH.cream), L('organic', circ(0, 0, 22), 0.45, PH.tan)]);
  for (const n of ['Scientific Calculator', 'Pocket Calculator']) add(n, n.startsWith('Sci') ? 85 : 70, n.startsWith('Sci') ? 165 : 115, [L('inorganic', rect(-40, -80, 80, 160, 8), 0.45, PH.slate), L('metal', crect(0, -50, 60, 30, 2), 0.45, null), L('metal', join(...Array.from({ length: 20 }, (_, i) => circ(-24 + (i % 4) * 16, -10 + Math.floor(i / 4) * 16, 2))), 0.8, null)]);
  for (const n of ['3×3 Puzzle Cube', '4×4 Puzzle Cube']) add(n, 60, 60, [L('inorganic', rect(-30, -30, 60, 60, 5), 0.6, PH.black), L('inorganic', join(...Array.from({ length: 9 }, (_, i) => rect(-27 + (i % 3) * 18.5, -27 + Math.floor(i / 3) * 18.5, 16, 16, 2))), 0.3, PH.yellow), L('metal', circ(0, 0, 6), 0.7, null)]);
  for (const col of [{ name: 'Red', c: PH.red }, { name: 'Blue', c: PH.blue }, { name: 'Black', c: PH.black }]) add(`${col.name} Deck of Cards`, 64, 90, [L('organic', rect(-32, -45, 64, 90, 6), 0.55, col.c), L('organic', join(...Array.from({ length: 6 }, (_, i) => line([[-32, -40 + i * 16], [32, -40 + i * 16]]))), 0.2, null, 1)]);
  for (const n of ['Dice Bag', 'Board Game Pieces Bag']) add(n, 90, 110, [L('organic', blob([[-40, -30], [0, -55], [40, -30], [42, 40], [0, 55], [-42, 40]]), 0.3, PH.purple), L('inorganic', join(...Array.from({ length: 9 }, (_, i) => rect(-30 + (i % 3) * 22, -18 + Math.floor(i / 3) * 22, 16, 16, 3))), 0.55, null)]);
  for (const col of [{ name: 'Gold', c: PH.brass }, { name: 'Steel', c: PH.chrome }, { name: 'Leather-Strap', c: PH.leather }]) add(`${col.name} Wristwatch`, 46, 230, [L(col.name === 'Leather-Strap' ? 'organic' : 'metal', rect(-11, -115, 22, 230, 6), col.name === 'Leather-Strap' ? 0.4 : 0.7, col.c), L('metal', circ(0, 0, 22), 0.8, PH.chrome), L('inorganic', circ(0, 0, 17), 0.4, PH.white), L('metal', join(...ring(0, 0, 12, 6).map(([x, y]) => circ(x, y, 2))), 1, null)]);
  for (const col of [{ name: 'Gold', c: PH.brass }, { name: 'Silver', c: PH.chrome }, { name: 'Pearl', c: PH.white }]) {
    const chain: Pt[] = [];
    for (let i = 0; i < 30; i++) chain.push([Math.cos(i * 0.7) * (20 + i * 1.2), Math.sin(i * 0.7) * (18 + i)]);
    add(`${col.name} Jewelry Pouch`, 110, 100, [L('organic', rect(-55, -50, 110, 100, 20), 0.25, PH.purple), L(col.name === 'Pearl' ? 'inorganic' : 'metal', curve(chain), 0.8, col.c, 1.6), L('metal', join(circ(28, 26, 6), circ(-30, 30, 5)), 0.9, col.c)]);
  }
  for (const col of [{ name: 'Tortoise', c: PH.brown }, { name: 'Pearl', c: PH.white }]) add(`${col.name} Claw Hair Clip`, 90, 50, [L('inorganic', join(...Array.from({ length: 6 }, (_, i) => rect(-40 + i * 14, -22, 8, 44, 4)), rect(-42, -6, 84, 12, 4)), 0.45, col.c), L('metal', zigzag(-30, 0, 30, 0, 6, 4), 0.9, null, 1.4)]);
  for (const col of C4) add(`${col.name} Travel Neck Pillow`, 230, 215, [L('organic', curve([[-55, 70], [-80, -5], [0, -72], [80, -5], [55, 70]]), 0.28, col.c, 56)], [{ k: 'Fill', v: 'Memory foam' }]);
  for (const col of C3) add(`${col.name} Sleep Mask`, 190, 80, [L('organic', blob([[-90, -10], [-40, -36], [0, -20], [40, -36], [90, -10], [60, 30], [0, 20], [-60, 30]]), 0.3, col.c), L('inorganic', line([[-95, 0], [95, 0]]), 0.3, null, 3)]);
  for (const col of [{ name: 'Orange', c: PH.orange }, { name: 'Blue', c: PH.blue }]) add(`${col.name} Earplugs Case`, 60, 40, [L('inorganic', rect(-30, -20, 60, 40, 14), 0.4, col.c), L('organic', join(ell(-12, 0, 8, 10), ell(12, 0, 8, 10)), 0.3, col.c)]);
  for (const [n, c] of [['Folding Paper Fan', PH.red], ['Sandalwood Fan', PH.lwood]] as const) add(n, 230, 40, [L('organic', join(...Array.from({ length: 12 }, (_, i) => rect(-110, -18 + i * 3, 220, 4, 2))), 0.45, c), L('metal', circ(-104, 0, 3), 0.9, null)]);
  for (const col of [{ name: 'Blue', c: PH.blue }, { name: 'Black', c: PH.black }]) add(`${col.name} Lanyard with Badge`, 140, 300, [L('organic', curve([[-60, -100], [-40, 40], [0, 70], [40, 40], [60, -100]]), 0.35, col.c, 8), L('inorganic', rect(-30, 60, 60, 90, 4), 0.35, PH.white), L('metal', join(crect(0, 56, 12, 10, 2)), 0.9, null)]);
  for (const n of ['Quarters Roll', 'Euro Coins Roll']) add(n, 120, 28, [L('inorganic', rect(-60, -14, 120, 28, 12), 0.2, PH.paper), L('metal', join(...Array.from({ length: 20 }, (_, i) => crect(-55 + i * 5.8, 0, 4.4, 24, 1.5))), 0.95, PH.steel)]);
  for (const col of [{ name: 'Neon', c: PH.yellow }, { name: 'Glow', c: PH.mint }]) add(`${col.name} Flying Disc`, 220, 220, [L('inorganic', circ(0, 0, 110), 0.22, col.c), L('inorganic', circ(0, 0, 110), 0.6, null, 6)]);
  add('Tennis Ball', 66, 66, [L('organic', circ(0, 0, 33), 0.4, PH.yellow), L('organic', curve([[-30, -10], [0, 10], [30, -10]]), 0.5, PH.white, 2)]);
  add('Baseball', 74, 74, [L('organic', circ(0, 0, 37), 0.55, PH.white), L('organic', join(curve([[-24, -26], [-14, 0], [-24, 26]]), curve([[24, -26], [14, 0], [24, 26]])), 0.6, PH.red, 1.5)]);
  add('Golf Balls Sleeve', 140, 46, [L('inorganic', rect(-70, -23, 140, 46, 6), 0.25, PH.white), L('inorganic', join(circ(-44, 0, 21), circ(0, 0, 21), circ(44, 0, 21)), 0.6, PH.white)]);
  for (const [n, c] of [['Teddy Bear', PH.tan], ['Plush Bunny', PH.pink], ['Plush Dinosaur', PH.green], ['Plush Cat', PH.grey]] as const) add(n, 170, 200, [L('organic', join(circ(0, -55, 40), ell(0, 30, 55, 65), circ(-34, -90, 14), circ(34, -90, 14), ell(-60, 20, 18, 30), ell(60, 20, 18, 30)), 0.26, c), L('inorganic', join(circ(-14, -60, 5), circ(14, -60, 5)), 0.55, PH.black)], [{ k: 'Fill', v: 'Polyester stuffing' }]);
  for (const [n, c] of [['Red Diecast Toy Car', PH.red], ['Blue Diecast Toy Car', PH.blue], ['Yellow Diecast Toy Bus', PH.yellow]] as const) add(n, 80, 36, [L('metal', rect(-40, -15, 80, 30, 8), 0.7, c), L('inorganic', rect(-22, -12, 40, 24, 4), 0.4, PH.glass), L('metal', join(circ(-26, -15, 5), circ(26, -15, 5), circ(-26, 15, 5), circ(26, 15, 5)), 0.9, PH.black)]);
  for (const n of ['Building Bricks Bag', 'Mini Figures Bag']) add(n, 150, 150, [L('inorganic', rect(-75, -75, 150, 150, 12), 0.12, PH.glass), L('inorganic', join(...Array.from({ length: 16 }, (_, i) => rect(-60 + (i % 4) * 30, -60 + Math.floor(i / 4) * 30, 24, 16, 2))), 0.5, PH.red)]);
  for (const col of [{ name: 'Blue', c: PH.blue }, { name: 'Black', c: PH.black }]) add(`${col.name} Snorkel Mask`, 190, 120, [L('inorganic', join(rect(-60, -40, 120, 80, 30), rect(64, -60, 16, 120, 8)), 0.45, col.c), L('inorganic', rect(-50, -32, 100, 64, 24), 0.5, PH.glass), L('metal', join(crect(-58, 0, 6, 16, 2), crect(58, 0, 6, 16, 2)), 0.9, null)]);
  for (const col of [{ name: 'Clear', c: PH.glass }, { name: 'Mirrored', c: PH.chrome }]) add(`${col.name} Swim Goggles`, 170, 50, [L('inorganic', join(ell(-30, 0, 26, 20), ell(30, 0, 26, 20)), 0.5, col.c), L('organic', line([[-80, 0], [80, 0]]), 0.35, PH.black, 4)]);
  for (const col of C3) add(`${col.name} Yarn Ball`, 90, 90, [L('organic', circ(0, 0, 45), 0.4, col.c), L('organic', join(...Array.from({ length: 7 }, (_, i) => curve([[-40, -30 + i * 10], [0, -36 + i * 12], [40, -26 + i * 8]]))), 0.3, null, 1.4)]);
  for (const n of ['Paintbrush Set', 'Watercolour Brush Roll']) add(n, 220, 70, [L('organic', join(...Array.from({ length: 6 }, (_, i) => rect(-100, -30 + i * 11, 150, 6, 3))), 0.5, PH.lwood), L('metal', join(...Array.from({ length: 6 }, (_, i) => rect(48, -31 + i * 11, 22, 8, 1))), 0.85, PH.chrome), L('organic', join(...Array.from({ length: 6 }, (_, i) => rect(70, -30 + i * 11, 30, 6, 3))), 0.4, PH.black)]);
  for (const [n, c] of [['Ceramic Owl Figurine', PH.cream], ['Resin Dragon Figurine', PH.green]] as const) add(n, 70, 110, [L('inorganic', blob([[-30, 40], [-34, -10], [-20, -48], [20, -48], [34, -10], [30, 40]]), 0.7, c), L('inorganic', join(circ(-12, -26, 7), circ(12, -26, 7)), 0.4, PH.black)]);
  for (const [n, c] of [['Vanilla Candle Tin', PH.cream], ['Cedar Candle Tin', PH.brown], ['Lavender Candle Tin', PH.purple]] as const) add(n, 84, 84, [L('metal', circ(0, 0, 42), 0.35, PH.chrome), L('metal', circ(0, 0, 42), 0.9, null, 2), L('organic', circ(0, 0, 36), 0.55, c), L('metal', crect(0, 0, 6, 6), 0.9, null)], [{ k: 'Contents', v: 'Solid wax' }]);
  add('Wooden Rosary', 120, 140, [L('organic', join(...ring(0, -20, 46, 24).map(([x, y]) => circ(x, y, 4))), 0.55, PH.wood), L('metal', join(crect(0, 46, 6, 40), crect(0, 40, 24, 6)), 0.9, PH.brass)]);
  for (const col of [{ name: 'Chrome', c: PH.chrome }, { name: 'Rainbow', c: PH.purple }, { name: 'Glow', c: PH.mint }]) add(`${col.name} Fidget Spinner`, 76, 76, [L(col.name === 'Glow' ? 'inorganic' : 'metal', join(circ(0, 0, 14), ...ring(0, 0, 26, 3, -Math.PI / 2).map(([x, y]) => circ(x, y, 12))), col.name === 'Glow' ? 0.5 : 0.6, col.c), L('metal', join(circ(0, 0, 9), ...ring(0, 0, 26, 3, -Math.PI / 2).map(([x, y]) => circ(x, y, 7))), 0.95, null)]);
  for (const n of ['Blues Harmonica', 'Chromatic Harmonica']) add(n, n.startsWith('Blues') ? 102 : 150, 28, [L('metal', rect(-50, -14, 100, 28, 4), 0.85, PH.chrome), L('inorganic', join(...Array.from({ length: 10 }, (_, i) => rect(-44 + i * 9, -6, 6, 12, 1))), 0.4, null)]);
  for (const col of [{ name: 'Black', c: PH.black }, { name: 'Yellow', c: PH.yellow }]) add(`${col.name} U-Lock`, 180, 280, [L('metal', join(curve([[-60, 110], [-60, -60], [0, -120], [60, -60], [60, 110]])), 0.95, PH.dsteel, 16), L('inorganic', rect(-80, 80, 160, 40, 14), 0.45, col.c), L('metal', rect(-74, 88, 148, 24, 8), 0.9, null)], [{ k: 'Type', v: 'Bike lock (no blade)' }]);
  for (const sz of [30, 40, 50]) add(`Brass Padlock ${sz} mm`, sz, sz * 1.5, [L('metal', curve([[-sz * 0.3, 0], [-sz * 0.3, -sz * 0.55], [0, -sz * 0.75], [sz * 0.3, -sz * 0.55], [sz * 0.3, 0]]), 0.95, PH.chrome, sz * 0.12), L('metal', rect(-sz / 2, -sz * 0.1, sz, sz * 0.85, 4), 0.85, PH.brass)]);
  for (const col of [{ name: 'Orange', c: PH.orange }, { name: 'Blue', c: PH.blue }, { name: 'Black', c: PH.black }]) add(`${col.name} Climbing Carabiner`, 60, 100, [L('metal', join(curve([[-18, 40], [-24, -20], [0, -46], [24, -20], [18, 40], [0, 48], [-18, 40]])), 0.9, col.c, 7)]);
  add('Water Filter Straw', 230, 30, [L('inorganic', rect(-115, -15, 230, 30, 14), 0.45, PH.blue), L('organic', rect(-90, -10, 180, 20, 8), 0.25, null)]);
  add('Hiking Compass', 64, 100, [L('inorganic', rect(-32, -50, 64, 100, 6), 0.35, PH.glass), L('metal', poly([[0, -22], [5, 0], [0, 22], [-5, 0]]), 0.9, PH.red), L('inorganic', circ(0, 0, 25), 0.4, null, 2)]);
  for (const [n, w] of [['Compact Binoculars', 110], ['Birding Binoculars', 160]] as const) add(n, w, w * 0.9, [L('inorganic', join(rect(-w / 2, -w * 0.45, w * 0.42, w * 0.9, 14), rect(w * 0.08, -w * 0.45, w * 0.42, w * 0.9, 14)), 0.45, PH.black), L('inorganic', join(...[-1, 1].flatMap((s) => [circ(s * w * 0.29, -w * 0.25, w * 0.15), circ(s * w * 0.29, w * 0.15, w * 0.12)])), 0.45, PH.glass), L('metal', join(crect(0, 0, w * 0.2, w * 0.2, 4), crect(-w * 0.29, 0, 10, w * 0.4), crect(w * 0.29, 0, 10, w * 0.4)), 0.7, null)]);
  for (const [n, len] of [['Mini Tripod', 160], ['Selfie Stick', 210]] as const) add(n, len, 30, [L('metal', join(rect(-len / 2 + 30, -5, len - 30, 10, 3), ...[0, 1, 2].map((i) => crect(-len / 2 + 60 + i * 45, 0, 4, 14))), 0.8, PH.chrome), L('inorganic', rect(-len / 2, -12, 36, 24, 8), 0.5, PH.black)]);
  add('Zip Ties Pack', 200, 40, [L('inorganic', join(...Array.from({ length: 12 }, (_, i) => rect(-98, -18 + i * 3, 196, 1.6))), 0.4, PH.white)]);
  add('Duct Tape Roll', 110, 110, [L('organic', circ(0, 0, 55), 0.4, PH.lgrey), L('inorganic', circ(0, 0, 55), 0.3, null, 8), L('organic', circ(0, 0, 38), 0.6, PH.tan)]);
  for (const col of [{ name: 'Purple', c: PH.purple }, { name: 'White', c: PH.white }]) add(`${col.name} Glue Stick`, 30, 100, [L('inorganic', rect(-15, -50, 30, 100, 6), 0.45, col.c), L('organic', rect(-11, -40, 22, 70, 4), 0.5, null)], [{ k: 'Contents', v: 'Solid glue' }]);
  add('Highlighter Pack', 120, 70, [L('inorganic', join(...Array.from({ length: 4 }, (_, i) => rect(-60, -32 + i * 16, 120, 14, 5))), 0.45, PH.yellow), L('organic', join(...Array.from({ length: 4 }, (_, i) => rect(-50, -28 + i * 16, 90, 6, 2))), 0.3, null)]);
  for (const col of [{ name: 'Yellow', c: PH.yellow }, { name: 'Pink', c: PH.pink }]) add(`${col.name} Sticky Notes`, 76, 76, [L('organic', rect(-38, -38, 76, 76, 2), 0.48, col.c)]);
  add('Rubber Duck', 80, 70, [L('inorganic', join(ell(6, 10, 38, 26), circ(-20, -16, 18)), 0.35, PH.yellow), L('inorganic', poly([[-38, -16], [-50, -10], [-38, -8]]), 0.5, PH.orange)]);
  for (const [n, c] of [['Plush Keychain Fox', PH.orange], ['Plush Keychain Panda', PH.white]] as const) add(n, 70, 100, [L('organic', join(circ(0, 10, 28), circ(0, -20, 18)), 0.3, c), L('metal', join(circ(0, -46, 8), line([[0, -38], [0, -34]])), 0.9, PH.chrome, 2)]);
  for (const col of C3) add(`${col.name} Phone Case`, 80, 160, [L('inorganic', rect(-40, -80, 80, 160, 12), 0.35, col.c), L('inorganic', rect(-34, -74, 68, 148, 10), 0.6, null, 1.6)], [{ k: 'Contents', v: 'Empty case' }]);
  for (const [n, c] of [['Cherry Lip Balm', PH.red], ['Mint Lip Balm', PH.mint], ['Shea Lip Balm', PH.cream]] as const) add(n, 18, 70, [L('inorganic', rect(-9, -35, 18, 70, 4), 0.45, c), L('organic', rect(-6, -30, 12, 50, 3), 0.55, null)], [{ k: 'Contents', v: 'Solid balm' }]);
  for (const n of ['Hand Warmer Pair', 'Toe Warmer Pair']) add(n, 110, 90, [L('inorganic', rect(-55, -45, 110, 90, 6), 0.2, PH.orange), L('metal', join(rect(-50, -40, 46, 80, 6), rect(4, -40, 46, 80, 6)), 0.35, null), L('organic', join(rect(-46, -36, 38, 72, 4), rect(8, -36, 38, 72, 4)), 0.25, null)], [{ k: 'Contents', v: 'Iron powder (air-activated)' }]);
  return out;
};

export const everydayItems = (): ItemDef[] => [...clothing(), ...footwear(), ...reading(), ...food(), ...toiletries(), ...misc()];
