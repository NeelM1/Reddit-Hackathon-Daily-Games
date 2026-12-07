/** Shared data and drawing pieces for the data-driven document families. */
import { misspell, type Rng } from '../../rng';
import { FONT, MONO_W, esc, f1, monoBox, rosette, signature, star, text, wave, type Mode, type Rect } from '../kit';

/* ───────── world data (all fictional) ───────── */

export const STATES: { name: string; code: string; capital: string; counties: string[] }[] = [
  { name: 'Aldmere', code: 'AXM', capital: 'Port Eskel', counties: ['Eskeldale', 'Varrow', 'Moorhythe'] },
  { name: 'Corvania', code: 'CVR', capital: 'Valemoor', counties: ['Thorncastle', 'Lowmarch', 'Brennick'] },
  { name: 'Estrelle', code: 'XST', capital: 'Saint Brise', counties: ['Orlaine', 'Belcourt', 'Vasse'] },
  { name: 'Brisnia', code: 'BRZ', capital: 'Nordhaven', counties: ['Kelso Ridge', 'Fenwick', 'Allardyce'] },
  { name: 'Kestria', code: 'KSR', capital: 'Kellmark', counties: ['Havrel', 'Oskarby', 'Lindholm'] },
  { name: 'Halvenia', code: 'HLV', capital: 'Ardenford', counties: ['Greywater', 'Pellham', 'Stour'] },
  { name: 'Duvrana', code: 'DVR', capital: 'Lissel', counties: ['Marchmont', 'Coldbrook', 'Ennis'] },
  { name: 'Varlund', code: 'VRL', capital: 'Carroway', counties: ['Hightower', 'Wexley', 'Dunmore'] },
];
export const FIRST_F = ['Elena', 'Iris', 'Margit', 'Odette', 'Lucia', 'Nadia', 'Greta', 'Sabine', 'Rosa', 'Ingrid', 'Clara', 'Maren', 'Theodora', 'Ada', 'Vera', 'Lena'];
export const FIRST_M = ['Tomas', 'Jonah', 'Casimir', 'Anders', 'Felix', 'Bruno', 'Emil', 'Otto', 'Henrik', 'Lucan', 'Matteo', 'Pavel', 'Rupert', 'Silas', 'Viktor', 'Aurel'];
export const SURNAMES = ['Halloran', 'Vestergaard', 'Moretti', 'Okonkwo', 'Delacroix', 'Nakamura', 'Brandt', 'Kowalska', 'Ferreira', 'Lindqvist', 'Abernathy', 'Petrova', 'MacAllister', 'Szabo', 'Rossetti', 'Whitcombe', 'Achterberg', 'Dellacorte', 'Rasmussen', 'Thorvald'];
export const STREETS = ['Linden Row', 'Harbour Street', 'Cobbler Lane', 'Mill Road', 'Kingsgate', 'Orchard Way', 'Bellfounder Street', 'Quay Parade', 'Abbey Close', 'Weaver Street'];
export const FIRMS = ['Hartwell & Crane', 'Osgood, Pell & Vane', 'Marlowe Brothers', 'Thistlewood & Daughters', 'Ashcombe Lyle', 'Fairbrother & Kemp'];
export const BANKS = ['Ironbridge Savings Bank', 'Merchant Bank of Lissel', 'Northern Mutual Trust', 'Calder & Royce Bank', 'Granary Commercial Bank', 'Harbourside Credit Union'];
export const COMPANIES = ['Pellham Ironworks', 'Bluewater Shipping Co.', 'Corvine Optical', 'Halberd Typewriter Co.', 'Moorland Mills', 'Starling Aeroworks', 'Greywater Tannery', 'Lantern Press'];
export const OFFICIALS = ['A. Thornbury', 'M. Kessler', 'R. Okafor', 'J. Vandermeer', 'E. Castellan', 'P. Lindgren', 'H. Moreau', 'S. Achebe'];
export const UNIVERSITIES = ['University of Ardenford', 'Royal College of Valemoor', 'Kellmark Polytechnic', 'Saint Brise Conservatory', 'Nordhaven Institute of Technology'];
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export type Person = { first: string; last: string; sex: 'F' | 'M' };
export const person = (r: Rng): Person => {
  const sex = r.chance(0.5) ? 'F' : 'M';
  return { first: r.pick(sex === 'F' ? FIRST_F : FIRST_M), last: r.pick(SURNAMES), sex };
};
export const full = (p: Person) => `${p.first} ${p.last}`;

/* ───────── dates ───────── */

export type D = { y: number; m: number; d: number };
export const date = (r: Rng, y0: number, y1: number): D => ({ y: r.int(y0, y1), m: r.int(1, 12), d: r.int(1, 28) });
export const addYears = (d: D, n: number): D => ({ ...d, y: d.y + n });
export const addDays = (d: D, n: number): D => {
  const t = new Date(Date.UTC(d.y, d.m - 1, d.d) + n * 86400000);
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
};
export const cmp = (a: D, b: D) => a.y - b.y || a.m - b.m || a.d - b.d;
export const weekday = (d: D) => new Date(Date.UTC(d.y, d.m - 1, d.d)).getUTCDay();
export const dShort = (d: D) => `${String(d.d).padStart(2, '0')} ${MONTHS[d.m - 1]!.slice(0, 3).toUpperCase()} ${d.y}`;
export const dNum = (d: D) => `${String(d.d).padStart(2, '0')}.${String(d.m).padStart(2, '0')}.${d.y}`;
export const dLong = (d: D) => `${d.d} ${MONTHS[d.m - 1]} ${d.y}`;
const ORD = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth', 'thirteenth', 'fourteenth', 'fifteenth', 'sixteenth', 'seventeenth', 'eighteenth', 'nineteenth', 'twentieth', 'twenty-first', 'twenty-second', 'twenty-third', 'twenty-fourth', 'twenty-fifth', 'twenty-sixth', 'twenty-seventh', 'twenty-eighth'];
export const dWords = (d: D) => `the ${ORD[d.d]} day of ${MONTHS[d.m - 1]}, ${d.y}`;
export const monthStart = (d: D) => `${MONTHS[d.m - 1]} ${d.y} began on a ${DAYS[weekday({ ...d, d: 1 })]}`;

/* ───────── numbers ───────── */

/** Sum of digits mod 10, appended. */
export const withSumCheck = (digits: string) => digits + String([...digits].reduce((a, c) => a + Number(c), 0) % 10);
export const sumCheckOk = (n: string) => withSumCheck(n.slice(0, -1)) === n;
/** Luhn check digit appended. */
export const withLuhn = (digits: string) => {
  let sum = 0;
  [...digits].reverse().forEach((c, i) => {
    let v = Number(c);
    if (i % 2 === 0) {
      v *= 2;
      if (v > 9) v -= 9;
    }
    sum += v;
  });
  return digits + String((10 - (sum % 10)) % 10);
};
/** Bank routing number: weights 3-7-1, total divisible by 10. */
export const withRoutingCheck = (eight: string) => {
  const w = [3, 7, 1, 3, 7, 1, 3, 7];
  const s = [...eight].reduce((a, c, i) => a + Number(c) * w[i]!, 0);
  return eight + String((10 - (s % 10)) % 10);
};
export const digits = (r: Rng, n: number) => Array.from({ length: n }, () => r.int(0, 9)).join('');
/** Changes one digit (not the last) so the number looks plausible but no longer matches. */
export const bumpDigit = (n: string, r: Rng, keepLast = true) => {
  const idx = [...n].map((c, i) => (/\d/.test(c) && (!keepLast || i < n.length - 1) ? i : -1)).filter((i) => i >= 0);
  const i = r.pick(idx);
  const a = [...n];
  a[i] = String((Number(a[i]) + r.int(1, 8)) % 10);
  return a.join('');
};
/** Replaces the final check digit with a wrong one. */
export const breakCheck = (n: string, r: Rng) => n.slice(0, -1) + String((Number(n.slice(-1)) + r.int(1, 9)) % 10);

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
function below1000(n: number): string {
  const h = Math.floor(n / 100), rest = n % 100;
  const parts: string[] = [];
  if (h) parts.push(`${ONES[h]} Hundred`);
  if (rest) parts.push(rest < 20 ? ONES[rest]! : `${TENS[Math.floor(rest / 10)]}${rest % 10 ? '-' + ONES[rest % 10] : ''}`);
  return parts.join(' and ');
}
export function words(n: number): string {
  if (n === 0) return 'Zero';
  const th = Math.floor(n / 1000), rest = n % 1000;
  return [th ? `${below1000(th)} Thousand` : '', rest ? below1000(rest) : ''].filter(Boolean).join(' ');
}
export const money = (cents: number) => `${Math.floor(cents / 100).toLocaleString('en-US')}.${String(cents % 100).padStart(2, '0')}`;
export const moneyWords = (cents: number, unit = 'Crowns') => `${words(Math.floor(cents / 100))} ${unit} and ${String(cents % 100).padStart(2, '0')}/100`;

/** Misspells a word keeping its length (for typos that must fit the layout). */
export function typoSame(word: string, r: Rng): string {
  for (let i = 0; i < 12; i++) {
    const m = misspell(word, r);
    if (m.length === word.length && m !== word) return m;
  }
  return word.length > 2 ? word[0]! + word[2]! + word[1]! + word.slice(3) : word + 'e';
}
/** Misspells the longest word of a phrase. */
export function typoPhrase(s: string, r: Rng): string {
  const w = s.split(' ');
  let best = 0;
  w.forEach((x, i) => {
    if (x.replace(/[^A-Za-z]/g, '').length > w[best]!.replace(/[^A-Za-z]/g, '').length) best = i;
  });
  w[best] = typoSame(w[best]!, r);
  return w.join(' ');
}

/* ───────── palettes ───────── */

export type Pal = { paper: string; paper2: string; line: string; ink: string; head: string; accent: string };
export const PALETTES: Pal[] = [
  { paper: '#f4e8ea', paper2: '#e9d3d8', line: '#dcb6bf', ink: '#4e2132', head: '#7a2f4b', accent: '#b0566f' },
  { paper: '#e7eef3', paper2: '#d2e0ea', line: '#adc4d5', ink: '#1d3954', head: '#2b5878', accent: '#4f7ea3' },
  { paper: '#eaf1e6', paper2: '#d6e4cf', line: '#b6cda9', ink: '#24472a', head: '#386b3f', accent: '#5e9161' },
  { paper: '#f3eee1', paper2: '#e6dcc2', line: '#d4c298', ink: '#4c3816', head: '#7a5a21', accent: '#a98236' },
  { paper: '#eee9f3', paper2: '#ddd2e8', line: '#c2b2d6', ink: '#35244f', head: '#56397c', accent: '#8463ad' },
  { paper: '#f2ebe3', paper2: '#e4d6c6', line: '#cdb59b', ink: '#3d2a1c', head: '#6a3d24', accent: '#a05a33' },
  { paper: '#e6f0ef', paper2: '#cfe2e0', line: '#a9cbc7', ink: '#1d4040', head: '#2a6262', accent: '#3f8f8a' },
];
export const UV = { paper: '#150c29', paper2: '#1c1134', line: '#2e2352', ink: '#5e4f96', head: '#6b5ca8', accent: '#4a3c7a', val: '#7566b0', cyan: '#5ff6ff', yellow: '#e8ff5a', pink: '#ff6bd6', white: '#d8ecff' };
export const VAL = '#1b1b22';

export const colors = (p: Pal, mode: Mode) =>
  mode === 'uv'
    ? { paper: UV.paper, paper2: UV.paper2, line: UV.line, ink: UV.ink, head: UV.head, accent: UV.accent, val: UV.val, red: '#5a3f8a', blue: '#4c3f86' }
    : { paper: p.paper, paper2: p.paper2, line: p.line, ink: p.ink, head: p.head, accent: p.accent, val: VAL, red: '#a3271d', blue: '#23376e' };
export type Cols = ReturnType<typeof colors>;

/* ───────── drawing pieces ───────── */

export const defs = (idp: string, extra = '') =>
  `<defs><filter id="${idp}bl" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="3.2"/></filter>` +
  `<filter id="${idp}gl" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.6" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>` +
  `<filter id="${idp}gl2" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="9"/></filter>${extra}</defs>`;

/** Paper background with a gentle guilloche wash. */
export function paperBg(w: number, h: number, c: Cols, idp: string, r: Rng, rx = 14, wash = true): string {
  const g = `<linearGradient id="${idp}pg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c.paper}"/><stop offset="1" stop-color="${c.paper2}"/></linearGradient>`;
  let o = `<defs>${g}</defs><rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="${rx}" fill="url(#${idp}pg)"/>`;
  if (wash) {
    o += `<g fill="none" stroke="${c.line}" stroke-width="0.8" opacity="0.8">`;
    const period = r.pick([140, 170, 200]);
    for (let y = 30; y < h - 10; y += 34) o += `<path d="${wave(10, w - 10, y, 9, period, y * 0.05)}"/>`;
    o += `<path d="${rosette(w * r.range(0.45, 0.65), h * 0.5, r.pick([96, 105, 120]), r.pick([7, 9, 11]), r.range(14, 22), Math.min(w, h) / 360)}" opacity="0.6"/></g>`;
  }
  return o;
}

/** A row of microprint repeating a word; one run can carry a typo. Returns markup and the typo run's box. */
export function microRow(x0: number, x1: number, y: number, size: number, word: string, typo: string | null, typoIdx: number, fill: string): { svg: string; box: Rect } {
  const seg = `${word.toUpperCase()} `;
  const segW = seg.length * size * MONO_W;
  const runs = Math.max(1, Math.floor((x1 - x0) / segW));
  const idx = Math.min(runs - 1, typoIdx % runs);
  let svg = '';
  for (let i = 0; i < runs; i++) svg += text(x0 + i * segW, y, i === idx && typo ? `${typo.toUpperCase()} ` : seg, { size, fill, font: FONT.mono });
  return { svg, box: monoBox(x0 + idx * segW, y, seg.length, size) };
}

/** Embossed seal; `flip` lights it from the wrong side. */
export function emboss(cx: number, cy: number, r: number, c: Cols, uv: boolean, idp: string, flip: boolean, ring: string, icon: 'star' | 'crest' = 'star'): { svg: string; box: Rect } {
  const sh = flip ? -1 : 1;
  const ringId = `${idp}ring${Math.round(cx)}${Math.round(cy)}`;
  let o = `<circle cx="${f1(cx + 5 * sh)}" cy="${f1(cy + 5 * sh)}" r="${r}" fill="#000" opacity="${uv ? 0.5 : 0.28}" filter="url(#${idp}bl)"/>`;
  o += `<circle cx="${f1(cx)}" cy="${f1(cy)}" r="${r}" fill="${c.paper2}" opacity="0.96"/>`;
  o += `<circle cx="${f1(cx - 2 * sh)}" cy="${f1(cy - 2 * sh)}" r="${r - 3}" fill="none" stroke="${uv ? '#33285a' : '#ffffff'}" stroke-width="2.4" opacity="0.85"/>`;
  o += `<g fill="none" stroke="${c.ink}" stroke-width="0.8" opacity="0.7"><path d="${rosette(cx, cy, 40, 8, 13, (r * 0.62) / 40)}"/></g>`;
  o += `<path id="${ringId}" d="M${f1(cx - r * 0.78)} ${f1(cy)}a${f1(r * 0.78)} ${f1(r * 0.78)} 0 1 1 ${f1(r * 1.56)} 0a${f1(r * 0.78)} ${f1(r * 0.78)} 0 1 1 ${f1(-r * 1.56)} 0" fill="none"/>`;
  o += `<text font-family="${FONT.engraved}" font-size="${f1(r * 0.2)}" fill="${c.ink}" letter-spacing="1.2" opacity="0.85"><textPath href="#${ringId}">${esc(ring.toUpperCase())}</textPath></text>`;
  o += icon === 'star' ? `<path d="${star(cx, cy, r * 0.28)}" fill="${c.ink}" opacity="0.7"/>` : `<path d="M${f1(cx - r * 0.22)} ${f1(cy + r * 0.2)}L${f1(cx)} ${f1(cy - r * 0.28)}L${f1(cx + r * 0.22)} ${f1(cy + r * 0.2)}Z" fill="none" stroke="${c.ink}" stroke-width="2" opacity="0.7"/>`;
  return { svg: o, box: { x: cx - r - 6, y: cy - r - 6, w: 2 * r + 12, h: 2 * r + 12 } };
}

/** Round ink stamp (rubber stamp) with a date; slightly rotated. */
export function inkStamp(cx: number, cy: number, r: number, top: string, mid: string, bottom: string, ink: string, rot: number): { svg: string; box: Rect } {
  const o = `<g transform="rotate(${f1(rot)} ${f1(cx)} ${f1(cy)})" opacity="0.85"><circle cx="${f1(cx)}" cy="${f1(cy)}" r="${r}" fill="none" stroke="${ink}" stroke-width="3.2"/><circle cx="${f1(cx)}" cy="${f1(cy)}" r="${r - 7}" fill="none" stroke="${ink}" stroke-width="1.1"/>` +
    text(cx, cy - r * 0.32, top, { size: r * 0.22, fill: ink, anchor: 'middle', weight: 700, spacing: 1.5 }) +
    `<path d="M${f1(cx - r * 0.75)} ${f1(cy - r * 0.16)}H${f1(cx + r * 0.75)}M${f1(cx - r * 0.75)} ${f1(cy + r * 0.3)}H${f1(cx + r * 0.75)}" stroke="${ink}" stroke-width="1.2"/>` +
    text(cx, cy + r * 0.18, mid, { size: r * 0.24, fill: ink, anchor: 'middle', font: FONT.mono, weight: 700 }) +
    text(cx, cy + r * 0.58, bottom, { size: r * 0.15, fill: ink, anchor: 'middle', spacing: 1 }) +
    '</g>';
  return { svg: o, box: { x: cx - r - 8, y: cy - r - 8, w: 2 * r + 16, h: 2 * r + 16 } };
}

/** Rectangular rubber stamp (PAID, RECEIVED, VOID...). */
export function boxStamp(cx: number, cy: number, w: number, word: string, sub: string, ink: string, rot: number): { svg: string; box: Rect } {
  const h = sub ? w * 0.42 : w * 0.3;
  const o = `<g transform="rotate(${f1(rot)} ${f1(cx)} ${f1(cy)})" opacity="0.82"><rect x="${f1(cx - w / 2)}" y="${f1(cy - h / 2)}" width="${f1(w)}" height="${f1(h)}" rx="6" fill="none" stroke="${ink}" stroke-width="3.4"/>` +
    text(cx, cy + (sub ? -h * 0.02 : h * 0.16), word, { size: w * 0.16, fill: ink, anchor: 'middle', weight: 700, spacing: 3 }) +
    (sub ? text(cx, cy + h * 0.32, sub, { size: w * 0.085, fill: ink, anchor: 'middle', font: FONT.mono, weight: 700 }) : '') +
    '</g>';
  return { svg: o, box: { x: cx - w / 2 - 10, y: cy - h / 2 - 14, w: w + 20, h: h + 28 } };
}

/** Signature over a line with a printed name and role beneath. */
export function signLine(x: number, y: number, w: number, name: string, role: string, c: Cols, r: Rng, signed = true): { svg: string; nameBox: Rect; box: Rect } {
  let o = signed ? `<path d="${signature(x + 8, y - 14, w * 0.7, r)}" fill="none" stroke="${c.blue}" stroke-width="1.7"/>` : '';
  o += `<path d="M${x} ${y}H${x + w}" stroke="${c.ink}" stroke-width="1"/>`;
  o += text(x, y + 16, name, { size: 13, fill: c.val, font: FONT.type });
  o += text(x, y + 30, role.toUpperCase(), { size: 9, fill: c.ink, spacing: 1.2 });
  return { svg: o, nameBox: { x, y: y + 3, w: Math.max(w, name.length * 8), h: 16 }, box: { x: x - 4, y: y - 40, w: w + 8, h: 74 } };
}

/** Labelled field: small caps label above a typed value. */
export function field(x: number, y: number, label: string, value: string, c: Cols, size = 18, font = FONT.type): { svg: string; box: Rect } {
  const svg = text(x, y - size - 2, label.toUpperCase(), { size: 9.5, fill: c.ink, spacing: 1.2 }) + text(x, y, value, { size, fill: c.val, font });
  return { svg, box: { x: x - 4, y: y - size * 0.95, w: Math.max(40, value.length * size * 0.62) + 8, h: size * 1.2 } };
}

/** Pseudo barcode drawn from a digit string, with the digits printed beneath. */
export function barcode(x: number, y: number, w: number, h: number, code: string, shown: string, c: Cols): { svg: string; box: Rect; digitsBox: Rect } {
  const pattern: number[] = [];
  for (const ch of code) {
    const v = ch.charCodeAt(0);
    for (let k = 0; k < 4; k++) pattern.push(1 + ((v >> k) & 1) * 2, 1 + ((v >> (k + 3)) & 1));
  }
  const total = pattern.reduce((a, b) => a + b, 0) + 8;
  const u = w / total;
  let o = '';
  let px = x + 4 * u;
  pattern.forEach((bw, i) => {
    if (i % 2 === 0) o += `<rect x="${f1(px)}" y="${f1(y)}" width="${f1(bw * u)}" height="${f1(h)}" fill="${c.val}"/>`;
    px += bw * u;
  });
  const size = Math.min(16, (w / shown.length) * 1.3);
  o += text(x + w / 2, y + h + size + 2, shown, { size, fill: c.val, font: FONT.mono, anchor: 'middle', spacing: 2 });
  return { svg: o, box: { x, y, w, h: h + size + 6 }, digitsBox: { x: x + w / 2 - (shown.length * (size * MONO_W + 2)) / 2 - 4, y: y + h + 2, w: shown.length * (size * MONO_W + 2) + 8, h: size + 6 } };
}

/** Front-facing head-and-shoulders portrait. */
export function portrait(x: number, y: number, w: number, h: number, hair: number, glasses: boolean, col: { skin: string; dark: string; bg: string; line: string }, outline = false): string {
  const cx = x + w / 2, k = w / 214;
  const S = (n: number) => f1(n * k);
  const X = (n: number) => f1(cx + n * k), Y = (n: number) => f1(y + n * k);
  const head = `<ellipse cx="${f1(cx)}" cy="${Y(118)}" rx="${S(50)}" ry="${S(64)}"`;
  const shoulders = `M${f1(x + 10 * k)} ${f1(y + h)}C${f1(x + 14 * k)} ${Y(220)} ${X(-60)} ${Y(196)} ${X(-24)} ${Y(188)}L${X(-22)} ${Y(166)}L${X(22)} ${Y(166)}L${X(24)} ${Y(188)}C${X(60)} ${Y(196)} ${f1(x + w - 14 * k)} ${Y(220)} ${f1(x + w - 10 * k)} ${f1(y + h)}Z`;
  const hairs = [
    `M${X(-54)} ${Y(118)}C${X(-60)} ${Y(40)} ${X(60)} ${Y(36)} ${X(54)} ${Y(112)}C${X(40)} ${Y(76)} ${X(-4)} ${Y(84)} ${X(-20)} ${Y(70)}C${X(-34)} ${Y(88)} ${X(-46)} ${Y(96)} ${X(-54)} ${Y(118)}Z`,
    `M${X(-58)} ${Y(150)}C${X(-70)} ${Y(30)} ${X(70)} ${Y(30)} ${X(58)} ${Y(150)}C${X(48)} ${Y(100)} ${X(36)} ${Y(80)} ${X(0)} ${Y(78)}C${X(-36)} ${Y(80)} ${X(-48)} ${Y(100)} ${X(-58)} ${Y(150)}Z`,
    `M${X(-50)} ${Y(100)}C${X(-46)} ${Y(46)} ${X(46)} ${Y(46)} ${X(50)} ${Y(100)}C${X(30)} ${Y(84)} ${X(-30)} ${Y(84)} ${X(-50)} ${Y(100)}Z`,
    `M${X(-56)} ${Y(132)}C${X(-66)} ${Y(36)} ${X(62)} ${Y(30)} ${X(56)} ${Y(122)}C${X(50)} ${Y(92)} ${X(20)} ${Y(70)} ${X(-30)} ${Y(82)}C${X(-44)} ${Y(96)} ${X(-50)} ${Y(112)} ${X(-56)} ${Y(132)}Z`,
  ];
  const ey = y + 116 * k;
  const eyes = `<ellipse cx="${X(-19)}" cy="${f1(ey)}" rx="${S(5)}" ry="${S(3.4)}"/><ellipse cx="${X(19)}" cy="${f1(ey)}" rx="${S(5)}" ry="${S(3.4)}"/>`;
  const lines = `<path d="M${X(-28)} ${f1(ey - 11 * k)}q${S(9)} ${S(-5)} ${S(17)} 0M${X(11)} ${f1(ey - 11 * k)}q${S(9)} ${S(-5)} ${S(17)} 0M${f1(cx)} ${f1(ey + 4 * k)}l${S(-4)} ${S(22)}l${S(6)} ${S(1)}M${X(-14)} ${f1(ey + 42 * k)}q${S(14)} ${S(7)} ${S(28)} 0" fill="none" stroke="${col.line}" stroke-width="${S(2.2)}" stroke-linecap="round"/>`;
  const specs = glasses
    ? `<g fill="none" stroke="${col.line}" stroke-width="${S(3)}"><circle cx="${X(-20)}" cy="${f1(ey)}" r="${S(13)}"/><circle cx="${X(20)}" cy="${f1(ey)}" r="${S(13)}"/><path d="M${X(-7)} ${f1(ey)}h${S(14)}M${X(-33)} ${f1(ey - 2 * k)}l${S(-15)} ${S(-4)}M${X(33)} ${f1(ey - 2 * k)}l${S(15)} ${S(-4)}"/></g>`
    : '';
  const hp = hairs[hair % hairs.length];
  if (outline) return `<g fill="none" stroke="${col.line}" stroke-width="${S(3)}">${head}/><path d="${shoulders}"/><path d="${hp}"/></g><g fill="${col.line}">${eyes}</g>${lines}${specs}`;
  return `<rect x="${f1(x)}" y="${f1(y)}" width="${f1(w)}" height="${f1(h)}" fill="${col.bg}"/><path d="${shoulders}" fill="${col.dark}"/>${head} fill="${col.skin}"/><path d="${hp}" fill="${col.dark}"/><g fill="${col.line}">${eyes}</g>${lines}${specs}`;
}

export const photoCols = (uv: boolean, tone: number) =>
  uv
    ? { skin: '#2a1f48', dark: '#211839', bg: '#1b1231', line: '#3e3168' }
    : { skin: ['#d8c3b0', '#c49c7c', '#9a6f50', '#e3cdbb'][tone % 4]!, dark: ['#3f3a36', '#5a4030', '#22201e', '#8a6a3a'][tone % 4]!, bg: '#e6e2dc', line: '#2d2a27' };

/** Glowing halo where ink was chemically erased and rewritten (UV only). */
export const erasureHalo = (b: Rect, idp: string) =>
  `<ellipse cx="${f1(b.x + b.w / 2)}" cy="${f1(b.y + b.h / 2)}" rx="${f1(b.w / 2 + 16)}" ry="${f1(b.h / 2 + 12)}" fill="${UV.white}" opacity="0.55" filter="url(#${idp}gl2)"/>`;

/** Scatter of fluorescent fibres (UV only). */
export function fibres(w: number, h: number, r: Rng, n = 36): string {
  const col = [UV.pink, UV.cyan, UV.yellow];
  let o = '<g fill="none" stroke-width="1.3" stroke-linecap="round" opacity="0.85">';
  for (let i = 0; i < n; i++) {
    const x = r.range(20, w - 20), y = r.range(20, h - 20), a = r.range(0, 6.28), l = r.range(8, 16);
    o += `<path d="M${f1(x)} ${f1(y)}l${f1(Math.cos(a) * l)} ${f1(Math.sin(a) * l)}" stroke="${col[i % 3]}"/>`;
  }
  return o + '</g>';
}

/** UV crest: a glowing emblem with N stars. */
export function uvCrest(cx: number, cy: number, r: number, stars: number, idp: string, color = UV.cyan): string {
  let o = `<g fill="none" stroke="${color}" stroke-width="2" filter="url(#${idp}gl)" opacity="0.9"><circle cx="${f1(cx)}" cy="${f1(cy)}" r="${f1(r)}"/><path d="M${f1(cx - r * 0.45)} ${f1(cy + r * 0.4)}L${f1(cx)} ${f1(cy - r * 0.5)}L${f1(cx + r * 0.45)} ${f1(cy + r * 0.4)}Z"/></g>`;
  for (let i = 0; i < stars; i++) {
    const a = Math.PI + (Math.PI * (i + 0.5)) / stars;
    o += `<path d="${star(cx + Math.cos(a) * r * 0.74, cy + Math.sin(a) * r * 0.74, r * 0.12)}" fill="${UV.yellow}" filter="url(#${idp}gl)"/>`;
  }
  return o;
}

export const UV_SYMBOLS = ['star', 'key', 'crown', 'anchor', 'bird'] as const;
export type UvSymbol = (typeof UV_SYMBOLS)[number];
export function uvSymbol(cx: number, cy: number, s: number, kind: UvSymbol, idp: string): string {
  const g = `fill="none" stroke="${UV.cyan}" stroke-width="${f1(s * 0.08)}" stroke-linecap="round" stroke-linejoin="round" filter="url(#${idp}gl)" opacity="0.85"`;
  const X = (n: number) => f1(cx + n * s), Y = (n: number) => f1(cy + n * s);
  switch (kind) {
    case 'star':
      return `<path d="${star(cx, cy, s * 0.5)}" ${g}/>`;
    case 'key':
      return `<g ${g}><circle cx="${X(-0.25)}" cy="${Y(0)}" r="${f1(s * 0.2)}"/><path d="M${X(-0.05)} ${Y(0)}H${X(0.5)}M${X(0.35)} ${Y(0)}V${Y(0.16)}M${X(0.48)} ${Y(0)}V${Y(0.2)}"/></g>`;
    case 'crown':
      return `<path d="M${X(-0.45)} ${Y(0.25)}L${X(-0.45)} ${Y(-0.25)}L${X(-0.2)} ${Y(0.02)}L${X(0)} ${Y(-0.32)}L${X(0.2)} ${Y(0.02)}L${X(0.45)} ${Y(-0.25)}L${X(0.45)} ${Y(0.25)}Z" ${g}/>`;
    case 'anchor':
      return `<g ${g}><circle cx="${X(0)}" cy="${Y(-0.36)}" r="${f1(s * 0.08)}"/><path d="M${X(0)} ${Y(-0.28)}V${Y(0.4)}M${X(-0.2)} ${Y(-0.15)}H${X(0.2)}M${X(-0.38)} ${Y(0.12)}Q${X(-0.3)} ${Y(0.42)} ${X(0)} ${Y(0.4)}Q${X(0.3)} ${Y(0.42)} ${X(0.38)} ${Y(0.12)}"/></g>`;
    case 'bird':
      return `<path d="M${X(-0.45)} ${Y(-0.05)}Q${X(-0.2)} ${Y(-0.35)} ${X(0)} ${Y(0.05)}Q${X(0.2)} ${Y(-0.35)} ${X(0.45)} ${Y(-0.05)}" ${g}/>`;
  }
}

/** Ornate double border for certificates. */
export function ornateBorder(w: number, h: number, c: Cols, style: number): string {
  let o = `<rect x="18" y="18" width="${w - 36}" height="${h - 36}" fill="none" stroke="${c.head}" stroke-width="3"/>`;
  o += `<rect x="30" y="30" width="${w - 60}" height="${h - 60}" fill="none" stroke="${c.head}" stroke-width="1"/>`;
  if (style % 3 === 0) {
    o += `<g fill="none" stroke="${c.accent}" stroke-width="0.9">`;
    for (let k = 0; k < 3; k++) {
      const ph = k * 2.1;
      o += `<path d="${wave(36, w - 36, 24, 5, 24, ph)}"/><path d="${wave(36, w - 36, h - 24, 5, 24, ph)}"/>`;
    }
    o += '</g>';
  } else if (style % 3 === 1) {
    for (const [x, y] of [[30, 30], [w - 30, 30], [30, h - 30], [w - 30, h - 30]] as [number, number][]) o += `<path d="${star(x, y, 13)}" fill="${c.accent}"/>`;
  } else {
    o += `<rect x="38" y="38" width="${w - 76}" height="${h - 76}" fill="none" stroke="${c.accent}" stroke-width="0.8" stroke-dasharray="2 4"/>`;
  }
  return o;
}

export const fmtCrown = (cents: number, sym: string) => `${sym}${money(cents)}`;
