/** Screen-printed concert poster: three inks on aged stock, a headliner with drop-shadow lettering. */
import { rng, misspell, type Rng } from '../rng';
import { FONT, blob, f1, star, text, textBox, type ArtifactType, type FlawDef, type Mode, type Rect } from './kit';

const W = 700, H = 1000;

const BANDS: [string, string][] = [
  ['THE VELVET', 'COMETS'], ['SILVER', 'MOTH'], ['MIDNIGHT', 'ORCHARD'], ['THE PAPER', 'LIONS'], ['ELECTRIC', 'WILLOW'],
  ['THE COPPER', 'TIDES'], ['JUNIPER', 'ENGINE'], ['THE HOLLOW', 'SAINTS'], ['CRIMSON', 'FERRY'], ['GOLDEN', 'HOUNDS'],
];
const SUPPORT = ['THE MARIGOLDS', 'DUSTY ROADS', 'LOW TIDE CHOIR', 'APRIL WIRE', 'THE STATIC KIDS', 'BLUE CANARY', 'HALF MOON BAND', 'THE LANTERNS'];
const VENUES: [string, string][] = [['THE ORPHEUM BALLROOM', 'LAKE CORWIN'], ['GRAND MERCURY HALL', 'PORT ESKEL'], ['THE FILLMORE ANNEX', 'SAN BRISA'], ['ROSEWOOD PAVILION', 'NORDHAVEN'], ['THE AVALON THEATRE', 'KELLMARK']];
const PRINTERS = ['HALVORSEN PRESS', 'BLUE DOOR PRINTS', 'ACME SHOW PRINT', 'MERIDIAN SCREEN CO.'];
const SHOPS = ['Halvorsen Records', 'The Groove Shack', 'Main St. Music', 'Spindle Records'];
const DAYS = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
const MONTHS = ['JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE', 'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER'];
const INKSETS = [
  { paper: '#efe2c6', a: '#d8452b', b: '#1f3a5f', c: '#f0ad2f', odd: '#3aa35b' },
  { paper: '#f1e6cf', a: '#2b6e6a', b: '#2a1f2d', c: '#e86f4b', odd: '#3b6fd8' },
  { paper: '#ece0c4', a: '#7c3f98', b: '#1c2a2f', c: '#f2c14e', odd: '#e0453a' },
  { paper: '#f0e4ca', a: '#c23b5a', b: '#163a3a', c: '#7fb8a4', odd: '#f2a13a' },
];

export type PosterSpec = {
  seed: number;
  band: [string, string];
  support: [string, string];
  venue: [string, string];
  date: { y: number; m: number; d: number; wd: number };
  doors: number;
  price: [string, string];
  printer: string;
  shop: string;
  inks: (typeof INKSETS)[number];
  art: number;
  rays: number;
  western: boolean;
  fx: { wd: number; doors: number; footer: string; year: number; odd: number; patch: { x: number; y: number }; venueTypo: string };
};

const flaws: FlawDef[] = [
  { id: 'weekday', name: 'Get the weekday wrong', rule: 'The weekday printed on the poster matches the date (see the calendar in the reference facts).', reveal: 'The weekday doesn\'t match the date.' },
  { id: 'doors', name: 'Swap the door time', rule: 'Doors open before the show starts.', reveal: 'Doors open after the show starts.' },
  { id: 'footer', name: 'Misspell the band in the footer', rule: "The band's name is spelled the same everywhere on the poster.", reveal: "The band's name is misspelled in the small print." },
  { id: 'shadow', name: 'Flip a lettering shadow', rule: 'All lettering shadows fall the same way.', reveal: 'One line of the headline casts its shadow the other way.' },
  { id: 'ink', name: 'Use a fourth ink', rule: 'Printed in exactly three inks: every colour on the poster appears in the ink bar at the bottom.', reveal: 'One star is printed in a fourth ink.' },
  { id: 'imprint', name: 'Misdate the imprint', rule: "The printer's imprint year matches the year of the show.", reveal: "The printer's imprint has the wrong year." },
  { id: 'uv-patch', uv: true, name: 'Patch it with modern paper', rule: 'Under UV, vintage stock stays dark. Modern paper with brighteners glows blue-white.', reveal: 'Under UV, a modern paper repair glows.' },
  { id: 'uv-stamp', uv: true, name: 'Fake the venue stamp', rule: "Under UV, the venue's invisible-ink stamp in the lower margin spells the venue's name correctly.", reveal: 'The invisible venue stamp is misspelled.' },
];

const HEAD = { y1: 150, y2: 258, size: 108 };
const SH = 7;
const STARS: [number, number, number][] = [[70, 70, 16], [630, 70, 16], [60, 300, 12], [640, 300, 12]];
const L = { support: 568, date: 640, venue: 700, city: 734, times: 784, price: 818, footer: 878, imprint: 968, stamp: 930 };

function weekdayOf(y: number, m: number, d: number) {
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

function spec(seed: number): PosterSpec {
  const r = rng(seed);
  const y = r.int(1964, 1979), m = r.int(1, 12), d = r.int(1, 28);
  const wd = weekdayOf(y, m, d);
  const band = r.pick(BANDS);
  const sup = r.shuffle(SUPPORT);
  const doors = r.int(6, 8);
  const adv = r.int(2, 5);
  const venue = r.pick(VENUES);
  return {
    seed,
    band,
    support: [sup[0]!, sup[1]!],
    venue,
    date: { y, m, d, wd },
    doors,
    price: [`$${adv}.50`, `$${adv + 1}.00`],
    printer: r.pick(PRINTERS),
    shop: r.pick(SHOPS),
    inks: r.pick(INKSETS),
    art: r.int(0, 1),
    rays: r.pick([18, 24, 30]),
    western: r.chance(0.5),
    fx: {
      wd: (wd + r.int(1, 6)) % 7,
      doors: doors + r.int(2, 3),
      footer: typo(band.join(' '), r),
      year: y + r.pick([-3, -2, 2, 3, 4]),
      odd: r.int(0, 3),
      patch: { x: r.range(120, 580), y: r.range(320, 520) },
      venueTypo: typo(venue[0], r),
    },
  };
}

function typo(s: string, r: Rng) {
  const words = s.split(' ');
  const i = words.findIndex((w, j) => j === words.length - 1 || w.length >= 5);
  for (let k = 0; k < 10; k++) {
    const m = misspell(words[i]!, r);
    if (m !== words[i] && m.length === words[i]!.length) {
      words[i] = m;
      return words.join(' ');
    }
  }
  words[i] = words[i]! + words[i]!.slice(-1);
  return words.join(' ');
}

const hour = (h: number) => `${h > 12 ? h - 12 : h} PM`;

function render(s: PosterSpec, flawList: readonly string[], mode: Mode, idp: string): string {
  const has = (f: string) => flawList.includes(f);
  const uv = mode === 'uv';
  const I = s.inks;
  const paper = uv ? '#120b20' : I.paper;
  const A = uv ? '#3a2c60' : I.a, B = uv ? '#2a2048' : I.b, Cc = uv ? '#4a3b78' : I.c;
  const o: string[] = [];
  const r = rng(s.seed ^ 0x2d);
  o.push(`<defs>
<pattern id="${idp}dots" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(30)"><circle cx="4.5" cy="4.5" r="2.4" fill="${B}"/></pattern>
<pattern id="${idp}dots2" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(30)"><circle cx="4.5" cy="4.5" r="1.3" fill="${B}"/></pattern>
<radialGradient id="${idp}age" cx="0.5" cy="0.45" r="0.8"><stop offset="0.55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="${uv ? '#000' : '#6b4a1a'}" stop-opacity="${uv ? 0.5 : 0.22}"/></radialGradient>
<clipPath id="${idp}sun"><circle cx="350" cy="420" r="150"/></clipPath>
<filter id="${idp}gl" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
<filter id="${idp}rough"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="${s.seed % 97}"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.4 0.9"/><feComposite in2="SourceGraphic" operator="in"/></filter>
</defs>`);
  o.push(`<rect width="${W}" height="${H}" fill="${paper}"/>`);
  // sunburst
  o.push(`<g fill="${Cc}" opacity="${uv ? 0.5 : 0.85}">`);
  for (let i = 0; i < s.rays; i++) {
    const a0 = (i / s.rays) * Math.PI * 2, a1 = a0 + Math.PI / s.rays;
    o.push(`<path d="M350 392L${f1(350 + Math.cos(a0) * 900)} ${f1(392 + Math.sin(a0) * 900)}L${f1(350 + Math.cos(a1) * 900)} ${f1(392 + Math.sin(a1) * 900)}Z"/>`);
  }
  o.push('</g>');
  o.push(`<rect x="0" y="536" width="${W}" height="${H - 536}" fill="${paper}"/>`);
  // sun disc + art (drawn at r=150 around 350,420, scaled into place)
  o.push(`<g transform="translate(350 392) scale(0.8) translate(-350 -420)">`);
  o.push(`<circle cx="350" cy="420" r="150" fill="${A}"/>`);
  o.push(`<g clip-path="url(#${idp}sun)"><rect x="200" y="420" width="300" height="160" fill="url(#${idp}dots2)"/><rect x="200" y="470" width="300" height="120" fill="url(#${idp}dots)"/></g>`);
  if (s.art === 0) {
    // guitar
    o.push(`<g transform="rotate(-28 350 430)" fill="${B}"><path d="M350 300L350 470" stroke="${B}" stroke-width="14"/><rect x="338" y="268" width="24" height="40" rx="4"/>` +
      `<path d="M350 430C300 430 300 470 318 488C292 506 296 562 350 562C404 562 408 506 382 488C400 470 400 430 350 430Z"/><circle cx="350" cy="490" r="12" fill="${A}"/>` +
      `<path d="M346 300V540M354 300V540" stroke="${Cc}" stroke-width="1.2"/></g>`);
  } else {
    // mountains + crescent
    o.push(`<path d="M196 520L270 420L310 460L370 360L440 470L470 440L506 520Z" fill="${B}"/><path d="M370 360L350 392L364 388L372 404L384 386L392 394Z" fill="${paper}"/>`);
    o.push(`<path d="M402 330a34 34 0 1 1 -10 -48a28 28 0 1 0 10 48Z" fill="${Cc}"/>`);
  }
  o.push('</g>');
  // headline with drop shadows
  const font = s.western ? FONT.western : FONT.poster;
  const size = s.western ? HEAD.size * 0.78 : HEAD.size;
  const fit = (str: string) => Math.min(size, (W - 80) / (str.length * (s.western ? 0.78 : 0.47)));
  const line = (str: string, y: number, dir: number) => {
    const sz = fit(str);
    return text(350 + SH * dir, y + SH, str, { size: sz, fill: B, anchor: 'middle', font, spacing: 2 }) + text(350, y, str, { size: sz, fill: A, anchor: 'middle', font, spacing: 2 });
  };
  o.push(`<rect x="34" y="${HEAD.y1 - 112}" width="${W - 68}" height="250" fill="${paper}" opacity="0.92"/>`);
  // stars
  STARS.forEach(([x, y, rr], i) => o.push(`<path d="${star(x, y, rr)}" fill="${has('ink') && i === s.fx.odd ? (uv ? '#4b3c7a' : I.odd) : B}"/>`));
  o.push(line(s.band[0], HEAD.y1, 1));
  o.push(line(s.band[1], HEAD.y2, has('shadow') ? -1 : 1));
  // lower block
  o.push(text(350, L.support - 34, 'WITH SPECIAL GUESTS', { size: 18, fill: A, anchor: 'middle', font: FONT.poster, spacing: 4 }));
  o.push(text(350, L.support, `${s.support[0]} · ${s.support[1]}`, { size: 32, fill: B, anchor: 'middle', font: FONT.poster, spacing: 1 }));
  o.push(`<rect x="60" y="${L.date - 40}" width="580" height="54" fill="${B}"/>`);
  const wd = DAYS[has('weekday') ? s.fx.wd : s.date.wd]!;
  o.push(text(350, L.date, `${wd} · ${MONTHS[s.date.m - 1]} ${s.date.d} · ${s.date.y}`, { size: 40, fill: paper, anchor: 'middle', font: FONT.poster, spacing: 2 }));
  o.push(text(350, L.venue, s.venue[0], { size: 40, fill: A, anchor: 'middle', font: FONT.poster, spacing: 2 }));
  o.push(text(350, L.city, s.venue[1], { size: 22, fill: B, anchor: 'middle', font: FONT.poster, spacing: 6 }));
  const doors = has('doors') ? s.fx.doors : s.doors;
  o.push(text(350, L.times, `DOORS ${hour(doors)}  ·  SHOW ${hour(s.doors + 1)}`, { size: 30, fill: B, anchor: 'middle', font: FONT.poster, spacing: 2 }));
  o.push(text(350, L.price, `${s.price[0]} ADVANCE  ·  ${s.price[1]} AT THE DOOR`, { size: 22, fill: A, anchor: 'middle', font: FONT.poster, spacing: 1 }));
  o.push(`<path d="M80 ${L.footer - 26}H620" stroke="${B}" stroke-width="2"/>`);
  const bandName = has('footer') ? s.fx.footer : s.band.join(' ');
  o.push(text(350, L.footer, `An evening with ${bandName} — tickets at ${s.shop}`, { size: 15, fill: B, anchor: 'middle', font: FONT.type }));
  o.push(text(350, L.footer + 22, 'No cameras · No refunds · All ages welcome', { size: 13, fill: B, anchor: 'middle', font: FONT.type }));
  // imprint + ink bar
  o.push(text(40, L.imprint, `PRINTED BY ${s.printer} · ${has('imprint') ? s.fx.year : s.date.y}`, { size: 11, fill: B, font: FONT.mono }));
  o.push(text(560, L.imprint, 'INKS', { size: 10, fill: B, font: FONT.mono, anchor: 'end' }));
  [A, B, Cc].forEach((c, i) => o.push(`<rect x="${570 + i * 30}" y="${L.imprint - 14}" width="24" height="16" fill="${c}"/>`));
  // registration marks
  for (const [x, y] of [[22, 22], [678, 22], [22, 978], [678, 978]] as [number, number][]) o.push(`<g stroke="${B}" stroke-width="1" fill="none" opacity="0.7"><circle cx="${x}" cy="${y}" r="6"/><path d="M${x - 10} ${y}H${x + 10}M${x} ${y - 10}V${y + 10}"/></g>`);
  // wear
  if (!uv) {
    o.push(`<rect width="${W}" height="${H}" fill="${paper}" filter="url(#${idp}rough)" opacity="0.22"/>`);
    for (let i = 0; i < 3; i++) o.push(`<path d="${blob(r.range(40, 660), r.range(40, 960), r.range(20, 40), r.range(14, 30), r, 0.3)}" fill="#8a6a2a" opacity="0.07"/>`);
    o.push(`<path d="M350 0V1000M0 500H700" stroke="#7a5a2a" stroke-width="1.2" opacity="0.18"/>`);
  }
  o.push(`<rect width="${W}" height="${H}" fill="url(#${idp}age)"/>`);
  if (uv) {
    o.push(text(350, L.stamp, has('uv-stamp') ? s.fx.venueTypo : s.venue[0], { size: 20, fill: '#5ff6ff', anchor: 'middle', font: FONT.type, extra: `opacity="0.85" filter="url(#${idp}gl)" transform="rotate(-3 350 ${L.stamp})"` }));
    o.push(`<rect x="200" y="${L.stamp - 26}" width="300" height="38" rx="6" fill="none" stroke="#5ff6ff" stroke-width="1.5" opacity="0.7" transform="rotate(-3 350 ${L.stamp})"/>`);
    if (has('uv-patch')) {
      const { x, y } = s.fx.patch;
      o.push(`<path d="${blob(x, y, 52, 40, rng(s.seed ^ 5), 0.22)}" fill="#c8e4ff" opacity="0.55" filter="url(#${idp}gl)"/>`);
    }
  }
  return o.join('');
}

function regions(s: PosterSpec, flaw: string): Rect[] {
  switch (flaw) {
    case 'weekday':
      return [{ x: 60, y: L.date - 40, w: 580, h: 54 }];
    case 'doors':
      return [{ x: 120, y: L.times - 30, w: 460, h: 38 }];
    case 'footer':
      return [{ x: 40, y: L.footer - 16, w: 620, h: 22 }];
    case 'shadow':
      return [{ x: 40, y: HEAD.y2 - 90, w: 620, h: 110 }];
    case 'ink': {
      const [x, y, rr] = STARS[s.fx.odd]!;
      return [{ x: x - rr - 6, y: y - rr - 6, w: 2 * rr + 12, h: 2 * rr + 12 }];
    }
    case 'imprint':
      return [textBox(40, L.imprint, `PRINTED BY ${s.printer} · 0000`, 11, 'start', 0.62)];
    case 'uv-patch':
      return [{ x: s.fx.patch.x - 58, y: s.fx.patch.y - 46, w: 116, h: 92 }];
    case 'uv-stamp':
      return [{ x: 196, y: L.stamp - 32, w: 308, h: 48 }];
  }
  return [];
}

export const poster: ArtifactType<PosterSpec> = {
  kind: 'poster',
  label: 'Concert poster',
  category: 'Art',
  w: W,
  h: H,
  flaws,
  spec,
  render,
  regions,
  title: (s) => `${s.band.join(' ')} at ${s.venue[0]
    .split(' ')
    .map((w) => w[0] + w.slice(1).toLowerCase())
    .join(' ')}, ${s.date.y}`,
  facts: (s) => {
    const first = weekdayOf(s.date.y, s.date.m, 1);
    const day = (n: string) => n[0] + n.slice(1).toLowerCase();
    return [`Headliner: ${s.band.join(' ')}`, `Calendar: ${day(MONTHS[s.date.m - 1]!)} ${s.date.y} began on a ${day(DAYS[first]!)}`, `Venue: ${s.venue[0]}, ${s.venue[1]}`];
  },
};
