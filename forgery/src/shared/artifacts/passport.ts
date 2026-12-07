/** Passport data page: printed fields, a machine-readable zone with real check digits, an entry stamp, UV ghost image. */
import { rng, misspell, type Rng } from '../rng';
import {
  FONT, MONO_W, f1, monoBox, rosette, signature, star, text, textBox, wave,
  type ArtifactType, type FlawDef, type Mode, type Rect,
} from './kit';

const W = 1000, H = 680;

const STATES: [string, string][] = [['Aldmere', 'AXM'], ['Corvania', 'CVR'], ['Estrelle', 'XST'], ['Brisnia', 'BRZ'], ['Kestria', 'KSR'], ['Halvenia', 'HLV'], ['Duvrana', 'DVR'], ['Marovel', 'MRV'], ['Varlund', 'VRL'], ['Isembard', 'ISB']];
const SURNAMES = ['HALLORAN', 'VESTERGAARD', 'MORETTI', 'OKONKWO', 'DELACROIX', 'NAKAMURA', 'BRANDT', 'KOWALSKA', 'FERREIRA', 'LINDQVIST', 'ABERNATHY', 'PETROVA', 'MACALLISTER', 'SZABO', 'ROSSETTI'];
const GIVEN_F = ['ELENA MARIE', 'IRIS', 'MARGIT', 'ODETTE', 'LUCIA', 'NADIA', 'GRETA', 'SABINE', 'ROSA LINN'];
const GIVEN_M = ['TOMAS', 'JONAH PETER', 'CASIMIR', 'ANDERS', 'FELIX AUGUST', 'BRUNO', 'EMIL', 'OTTO KARL'];
const PLACES = ['PORT ESKEL', 'VALEMOOR', 'SAINT BRISE', 'NORDHAVEN', 'KELLMARK', 'ARDENFORD', 'LISSEL', 'CARROWAY'];
const PORTS = ['HARBOUR OF LISSEL', 'NORDHAVEN AIRFIELD', 'CARROWAY RAIL', 'PORT ESKEL', 'VALEMOOR CROSSING'];
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const PALETTES = [
  { paper: '#f4e8ea', paper2: '#e9d3d8', line: '#d9b3bc', ink: '#5b2338', head: '#7a2f4b' },
  { paper: '#e7eef3', paper2: '#d2e0ea', line: '#abc3d4', ink: '#1f3b55', head: '#2b5878' },
  { paper: '#eaf1e6', paper2: '#d6e4cf', line: '#b3cba6', ink: '#264a2c', head: '#386b3f' },
  { paper: '#f3eee1', paper2: '#e6dcc2', line: '#d2c095', ink: '#4f3a17', head: '#7a5a21' },
];
const STAMP_INKS = ['#5b3fa0', '#b0362b', '#1f6b52', '#2a4f9c'];

type D = { y: number; m: number; d: number };
export type PassSpec = {
  seed: number;
  state: string;
  code: string;
  surname: string;
  given: string;
  sex: 'F' | 'M';
  dob: D;
  issue: D;
  place: string;
  docNo: string;
  pal: (typeof PALETTES)[number];
  glasses: boolean;
  hair: number;
  stars: number;
  stamp: { port: string; date: D; ink: string; rot: number; shape: number };
  fx: { name: string; dobDigit: number; expYears: number; stampDate: D; micro: string; microIdx: number; uvStars: number };
};

const fmt = (d: D) => `${String(d.d).padStart(2, '0')} ${MONTHS[d.m - 1]} ${d.y}`;
const yymmdd = (d: D) => `${String(d.y % 100).padStart(2, '0')}${String(d.m).padStart(2, '0')}${String(d.d).padStart(2, '0')}`;

/** ICAO 9303 check digit (weights 7, 3, 1). */
export function mrzCheck(s: string): string {
  const w = [7, 3, 1];
  let sum = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    const v = c === '<' ? 0 : /\d/.test(c) ? Number(c) : c.charCodeAt(0) - 55;
    sum += v * w[i % 3]!;
  }
  return String(sum % 10);
}

const flaws: FlawDef[] = [
  { id: 'mrz-check', group: 'mrz2', name: 'Botch the number check digit', rule: 'In the bottom code, the digit right after the passport number is its check digit (weights 7-3-1, letters A=10…Z=35; the Tools tab can compute it).', reveal: "The passport number's check digit in the code is wrong." },
  { id: 'mrz-dob', group: 'mrz2', name: 'Alter the coded birth date', rule: 'The birth date in the bottom code (YYMMDD) matches the printed date of birth.', reveal: 'The birth date in the code doesn\'t match the printed one.' },
  { id: 'mrz-name', name: 'Misspell the coded surname', rule: 'The surname in the bottom code is spelled the same as the printed surname.', reveal: 'The surname in the code is spelled differently.' },
  { id: 'expiry', name: 'Stretch the expiry date', rule: 'A passport expires exactly ten years after its date of issue, on the same day.', reveal: 'The expiry date isn\'t ten years after issue.' },
  { id: 'stamp-date', name: 'Backdate the entry stamp', rule: 'Entry stamps are dated on or after the date of issue.', reveal: 'The entry stamp is dated before the passport was issued.' },
  { id: 'shadow', name: 'Flip the seal emboss', rule: 'The embossed seal is lit from the upper left, so its shadow falls down and to the right.', reveal: "The seal's emboss shadow falls the wrong way." },
  { id: 'microtext', name: 'Corrupt the microtext', rule: "The microtext line under the signature repeats the state's name, spelled correctly.", reveal: 'One run of the signature microtext is misspelled.' },
  { id: 'uv-ghost', uv: true, name: 'Doctor the ghost image', rule: "Under UV, a ghost copy of the holder's photo appears on the right. It matches the main photo exactly.", reveal: "The UV ghost image doesn't match the photo." },
  { id: 'uv-crest', uv: true, name: 'Miscount the crest stars', rule: 'Under UV, the national crest glows over the photo with the number of stars given in the reference facts.', reveal: 'The UV crest has the wrong number of stars.' },
];

const PHOTO = { x: 52, y: 118, w: 214, h: 276 };
const SEAL = { cx: 252, cy: 384, r: 46 };
const GHOST = { x: 862, y: 140, w: 92, h: 120 };
const MRZ = { size: 27, y1: 578, y2: 624 };
const MRZ_X = (W - 44 * MRZ.size * MONO_W) / 2;
const STAMP = { cx: 790, cy: 444 };
const MICRO = { x0: 56, x1: 266, y: 474, size: 6 };
const COL1 = 300, COL2 = 640;
const ROW = { top: 140, surname: 196, given: 250, nat: 304, dob: 358, issue: 412, expiry: 466 };

function addYears(d: D, n: number): D {
  return { ...d, y: d.y + n };
}

function spec(seed: number): PassSpec {
  const r = rng(seed);
  const [state, code] = r.pick(STATES);
  const issue: D = { y: r.int(1956, 1984), m: r.int(1, 12), d: r.int(1, 28) };
  const dob: D = { y: issue.y - r.int(19, 52), m: r.int(1, 12), d: r.int(1, 28) };
  const surname = r.pick(SURNAMES);
  const docNo = String.fromCharCode(65 + r.int(0, 25)) + Array.from({ length: 7 }, () => r.int(0, 9)).join('');
  const stampDate: D = { y: issue.y + r.int(1, 8), m: r.int(1, 12), d: r.int(1, 28) };
  const backDate: D = { y: issue.y - r.int(1, 3), m: r.int(1, 12), d: r.int(1, 28) };
  const stars = r.int(3, 7);
  let name = misspell(surname, r);
  if (name === surname) name = surname.slice(0, -1) + 'S';
  const microSeg = `${state.toUpperCase()} `;
  const sex: 'F' | 'M' = r.chance(0.5) ? 'F' : 'M';
  const given = r.pick(sex === 'F' ? GIVEN_F : GIVEN_M);
  return {
    seed,
    state,
    code,
    surname,
    given,
    sex,
    dob,
    issue,
    place: r.pick(PLACES),
    docNo,
    pal: r.pick(PALETTES),
    glasses: r.chance(0.5),
    hair: r.int(0, 2),
    stars,
    stamp: { port: r.pick(PORTS), date: stampDate, ink: r.pick(STAMP_INKS), rot: r.range(-16, 12), shape: r.int(0, 1) },
    fx: {
      name,
      dobDigit: r.int(0, 5),
      expYears: r.pick([9, 11, 12, 8]),
      stampDate: backDate,
      micro: misspellKeep(microSeg.trim(), r) + ' ',
      microIdx: r.int(0, 2),
      uvStars: stars + (r.chance(0.5) || stars === 3 ? 1 : -1),
    },
  };
}

function misspellKeep(w: string, r: Rng) {
  for (let i = 0; i < 10; i++) {
    const m = misspell(w, r);
    if (m.length === w.length && m !== w) return m;
  }
  return w.split('').reverse().join('');
}

function mrzLines(s: PassSpec, has: (f: string) => boolean) {
  const surname = (has('mrz-name') ? s.fx.name : s.surname).replace(/ /g, '<');
  const l1 = `P<${s.code}${surname}<<${s.given.replace(/ /g, '<')}`.padEnd(44, '<').slice(0, 44);
  const doc = s.docNo.padEnd(9, '<');
  let docCheck = mrzCheck(doc);
  if (has('mrz-check')) docCheck = String((Number(docCheck) + 4 + (s.seed % 4)) % 10);
  let dob = yymmdd(s.dob);
  if (has('mrz-dob')) {
    const i = s.fx.dobDigit;
    const ds = [...dob];
    ds[i] = String((Number(ds[i]) + (i === 2 || i === 4 ? 1 : 3)) % 10);
    // keep month/day plausible
    if (Number(ds[2]! + ds[3]!) > 12 || Number(ds[2]! + ds[3]!) < 1) ds[3] = String((Number(ds[3]) + 1) % 10), ds[2] = '0';
    if (Number(ds[4]! + ds[5]!) > 28 || Number(ds[4]! + ds[5]!) < 1) ds[4] = '1';
    dob = ds.join('');
    if (dob === yymmdd(s.dob)) dob = dob.slice(0, 5) + String((Number(dob[5]) + 1) % 10);
  }
  const exp = yymmdd(expiryOf(s, has));
  const opt = '<'.repeat(14);
  const body = `${doc}${docCheck}${s.code}${dob}${mrzCheck(dob)}${s.sex}${exp}${mrzCheck(exp)}${opt}${mrzCheck(opt)}`;
  const composite = mrzCheck(`${doc}${docCheck}${dob}${mrzCheck(dob)}${exp}${mrzCheck(exp)}${opt}${mrzCheck(opt)}`);
  return [l1, (body + composite).slice(0, 44)] as const;
}

const expiryOf = (s: PassSpec, has: (f: string) => boolean) => addYears(s.issue, has('expiry') ? s.fx.expYears : 10);

/** Front-facing head-and-shoulders portrait inside a box. */
function portrait(x: number, y: number, w: number, h: number, s: PassSpec, glasses: boolean, col: { skin: string; dark: string; bg: string; line: string }, outlineOnly = false): string {
  const cx = x + w / 2, k = w / 214;
  const S = (n: number) => f1(n * k);
  const head = `<ellipse cx="${f1(cx)}" cy="${f1(y + 118 * k)}" rx="${S(50)}" ry="${S(64)}"`;
  const shoulders = `M${f1(x + 10 * k)} ${f1(y + h)}C${f1(x + 14 * k)} ${f1(y + 220 * k)} ${f1(cx - 60 * k)} ${f1(y + 196 * k)} ${f1(cx - 24 * k)} ${f1(y + 188 * k)}L${f1(cx - 22 * k)} ${f1(y + 166 * k)}L${f1(cx + 22 * k)} ${f1(y + 166 * k)}L${f1(cx + 24 * k)} ${f1(y + 188 * k)}C${f1(cx + 60 * k)} ${f1(y + 196 * k)} ${f1(x + w - 14 * k)} ${f1(y + 220 * k)} ${f1(x + w - 10 * k)} ${f1(y + h)}Z`;
  const hairs = [
    `M${f1(cx - 54 * k)} ${f1(y + 118 * k)}C${f1(cx - 60 * k)} ${f1(y + 40 * k)} ${f1(cx + 60 * k)} ${f1(y + 36 * k)} ${f1(cx + 54 * k)} ${f1(y + 112 * k)}C${f1(cx + 40 * k)} ${f1(y + 76 * k)} ${f1(cx - 4 * k)} ${f1(y + 84 * k)} ${f1(cx - 20 * k)} ${f1(y + 70 * k)}C${f1(cx - 34 * k)} ${f1(y + 88 * k)} ${f1(cx - 46 * k)} ${f1(y + 96 * k)} ${f1(cx - 54 * k)} ${f1(y + 118 * k)}Z`,
    `M${f1(cx - 58 * k)} ${f1(y + 150 * k)}C${f1(cx - 70 * k)} ${f1(y + 30 * k)} ${f1(cx + 70 * k)} ${f1(y + 30 * k)} ${f1(cx + 58 * k)} ${f1(y + 150 * k)}C${f1(cx + 48 * k)} ${f1(y + 100 * k)} ${f1(cx + 36 * k)} ${f1(y + 80 * k)} ${f1(cx)} ${f1(y + 78 * k)}C${f1(cx - 36 * k)} ${f1(y + 80 * k)} ${f1(cx - 48 * k)} ${f1(y + 100 * k)} ${f1(cx - 58 * k)} ${f1(y + 150 * k)}Z`,
    `M${f1(cx - 50 * k)} ${f1(y + 100 * k)}C${f1(cx - 46 * k)} ${f1(y + 46 * k)} ${f1(cx + 46 * k)} ${f1(y + 46 * k)} ${f1(cx + 50 * k)} ${f1(y + 100 * k)}C${f1(cx + 30 * k)} ${f1(y + 84 * k)} ${f1(cx - 30 * k)} ${f1(y + 84 * k)} ${f1(cx - 50 * k)} ${f1(y + 100 * k)}Z`,
  ];
  const ey = y + 116 * k;
  const face = [
    `<ellipse cx="${f1(cx - 19 * k)}" cy="${f1(ey)}" rx="${S(5)}" ry="${S(3.4)}"/>`,
    `<ellipse cx="${f1(cx + 19 * k)}" cy="${f1(ey)}" rx="${S(5)}" ry="${S(3.4)}"/>`,
  ].join('');
  const lines = `<path d="M${f1(cx - 28 * k)} ${f1(ey - 11 * k)}q${S(9)} ${S(-5)} ${S(17)} 0M${f1(cx + 11 * k)} ${f1(ey - 11 * k)}q${S(9)} ${S(-5)} ${S(17)} 0M${f1(cx)} ${f1(ey + 4 * k)}l${S(-4)} ${S(22)}l${S(6)} ${S(1)}M${f1(cx - 14 * k)} ${f1(ey + 42 * k)}q${S(14)} ${S(7)} ${S(28)} 0" fill="none" stroke="${col.line}" stroke-width="${S(2.2)}" stroke-linecap="round"/>`;
  const specs = glasses
    ? `<g fill="none" stroke="${col.line}" stroke-width="${S(3)}"><circle cx="${f1(cx - 20 * k)}" cy="${f1(ey)}" r="${S(13)}"/><circle cx="${f1(cx + 20 * k)}" cy="${f1(ey)}" r="${S(13)}"/><path d="M${f1(cx - 7 * k)} ${f1(ey)}h${S(14)}M${f1(cx - 33 * k)} ${f1(ey - 2 * k)}l${S(-15)} ${S(-4)}M${f1(cx + 33 * k)} ${f1(ey - 2 * k)}l${S(15)} ${S(-4)}"/></g>`
    : '';
  if (outlineOnly) {
    return `<g fill="none" stroke="${col.line}" stroke-width="${S(3)}">${head}/><path d="${shoulders}"/><path d="${hairs[s.hair]}"/></g><g fill="${col.line}">${face}</g>${lines}${specs}`;
  }
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${col.bg}"/><path d="${shoulders}" fill="${col.dark}"/>${head} fill="${col.skin}"/><path d="${hairs[s.hair]}" fill="${col.dark}"/><g fill="${col.line}">${face}</g>${lines}${specs}`;
}

function stampSvg(s: PassSpec, date: D, ink: string): string {
  const { cx, cy } = STAMP;
  const o: string[] = [`<g transform="rotate(${f1(s.stamp.rot)} ${cx} ${cy})" opacity="0.88">`];
  if (s.stamp.shape === 0) {
    o.push(`<rect x="${cx - 104}" y="${cy - 52}" width="208" height="104" rx="10" fill="none" stroke="${ink}" stroke-width="3.5"/>`);
    o.push(`<rect x="${cx - 96}" y="${cy - 44}" width="192" height="88" rx="6" fill="none" stroke="${ink}" stroke-width="1.2"/>`);
    o.push(text(cx, cy - 20, 'ADMITTED', { size: 20, fill: ink, anchor: 'middle', weight: 700, spacing: 3 }));
    o.push(text(cx, cy + 8, fmt(date), { size: 20, fill: ink, anchor: 'middle', font: FONT.mono, weight: 700 }));
    o.push(text(cx, cy + 32, s.stamp.port, { size: 11, fill: ink, anchor: 'middle', spacing: 1 }));
  } else {
    o.push(`<circle cx="${cx}" cy="${cy}" r="64" fill="none" stroke="${ink}" stroke-width="3.5"/><circle cx="${cx}" cy="${cy}" r="56" fill="none" stroke="${ink}" stroke-width="1.2"/>`);
    o.push(text(cx, cy - 22, 'ENTRY', { size: 18, fill: ink, anchor: 'middle', weight: 700, spacing: 3 }));
    o.push(`<path d="M${cx - 50} ${cy - 12}H${cx + 50}M${cx - 50} ${cy + 20}H${cx + 50}" stroke="${ink}" stroke-width="1.4"/>`);
    o.push(text(cx, cy + 10, fmt(date), { size: 17, fill: ink, anchor: 'middle', font: FONT.mono, weight: 700 }));
    o.push(text(cx, cy + 38, s.stamp.port.split(' ').slice(-1)[0]!, { size: 11, fill: ink, anchor: 'middle', spacing: 1 }));
  }
  o.push('</g>');
  return o.join('');
}

function render(s: PassSpec, flawList: readonly string[], mode: Mode, idp: string): string {
  const has = (f: string) => flawList.includes(f);
  const uv = mode === 'uv';
  const P = s.pal;
  const paper = uv ? '#150c29' : P.paper, paper2 = uv ? '#1c1134' : P.paper2;
  const line = uv ? '#2e2352' : P.line, ink = uv ? '#5e4f96' : P.ink, head = uv ? '#6b5ca8' : P.head;
  const val = uv ? '#7566b0' : '#1d1d24';
  const o: string[] = [];
  o.push(`<defs><linearGradient id="${idp}pg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${paper}"/><stop offset="1" stop-color="${paper2}"/></linearGradient>
<filter id="${idp}bl" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="3.2"/></filter>
<filter id="${idp}gl" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.6" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
<clipPath id="${idp}ph"><rect x="${PHOTO.x}" y="${PHOTO.y}" width="${PHOTO.w}" height="${PHOTO.h}"/></clipPath></defs>`);
  o.push(`<rect x="2" y="2" width="${W - 4}" height="${H - 4}" rx="20" fill="url(#${idp}pg)"/>`);
  o.push(`<g fill="none" stroke="${line}" stroke-width="0.8">`);
  for (let i = 0; i < 14; i++) o.push(`<path d="${wave(20, 980, 40 + i * 34, 10, 160 + (i % 3) * 20, i)}"/>`);
  o.push(`<path d="${rosette(620, 300, 105, 9, 20, 1.6)}" opacity="0.7"/></g>`);

  // header
  o.push(text(52, 70, `REPUBLIC OF ${s.state.toUpperCase()}`, { size: 26, fill: head, weight: 700, spacing: 2 }));
  o.push(text(948, 70, 'PASSPORT', { size: 26, fill: head, weight: 700, anchor: 'end', spacing: 6 }));
  o.push(text(948, 92, 'PASSEPORT · REISEPASS', { size: 11, fill: head, anchor: 'end', spacing: 2 }));
  o.push(`<path d="M52 100H948" stroke="${head}" stroke-width="1.6"/>`);

  // photo
  const pcol = uv
    ? { skin: '#2a1f48', dark: '#211839', bg: '#1b1231', line: '#3e3168' }
    : { skin: '#c9bfb4', dark: '#4a443f', bg: '#e6e2dc', line: '#2d2a27' };
  o.push(`<g clip-path="url(#${idp}ph)">${portrait(PHOTO.x, PHOTO.y, PHOTO.w, PHOTO.h, s, s.glasses, pcol)}</g>`);
  o.push(`<rect x="${PHOTO.x}" y="${PHOTO.y}" width="${PHOTO.w}" height="${PHOTO.h}" fill="none" stroke="${ink}" stroke-width="1.5"/>`);

  // UV crest over the photo
  if (uv) {
    const n = has('uv-crest') ? s.fx.uvStars : s.stars;
    const ccx = PHOTO.x + PHOTO.w / 2, ccy = PHOTO.y + 140;
    o.push(`<g fill="none" stroke="#5ff6ff" stroke-width="2" filter="url(#${idp}gl)" opacity="0.9"><circle cx="${ccx}" cy="${ccy}" r="62"/><path d="M${ccx - 30} ${ccy + 26}L${ccx} ${ccy - 34}L${ccx + 30} ${ccy + 26}Z"/></g>`);
    for (let i = 0; i < n; i++) {
      const a = Math.PI + (Math.PI * (i + 0.5)) / n;
      o.push(`<path d="${star(ccx + Math.cos(a) * 46, ccy + 4 + Math.sin(a) * 46, 7)}" fill="#e8ff5a" filter="url(#${idp}gl)"/>`);
    }
  }

  // seal (embossed, overlapping the photo corner)
  const sh = has('shadow') ? -1 : 1;
  o.push(`<circle cx="${SEAL.cx + 5 * sh}" cy="${SEAL.cy + 5 * sh}" r="${SEAL.r}" fill="#000" opacity="${uv ? 0.5 : 0.3}" filter="url(#${idp}bl)"/>`);
  o.push(`<circle cx="${SEAL.cx}" cy="${SEAL.cy}" r="${SEAL.r}" fill="${uv ? '#1d1336' : P.paper2}" opacity="0.92"/>`);
  o.push(`<circle cx="${SEAL.cx - 2 * sh}" cy="${SEAL.cy - 2 * sh}" r="${SEAL.r - 3}" fill="none" stroke="${uv ? '#33285a' : '#ffffff'}" stroke-width="2.4" opacity="0.8"/>`);
  o.push(`<g fill="none" stroke="${ink}" stroke-width="0.8" opacity="0.8"><path d="${rosette(SEAL.cx, SEAL.cy, 40, 8, 13, 0.95)}"/></g>`);
  o.push(`<path d="${star(SEAL.cx, SEAL.cy, 13)}" fill="${ink}" opacity="0.75"/>`);

  // fields
  const label = (x: number, y: number, s1: string) => text(x, y, s1, { size: 10, fill: ink, spacing: 1.2 });
  const value = (x: number, y: number, s1: string, size = 19) => text(x, y, s1, { size, fill: val, font: FONT.type });
  const exp = expiryOf(s, has);
  o.push(label(COL1, ROW.top - 20, 'TYPE'), value(COL1, ROW.top, 'P'));
  o.push(label(COL1 + 80, ROW.top - 20, 'CODE'), value(COL1 + 80, ROW.top, s.code));
  o.push(label(COL2, ROW.top - 20, 'PASSPORT NO.'), value(COL2, ROW.top, s.docNo));
  o.push(label(COL1, ROW.surname - 20, 'SURNAME'), value(COL1, ROW.surname, s.surname, 22));
  o.push(label(COL1, ROW.given - 20, 'GIVEN NAMES'), value(COL1, ROW.given, s.given, 22));
  o.push(label(COL1, ROW.nat - 20, 'NATIONALITY'), value(COL1, ROW.nat, s.state.toUpperCase()));
  o.push(label(COL2, ROW.nat - 20, 'SEX'), value(COL2, ROW.nat, s.sex));
  o.push(label(COL1, ROW.dob - 20, 'DATE OF BIRTH'), value(COL1, ROW.dob, fmt(s.dob)));
  o.push(label(COL2, ROW.dob - 20, 'PLACE OF BIRTH'), value(COL2, ROW.dob, s.place));
  o.push(label(COL1, ROW.issue - 20, 'DATE OF ISSUE'), value(COL1, ROW.issue, fmt(s.issue)));
  o.push(label(COL2 - 0, ROW.issue - 20, 'AUTHORITY'), value(COL2, ROW.issue, 'MIN. OF STATE', 16));
  o.push(label(COL1, ROW.expiry - 20, 'DATE OF EXPIRY'), value(COL1, ROW.expiry, fmt(exp)));

  // holder signature + microtext
  const sr = rng(s.seed ^ 0x77);
  o.push(`<path d="${signature(70, 440, 170, sr)}" fill="none" stroke="${uv ? '#4c3f80' : '#23314f'}" stroke-width="1.8"/>`);
  o.push(text(52, 498, "HOLDER'S SIGNATURE", { size: 9, fill: ink, spacing: 1.2 }));
  const seg = `${s.state.toUpperCase()} `;
  const segW = seg.length * MICRO.size * MONO_W;
  for (let i = 0, x = MICRO.x0; x + segW <= MICRO.x1 + 1; i++, x += segW) {
    o.push(text(x, MICRO.y, has('microtext') && i === s.fx.microIdx ? s.fx.micro : seg, { size: MICRO.size, fill: ink, font: FONT.mono }));
  }

  // stamp
  o.push(stampSvg(s, has('stamp-date') ? s.fx.stampDate : s.stamp.date, uv ? '#4b3b80' : s.stamp.ink));

  // ghost image (UV only)
  if (uv) {
    o.push(`<g filter="url(#${idp}gl)" opacity="0.95">${portrait(GHOST.x, GHOST.y, GHOST.w, GHOST.h, s, has('uv-ghost') ? !s.glasses : s.glasses, { skin: '', dark: '', bg: '', line: '#ff6bd6' }, true)}</g>`);
  }

  // MRZ
  o.push(`<rect x="22" y="532" width="${W - 44}" height="122" rx="8" fill="${uv ? '#120a22' : '#fbfaf6'}" opacity="0.75"/>`);
  const [l1, l2] = mrzLines(s, has);
  o.push(text(MRZ_X, MRZ.y1, l1, { size: MRZ.size, fill: uv ? '#6455a0' : '#141414', font: FONT.mono }));
  o.push(text(MRZ_X, MRZ.y2, l2, { size: MRZ.size, fill: uv ? '#6455a0' : '#141414', font: FONT.mono }));

  return o.join('');
}

function regions(s: PassSpec, flaw: string): Rect[] {
  const mrz = (line: 1 | 2, from: number, len: number) => monoBox(MRZ_X + from * MRZ.size * MONO_W, line === 1 ? MRZ.y1 : MRZ.y2, len, MRZ.size);
  switch (flaw) {
    case 'mrz-check':
      return [mrz(2, 0, 10)];
    case 'mrz-dob':
      return [mrz(2, 13, 7), textBox(COL1, ROW.dob, fmt(s.dob), 19, 'start', 0.6)];
    case 'mrz-name':
      return [mrz(1, 5, s.surname.length), textBox(COL1, ROW.surname, s.surname, 22, 'start', 0.6)];
    case 'expiry':
      return [textBox(COL1, ROW.expiry, '00 MMM 0000', 19, 'start', 0.6), mrz(2, 21, 7)];
    case 'stamp-date':
      return [{ x: STAMP.cx - 110, y: STAMP.cy - 70, w: 220, h: 140 }];
    case 'shadow':
      return [{ x: SEAL.cx - SEAL.r - 8, y: SEAL.cy - SEAL.r - 8, w: SEAL.r * 2 + 16, h: SEAL.r * 2 + 16 }];
    case 'microtext': {
      const seg = `${s.state.toUpperCase()} `;
      return [monoBox(MICRO.x0 + s.fx.microIdx * seg.length * MICRO.size * MONO_W, MICRO.y, seg.length, MICRO.size)];
    }
    case 'uv-ghost':
      return [{ ...GHOST }];
    case 'uv-crest':
      return [{ x: PHOTO.x + PHOTO.w / 2 - 70, y: PHOTO.y + 70, w: 140, h: 140 }];
  }
  return [];
}

export const passport: ArtifactType<PassSpec> = {
  kind: 'passport',
  label: 'Passport',
  category: 'Travel',
  w: W,
  h: H,
  flaws,
  spec,
  render,
  regions,
  title: (s) => `Passport of ${s.given.split(' ')[0]![0]}${s.given.split(' ')[0]!.slice(1).toLowerCase()} ${s.surname[0]}${s.surname.slice(1).toLowerCase()}, Republic of ${s.state}`,
  facts: (s) => [`Issuing state: Republic of ${s.state} (code ${s.code})`, `Crest: ${s.stars} stars`, `Code layout, line 2: number · check · code · birth YYMMDD · check · sex · expiry YYMMDD · check`],
};

