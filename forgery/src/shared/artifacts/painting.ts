/** Museum painting: a lakeside landscape in a gilt frame, with a brass placard. */
import { rng, misspell, type Rng } from '../rng';
import { FONT, blob, f1, smoothOpen, text, textBox, type ArtifactType, type FlawDef, type Mode, type Rect } from './kit';

const W = 800, H = 1000;
const C = { x: 100, y: 90, w: 600, h: 680 };
const HORIZON = C.y + 400;
const SHORE = HORIZON + 112;
const BOTTOM = C.y + C.h;

const ARTISTS: [string, string, number, number][] = [
  ['Vittoria Marchetti', 'V. Marchetti', 1802, 1871],
  ['Johan Edvardsen', 'J. Edvardsen', 1788, 1849],
  ['Camille Rousselot', 'C. Rousselot', 1815, 1880],
  ['Pieter van Dalen', 'P. v. Dalen', 1760, 1823],
  ['Agnes Whitlock', 'A. Whitlock', 1824, 1897],
  ['Anselm Grieder', 'A. Grieder', 1797, 1858],
  ['Ilona Barabás', 'I. Barabas', 1830, 1902],
];
const PLACES = ['Lake Varenne', 'the Morrow Fen', 'Koldby Mere', 'Lac Sainte-Odile', 'the Ostwater', 'Glenmuir Loch', 'Lake Isembard'];
const TIMES = ['Evening at', 'Morning on', 'Summer Light,', 'Autumn at', 'A Calm Day on', 'Stillness at'];
const SKIES = [
  { top: '#f3c98b', mid: '#f7e2b5', water: '#9fb7b8', hill1: '#9a9fb0', hill2: '#6f7f74', ground: '#7f8f4e', ground2: '#5f7038', sun: '#fff1c2' },
  { top: '#8fb4d8', mid: '#d8e6ee', water: '#7f9fb8', hill1: '#8ea0b8', hill2: '#5d7a62', ground: '#8a9a52', ground2: '#64743a', sun: '#fffbe6' },
  { top: '#e7a07a', mid: '#f4d3a8', water: '#a69c9a', hill1: '#a08f9a', hill2: '#6e6a5a', ground: '#8c8448', ground2: '#6a6230', sun: '#ffe7b0' },
  { top: '#b9c7d8', mid: '#eee8d8', water: '#90a6a8', hill1: '#9aa6a8', hill2: '#5f7266', ground: '#7d8a58', ground2: '#59683c', sun: '#fffdf0' },
];
const WALLS = ['#2f3d34', '#4a2430', '#273246', '#3d3528'];

type Tree = { x: number; y: number; h: number; kind: number; w: number };
export type PaintSpec = {
  seed: number;
  artist: (typeof ARTISTS)[number];
  title: string;
  year: number;
  sky: (typeof SKIES)[number];
  wall: string;
  sunX: number;
  sunY: number;
  hills: [number, number][][];
  trees: Tree[];
  house: { x: number; y: number };
  boat: { x: number; y: number; flip: boolean };
  clouds: [number, number, number][];
  birds: [number, number][];
  cracks: string;
  fx: { tree: number; plane: { x: number; y: number }; sig: string; lateYear: number; patch: { x: number; y: number }; crackGap: { x: number; y: number }; uvPatch: { x: number; y: number } };
};

const flaws: FlawDef[] = [
  { id: 'shadow', name: 'Turn a shadow toward the sun', rule: 'The sun lights the whole scene from one side, so every shadow falls the opposite way.', reveal: 'One tree\'s shadow points toward the sun.' },
  { id: 'reflection', name: 'Forget a reflection', rule: 'Everything on the water is reflected in it.', reveal: 'The sailboat has no reflection.' },
  { id: 'glitter', name: 'Misplace the sun glitter', rule: "The sun's glitter on the water sits directly below the sun.", reveal: "The sun's glitter on the lake is on the wrong side." },
  { id: 'anachronism', name: 'Slip in an anachronism', rule: 'Nothing in the scene postdates the year the work was painted.', reveal: 'There\'s an aeroplane in the sky, decades before flight.' },
  { id: 'signature', group: 'sig', name: 'Misspell the signature', rule: 'The artist signs exactly as given in the reference facts.', reveal: 'The signature is misspelled.' },
  { id: 'placard', name: 'Misdate the placard', rule: "The work's date falls within the artist's lifetime.", reveal: 'The placard dates the work after the artist died.' },
  { id: 'craquelure', name: 'Leave a patch uncracked', rule: 'Fine age cracks cover the whole canvas evenly.', reveal: 'One patch of canvas has no age cracks: it was repainted.' },
  { id: 'uv-overpaint', uv: true, name: 'Overpaint a patch', rule: 'Under UV, old varnish glows evenly green. Dark patches are modern paint.', reveal: 'Under UV, a dark patch shows modern overpaint.' },
  { id: 'uv-signature', uv: true, group: 'sig', name: 'Add the signature later', rule: 'Under UV, the signature sits beneath the glowing varnish, as faint as everything else.', reveal: 'Under UV, the signature sits on top of the varnish: it was added later.' },
];

const PLACARD = { x: 220, y: 868, w: 360, h: 96 };

function spec(seed: number): PaintSpec {
  const r = rng(seed);
  const artist = r.pick(ARTISTS);
  const year = r.int(artist[2] + 22, artist[3] - 2);
  const sunLeft = r.chance(0.5);
  const sunX = sunLeft ? r.range(C.x + 90, C.x + 200) : r.range(C.x + C.w - 200, C.x + C.w - 90);
  const sunY = r.range(C.y + 120, C.y + 230);
  const hills: [number, number][][] = [];
  for (let layer = 0; layer < 2; layer++) {
    const p: [number, number][] = [];
    for (let i = 0; i <= 8; i++) p.push([C.x - 20 + (i * (C.w + 40)) / 8, HORIZON - (layer ? 30 : 70) - r.range(0, layer ? 60 : 110)]);
    hills.push(p);
  }
  const trees: Tree[] = [];
  const slots = r.shuffle([0, 1, 2, 3, 4]).slice(0, 4);
  for (const sl of slots) {
    const x = C.x + 60 + sl * 118 + r.range(-20, 20);
    const y = SHORE + 40 + r.range(0, 110);
    trees.push({ x, y, h: 70 + (y - SHORE) * 0.7 + r.range(0, 30), kind: r.int(0, 1), w: r.range(26, 40) });
  }
  trees.sort((a, b) => a.y - b.y);
  const clouds: [number, number, number][] = [];
  for (let i = 0; i < 4; i++) clouds.push([r.range(C.x + 40, C.x + C.w - 40), r.range(C.y + 50, C.y + 260), r.range(40, 80)]);
  const birds: [number, number][] = [];
  for (let i = 0; i < 4; i++) birds.push([r.range(C.x + 200, C.x + 420), r.range(C.y + 120, C.y + 260)]);
  // craquelure network
  let cracks = '';
  for (let i = 0; i < 150; i++) {
    let x = r.range(C.x, C.x + C.w), y = r.range(C.y, BOTTOM);
    const p: [number, number][] = [[x, y]];
    let a = r.range(0, Math.PI * 2);
    for (let k = 0; k < 5; k++) {
      a += r.range(-0.9, 0.9);
      x += Math.cos(a) * r.range(10, 22);
      y += Math.sin(a) * r.range(10, 22);
      p.push([x, y]);
    }
    cracks += p.map(([px, py], j) => `${j ? 'L' : 'M'}${f1(px)} ${f1(py)}`).join('');
  }
  let sig = misspell(artist[1], r);
  if (sig === artist[1]) sig = artist[1] + 'i';
  const freeSky = (): { x: number; y: number } => {
    const x = sunLeft ? r.range(C.x + 330, C.x + 520) : r.range(C.x + 80, C.x + 270);
    return { x, y: r.range(C.y + 60, C.y + 150) };
  };
  return {
    seed,
    artist,
    title: `${r.pick(TIMES)} ${r.pick(PLACES)}`,
    year,
    sky: r.pick(SKIES),
    wall: r.pick(WALLS),
    sunX,
    sunY,
    hills,
    trees,
    house: { x: sunLeft ? C.x + C.w - 170 : C.x + 110, y: SHORE + 24 },
    boat: { x: sunLeft ? r.range(C.x + 330, C.x + 470) : r.range(C.x + 130, C.x + 270), y: HORIZON + r.range(40, 70), flip: r.chance(0.5) },
    clouds,
    birds,
    cracks,
    fx: {
      tree: r.int(0, 3),
      plane: freeSky(),
      sig,
      lateYear: artist[3] + r.int(3, 14),
      patch: { x: 0, y: 0 },
      crackGap: { x: r.range(C.x + 40, C.x + C.w - 180), y: r.range(C.y + 40, C.y + 300) },
      uvPatch: { x: r.range(C.x + 80, C.x + C.w - 80), y: r.range(C.y + 120, BOTTOM - 120) },
    },
  };
}

function treeSvg(t: Tree, sunX: number, sunY: number, towardSun: boolean, col: { trunk: string; leaf: string; leaf2: string; shadow: string }, r: Rng): string {
  // The sun is far away, so every shadow is parallel: away from the sun's side of the sky.
  const away = sunX > C.x + C.w / 2 ? -1 : 1;
  const dir = towardSun ? -away : away;
  const len = 46 + (t.y - sunY) * 0.06;
  const shadow = `<ellipse cx="${f1(t.x + dir * len * 0.55)}" cy="${f1(t.y + 3)}" rx="${f1(len * 0.62)}" ry="${f1(t.w * 0.28)}" fill="${col.shadow}" opacity="0.5"/>`;
  const trunk = `<path d="M${f1(t.x - 4)} ${f1(t.y)}L${f1(t.x - 2.5)} ${f1(t.y - t.h * 0.45)}L${f1(t.x + 2.5)} ${f1(t.y - t.h * 0.45)}L${f1(t.x + 4)} ${f1(t.y)}Z" fill="${col.trunk}"/>`;
  const lit = sunX > C.x + C.w / 2 ? 1 : -1;
  let crown: string;
  if (t.kind === 0) {
    const cy = t.y - t.h * 0.62, rx = t.w, ry = t.h * 0.4;
    crown = `<path d="${blob(t.x, cy, rx, ry, r, 0.14, 12)}" fill="${col.leaf}"/><path d="${blob(t.x + lit * rx * 0.25, cy - ry * 0.2, rx * 0.6, ry * 0.55, r, 0.15, 10)}" fill="${col.leaf2}"/>`;
  } else {
    const top = t.y - t.h, mid = t.y - t.h * 0.3;
    crown = `<path d="M${f1(t.x)} ${f1(top)}C${f1(t.x + t.w * 0.55)} ${f1(top + t.h * 0.3)} ${f1(t.x + t.w * 0.5)} ${f1(mid)} ${f1(t.x)} ${f1(mid + 6)}C${f1(t.x - t.w * 0.5)} ${f1(mid)} ${f1(t.x - t.w * 0.55)} ${f1(top + t.h * 0.3)} ${f1(t.x)} ${f1(top)}Z" fill="${col.leaf}"/>` +
      `<path d="M${f1(t.x)} ${f1(top + 6)}C${f1(t.x + lit * t.w * 0.4)} ${f1(top + t.h * 0.3)} ${f1(t.x + lit * t.w * 0.35)} ${f1(mid - 6)} ${f1(t.x + lit * 2)} ${f1(mid)}Z" fill="${col.leaf2}"/>`;
  }
  return shadow + trunk + crown;
}

function boatSvg(x: number, y: number, flip: boolean, col: string, sail: string, mirror = false): string {
  const s = flip ? -1 : 1;
  const tf = mirror ? `translate(${f1(x)} ${f1(y)}) scale(${s} -1)` : `translate(${f1(x)} ${f1(y)}) scale(${s} 1)`;
  return `<g transform="${tf}"><path d="M-30 0L30 0L22 9L-24 9Z" fill="${col}"/><path d="M0 -2L0 -58" stroke="${col}" stroke-width="2"/><path d="M2 -56L26 -6L2 -6Z" fill="${sail}"/><path d="M-2 -46L-20 -6L-2 -6Z" fill="${sail}" opacity="0.85"/></g>`;
}

function render(s: PaintSpec, flawList: readonly string[], mode: Mode, idp: string): string {
  const has = (f: string) => flawList.includes(f);
  const uv = mode === 'uv';
  const K = s.sky;
  const dim = (c: string) => (uv ? '#2a2046' : c);
  const o: string[] = [];
  const r = rng(s.seed ^ 0x3c);
  o.push(`<defs>
<linearGradient id="${idp}sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${dim(K.top)}"/><stop offset="1" stop-color="${uv ? '#30264f' : K.mid}"/></linearGradient>
<linearGradient id="${idp}wat" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${uv ? '#2b2248' : K.mid}"/><stop offset="1" stop-color="${dim(K.water)}"/></linearGradient>
<linearGradient id="${idp}gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${uv ? '#3a2f22' : '#e9c46a'}"/><stop offset="0.45" stop-color="${uv ? '#2a2218' : '#a07a2c'}"/><stop offset="0.7" stop-color="${uv ? '#3a2f22' : '#f3d98b'}"/><stop offset="1" stop-color="${uv ? '#241c12' : '#7a5a1c'}"/></linearGradient>
<linearGradient id="${idp}brass" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${uv ? '#2e2614' : '#d9b86a'}"/><stop offset="1" stop-color="${uv ? '#221b0e' : '#9c7a34'}"/></linearGradient>
<radialGradient id="${idp}sun"><stop offset="0.35" stop-color="${uv ? '#3a2f5c' : K.sun}"/><stop offset="1" stop-color="${uv ? '#3a2f5c' : K.sun}" stop-opacity="0"/></radialGradient>
<clipPath id="${idp}cv"><rect x="${C.x}" y="${C.y}" width="${C.w}" height="${C.h}"/></clipPath>
<clipPath id="${idp}wt"><rect x="${C.x}" y="${HORIZON}" width="${C.w}" height="${SHORE - HORIZON}"/></clipPath>
<mask id="${idp}ck"><rect x="0" y="0" width="${W}" height="${H}" fill="#fff"/>${has('craquelure') ? `<rect x="${f1(s.fx.crackGap.x)}" y="${f1(s.fx.crackGap.y)}" width="140" height="120" fill="#000"/>` : ''}</mask>
<filter id="${idp}soft"><feGaussianBlur stdDeviation="1.4"/></filter>
<filter id="${idp}gl" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="10"/></filter>
</defs>`);
  // wall
  o.push(`<rect width="${W}" height="${H}" fill="${uv ? '#0d0818' : s.wall}"/>`);
  if (!uv) o.push(`<rect width="${W}" height="${H}" fill="#000" opacity="0.15"/><ellipse cx="400" cy="420" rx="460" ry="520" fill="#fff" opacity="0.05"/>`);
  // frame
  o.push(`<rect x="34" y="24" width="732" height="812" fill="url(#${idp}gold)"/>`);
  o.push(`<rect x="52" y="42" width="696" height="776" fill="none" stroke="${uv ? '#1a140c' : '#5c4214'}" stroke-width="3"/>`);
  o.push(`<rect x="70" y="60" width="660" height="740" fill="url(#${idp}gold)" stroke="${uv ? '#1a140c' : '#6b4d18'}" stroke-width="2"/>`);
  for (let i = 0; i < 24; i++) {
    const t = i / 24;
    o.push(`<circle cx="${f1(52 + t * 696)}" cy="33" r="4" fill="${uv ? '#2a2218' : '#f6e2a0'}" opacity="0.7"/><circle cx="${f1(52 + t * 696)}" cy="827" r="4" fill="${uv ? '#2a2218' : '#f6e2a0'}" opacity="0.7"/>`);
  }
  o.push(`<rect x="${C.x - 8}" y="${C.y - 8}" width="${C.w + 16}" height="${C.h + 16}" fill="${uv ? '#120c1e' : '#2e2212'}"/>`);

  // canvas
  o.push(`<g clip-path="url(#${idp}cv)">`);
  o.push(`<rect x="${C.x}" y="${C.y}" width="${C.w}" height="${HORIZON - C.y}" fill="url(#${idp}sky)"/>`);
  o.push(`<circle cx="${f1(s.sunX)}" cy="${f1(s.sunY)}" r="90" fill="url(#${idp}sun)"/><circle cx="${f1(s.sunX)}" cy="${f1(s.sunY)}" r="30" fill="${uv ? '#3a2f5c' : K.sun}"/>`);
  for (const [cx, cy, rr] of s.clouds) o.push(`<path d="${blob(cx, cy, rr, rr * 0.32, r, 0.2, 12)}" fill="${uv ? '#33295a' : '#fffaf0'}" opacity="0.75" filter="url(#${idp}soft)"/>`);
  for (const [bx, by] of s.birds) o.push(`<path d="M${f1(bx - 7)} ${f1(by - 3)}q4 -1 7 3q3 -4 7 -3" fill="none" stroke="${uv ? '#3d3266' : '#3a3530'}" stroke-width="1.4"/>`);
  if (has('anachronism')) {
    const { x, y } = s.fx.plane;
    o.push(`<path d="M${f1(x - 120)} ${f1(y + 14)}L${f1(x - 14)} ${f1(y + 2)}" stroke="${uv ? '#3d3266' : '#fff'}" stroke-width="3" opacity="0.6" stroke-linecap="round"/>`);
    o.push(`<g transform="translate(${f1(x)} ${f1(y)})" fill="${uv ? '#3d3266' : '#4a4640'}"><path d="M-14 0L12 -1L16 1L12 2L-14 2Z"/><path d="M-2 0L-8 -9L-4 -9L4 0Z"/><path d="M-2 2L-8 10L-4 10L4 2Z"/><path d="M-13 0L-16 -5L-12 -5L-10 0Z"/></g>`);
  }
  // hills
  s.hills.forEach((p, i) => {
    const d = smoothOpen(p) + `L${C.x + C.w + 20} ${HORIZON}L${C.x - 20} ${HORIZON}Z`;
    o.push(`<path d="${d}" fill="${dim(i ? K.hill2 : K.hill1)}"/>`);
  });
  // water + reflections
  o.push(`<rect x="${C.x}" y="${HORIZON}" width="${C.w}" height="${SHORE - HORIZON}" fill="url(#${idp}wat)"/>`);
  o.push(`<g clip-path="url(#${idp}wt)" opacity="0.4" transform="translate(0 ${2 * HORIZON}) scale(1 -1)">`);
  s.hills.forEach((p, i) => o.push(`<path d="${smoothOpen(p)}L${C.x + C.w + 20} ${HORIZON}L${C.x - 20} ${HORIZON}Z" fill="${dim(i ? K.hill2 : K.hill1)}"/>`));
  o.push('</g>');
  const gx = has('glitter') ? C.x + C.w - (s.sunX - C.x) : s.sunX;
  for (let i = 0; i < 9; i++) {
    const y = HORIZON + 8 + i * 11;
    const w = 26 - i * 1.6 + (i % 2) * 8;
    o.push(`<path d="M${f1(gx - w)} ${f1(y)}H${f1(gx + w)}" stroke="${uv ? '#3a2f5c' : K.sun}" stroke-width="3" stroke-linecap="round" opacity="${f1(0.85 - i * 0.06)}"/>`);
  }
  for (let i = 0; i < 12; i++) o.push(`<path d="M${f1(C.x + r.range(10, C.w - 60))} ${f1(HORIZON + r.range(10, 100))}h${f1(r.range(20, 50))}" stroke="${uv ? '#3a2f5c' : '#fff'}" stroke-width="1" opacity="0.35"/>`);
  // boat
  o.push(boatSvg(s.boat.x, s.boat.y, s.boat.flip, dim('#3b2a20'), dim('#f4ecd8')));
  if (!has('reflection')) o.push(`<g opacity="0.35">${boatSvg(s.boat.x, s.boat.y + 18, s.boat.flip, dim('#3b2a20'), dim('#f4ecd8'), true)}</g>`);
  // meadow
  o.push(`<path d="M${C.x} ${SHORE}C${C.x + 200} ${SHORE - 10} ${C.x + 400} ${SHORE + 8} ${C.x + C.w} ${SHORE - 4}L${C.x + C.w} ${BOTTOM}L${C.x} ${BOTTOM}Z" fill="${dim(K.ground)}"/>`);
  o.push(`<path d="M${C.x} ${SHORE + 70}C${C.x + 220} ${SHORE + 50} ${C.x + 380} ${SHORE + 90} ${C.x + C.w} ${SHORE + 60}L${C.x + C.w} ${BOTTOM}L${C.x} ${BOTTOM}Z" fill="${dim(K.ground2)}" opacity="0.6"/>`);
  for (let i = 0; i < 60; i++) {
    const x = C.x + r.range(0, C.w), y = SHORE + r.range(10, BOTTOM - SHORE);
    o.push(`<path d="M${f1(x)} ${f1(y)}l-2 -7M${f1(x + 3)} ${f1(y)}l1 -8" stroke="${uv ? '#2e2450' : K.ground2}" stroke-width="1.2"/>`);
  }
  // house with shadow
  const hx = s.house.x, hy = s.house.y;
  const hDir = s.sunX > C.x + C.w / 2 ? -1 : 1;
  o.push(`<path d="M${hx} ${hy}L${hx + 60} ${hy}L${hx + 60 + hDir * 50} ${hy + 10}L${hx + hDir * 50} ${hy + 10}Z" fill="${uv ? '#1f1838' : '#2f3420'}" opacity="0.45"/>`);
  o.push(`<rect x="${hx}" y="${hy - 38}" width="60" height="38" fill="${dim('#e8dcc0')}"/><path d="M${hx - 6} ${hy - 36}L${hx + 30} ${hy - 62}L${hx + 66} ${hy - 36}Z" fill="${dim('#8a3b2a')}"/><rect x="${hx + 24}" y="${hy - 20}" width="12" height="20" fill="${dim('#4a3426')}"/><rect x="${hx + 8}" y="${hy - 30}" width="9" height="9" fill="${dim('#5a6a7a')}"/><rect x="${hx + 43}" y="${hy - 30}" width="9" height="9" fill="${dim('#5a6a7a')}"/>`);
  // trees
  const tcol = { trunk: dim('#4a3426'), leaf: dim('#3f5a2c'), leaf2: dim('#6d8a45'), shadow: uv ? '#120c22' : '#2c3418' };
  s.trees.forEach((t, i) => o.push(treeSvg(t, s.sunX, s.sunY, has('shadow') && i === s.fx.tree, tcol, r)));
  // signature
  const sig = has('signature') ? s.fx.sig : s.artist[1];
  const sigOnTop = uv && has('uv-signature');
  if (!sigOnTop) o.push(text(C.x + C.w - 22, BOTTOM - 20, sig, { size: 19, fill: dim('#3a2416'), anchor: 'end', font: FONT.old, italic: true }));
  // craquelure
  o.push(`<path d="${s.cracks}" fill="none" stroke="${uv ? '#000' : '#2b1e10'}" stroke-width="0.55" opacity="${uv ? 0.45 : 0.2}" mask="url(#${idp}ck)"/>`);
  // UV varnish
  if (uv) {
    o.push(`<rect x="${C.x}" y="${C.y}" width="${C.w}" height="${C.h}" fill="#9dff8a" opacity="0.16"/>`);
    if (has('uv-overpaint')) {
      const { x, y } = s.fx.uvPatch;
      o.push(`<path d="${blob(x, y, 46, 36, rng(s.seed ^ 9), 0.25)}" fill="#07040e" opacity="0.85"/>`);
    }
    if (sigOnTop) o.push(text(C.x + C.w - 22, BOTTOM - 20, sig, { size: 19, fill: '#05030a', anchor: 'end', font: FONT.old, italic: true }));
  }
  o.push('</g>');
  o.push(`<rect x="${C.x}" y="${C.y}" width="${C.w}" height="${C.h}" fill="none" stroke="#000" stroke-opacity="0.35" stroke-width="2"/>`);

  // placard
  const P = PLACARD;
  o.push(`<rect x="${P.x + 4}" y="${P.y + 5}" width="${P.w}" height="${P.h}" rx="4" fill="#000" opacity="0.35"/>`);
  o.push(`<rect x="${P.x}" y="${P.y}" width="${P.w}" height="${P.h}" rx="4" fill="url(#${idp}brass)" stroke="${uv ? '#120c06' : '#6d5220'}" stroke-width="1.5"/>`);
  for (const [cx, cy] of [[P.x + 10, P.y + 10], [P.x + P.w - 10, P.y + 10], [P.x + 10, P.y + P.h - 10], [P.x + P.w - 10, P.y + P.h - 10]]) o.push(`<circle cx="${cx}" cy="${cy}" r="3" fill="${uv ? '#120c06' : '#6d5220'}"/>`);
  const pc = uv ? '#4a3d2a' : '#2c1e0a';
  o.push(text(P.x + P.w / 2, P.y + 30, s.title, { size: 19, fill: pc, anchor: 'middle', font: FONT.old, italic: true }));
  o.push(text(P.x + P.w / 2, P.y + 56, `${s.artist[0]} (${s.artist[2]}–${s.artist[3]})`, { size: 14, fill: pc, anchor: 'middle', font: FONT.engraved }));
  o.push(text(P.x + P.w / 2, P.y + 80, `Oil on canvas, ${has('placard') ? s.fx.lateYear : s.year}`, { size: 14, fill: pc, anchor: 'middle', font: FONT.old }));
  return o.join('');
}

function regions(s: PaintSpec, flaw: string): Rect[] {
  switch (flaw) {
    case 'shadow': {
      const t = s.trees[s.fx.tree]!;
      return [{ x: t.x - 90, y: t.y - t.h, w: 180, h: t.h + 24 }];
    }
    case 'reflection':
      return [{ x: s.boat.x - 40, y: s.boat.y - 60, w: 80, h: 140 }];
    case 'glitter': {
      const gx = C.x + C.w - (s.sunX - C.x);
      return [{ x: gx - 40, y: HORIZON, w: 80, h: 110 }];
    }
    case 'anachronism':
      return [{ x: s.fx.plane.x - 60, y: s.fx.plane.y - 20, w: 84, h: 40 }];
    case 'signature':
    case 'uv-signature':
      return [textBox(C.x + C.w - 22, BOTTOM - 20, s.artist[1], 19, 'end', 0.5)];
    case 'placard':
      return [{ x: PLACARD.x + 40, y: PLACARD.y + 64, w: PLACARD.w - 80, h: 24 }];
    case 'craquelure':
      return [{ x: s.fx.crackGap.x, y: s.fx.crackGap.y, w: 140, h: 120 }];
    case 'uv-overpaint':
      return [{ x: s.fx.uvPatch.x - 50, y: s.fx.uvPatch.y - 40, w: 100, h: 80 }];
  }
  return [];
}

export const painting: ArtifactType<PaintSpec> = {
  kind: 'painting',
  label: 'Painting',
  category: 'Art',
  w: W,
  h: H,
  flaws,
  spec,
  render,
  regions,
  title: (s) => `“${s.title}”, ${s.artist[0]}`,
  facts: (s) => [`Artist: ${s.artist[0]}, ${s.artist[2]}–${s.artist[3]}`, `Signs as: “${s.artist[1]}”, lower right`],
};
