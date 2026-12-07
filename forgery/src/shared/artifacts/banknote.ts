/** Banknote: engraved portrait, guilloche, serials with a check digit, microtext and UV security features. */
import { rng, misspell } from '../rng';
import {
  FONT, MONO_W, esc, f1, laurel, monoBox, rosette, signature, text, textBox, vwave, wave,
  type ArtifactType, type FlawDef, type Mode, type Rect,
} from './kit';

const W = 1000, H = 480;

const COUNTRIES = ['Aldmere', 'Corvania', 'Estrelle', 'Brisnia', 'Kestria', 'Halvenia', 'Duvrana', 'Marovel', 'Ostmark', 'Thessaly Minor', 'Varlund', 'Isembard'];
const CURRENCIES: [string, string][] = [['Crown', 'Crowns'], ['Florin', 'Florins'], ['Ducat', 'Ducats'], ['Thaler', 'Thalers'], ['Guilder', 'Guilders'], ['Sovereign', 'Sovereigns'], ['Krone', 'Kroner']];
const MOTTOS = ['LABOR OMNIA VINCIT', 'FIDES ET LABOR', 'VIRTUTE ET FIDE', 'NEC SPE NEC METU', 'PAX ET IUSTITIA', 'AUDENTES FORTUNA IUVAT', 'CONCORDIA DOMI FORIS PAX', 'SAPIENTIA ET VERITAS', 'FORTITUDINE VINCIMUS', 'UNITATE FORTIOR'];
const DENOMS: [number, string][] = [[5, 'FIVE'], [10, 'TEN'], [20, 'TWENTY'], [50, 'FIFTY'], [100, 'ONE HUNDRED']];
const SITTERS = ['Queen Adela II', 'Admiral Ferro', 'Dr. Ilse Varga', 'King Osric', 'Marta Lindqvist', 'Chancellor Brun', 'Saint Odile', 'Prof. Anton Wels'];
const PALETTES = [
  { paper: '#ebeedb', paper2: '#d9e2c4', ink: '#2c4636', accent: '#5f8048', tint: '#c3d4ab', serial: '#b02a1f' },
  { paper: '#f2e6cd', paper2: '#e6d3ab', ink: '#583822', accent: '#9a602c', tint: '#dcc394', serial: '#1f3f8a' },
  { paper: '#e4e9f0', paper2: '#cdd7e6', ink: '#21375a', accent: '#4a6a9c', tint: '#b4c4dc', serial: '#b02a1f' },
  { paper: '#eee5ef', paper2: '#dccbe0', ink: '#472a52', accent: '#845493', tint: '#cfb9d7', serial: '#1d5a3a' },
  { paper: '#f4e3d9', paper2: '#e8cbb9', ink: '#682820', accent: '#ab503b', tint: '#e2b5a1', serial: '#1f3f8a' },
];

export type NoteSpec = {
  seed: number;
  country: string;
  cur: [string, string];
  denom: number;
  denomWord: string;
  motto: string;
  series: number;
  prefix: string;
  digits: string;
  sitter: string;
  pal: (typeof PALETTES)[number];
  ros: [number, number, number];
  ros2: [number, number, number];
  fibers: number[][];
  /** Precomputed flaw parameters. */
  fx: { microIdx: number; microRow: number; microText: string; motto: string; corner: number; cornerDenom: number; topDigit: number; topValue: string; gapY: number; uvDenom: number; uvSerial: number };
};

const checkDigit = (digits: string) => String([...digits].reduce((a, c) => a + Number(c), 0) % 10);

const flaws: FlawDef[] = [
  { id: 'serial-check', group: 'serial', name: 'Fudge the check digit', rule: "The serial's last digit is the sum of the six digits before it, ignoring tens (e.g. 4+8+2+9+1+3 = 27 → 7).", reveal: 'The check digit at the end of both serials is wrong.' },
  { id: 'serial-match', group: 'serial', name: 'Mismatch the serials', rule: 'The two serial numbers are identical.', reveal: 'The upper serial number differs from the lower one by one digit.' },
  { id: 'motto', name: 'Misspell the motto', rule: 'The motto on the ribbon is spelled exactly as in the reference facts.', reveal: 'The Latin motto on the ribbon is misspelled.' },
  { id: 'microtext', name: 'Corrupt the microtext', rule: "The tiny border text repeats the country's name, spelled correctly every time.", reveal: 'One run of the border microtext is misspelled.' },
  { id: 'corner', name: 'Change a corner value', rule: 'All four corner numerals show the same value.', reveal: 'One corner numeral shows the wrong value.' },
  { id: 'shadow', name: 'Flip the seal shadow', rule: 'The raised seal is lit from the upper left, so its shadow falls down and to the right.', reveal: "The seal's shadow falls up and to the left: it was lit from the wrong side." },
  { id: 'portrait', name: 'Mirror the portrait', rule: 'The portrait faces in toward the centre of the note.', reveal: 'The portrait faces out, away from the centre.' },
  { id: 'uv-thread', uv: true, name: 'Break the security thread', rule: 'Under UV, the security thread glows along its full length.', reveal: 'Under UV, the security thread has a dead gap.' },
  { id: 'uv-numeral', uv: true, name: 'Swap the hidden numeral', rule: 'Under UV, a large hidden numeral shows the same value as the note.', reveal: 'The hidden UV numeral shows the wrong value.' },
  { id: 'uv-serial', uv: true, group: 'serial', name: 'Use non-glowing ink on a serial', rule: 'Under UV, both serial numbers glow orange.', reveal: 'Under UV, one serial number stays dark.' },
];

// Layout constants
const MICRO = { x0: 62, x1: 938, ys: [58, 430], size: 7 };
const SER = { top: { x: 930, y: 150, anchor: 'end' as const }, bottom: { x: 540, y: 402, anchor: 'middle' as const }, size: 21 };
const PORT = { cx: 250, cy: 232, rx: 112, ry: 136 };
const SEAL = { cx: 842, cy: 262, r: 96 };
const THREAD = { x: 705, y0: 52, y1: 428 };
const CORNERS: [number, number, 'start' | 'end'][] = [[66, 104, 'start'], [934, 104, 'end'], [66, 420, 'start'], [934, 420, 'end']];
const CORNER_SIZE = 46;

const microSeg = (country: string) => `${country.toUpperCase()} `;

function spec(seed: number): NoteSpec {
  const r = rng(seed);
  const country = r.pick(COUNTRIES);
  const [denom, denomWord] = r.pick(DENOMS);
  const digits = Array.from({ length: 6 }, () => r.int(0, 9)).join('');
  const motto = r.pick(MOTTOS);
  const fibers: number[][] = [];
  for (let i = 0; i < 46; i++) fibers.push([r.range(40, 960), r.range(40, 440), r.range(0, Math.PI * 2), r.range(8, 18), r.int(0, 2)]);
  const seg = microSeg(country);
  const perRow = Math.floor((MICRO.x1 - MICRO.x0) / (seg.length * MICRO.size * MONO_W));
  const others = DENOMS.filter(([d]) => d !== denom);
  const topDigit = r.int(0, 5);
  let topValue = String(r.int(0, 9));
  while (topValue === digits[topDigit]) topValue = String(r.int(0, 9));
  return {
    seed,
    country,
    cur: r.pick(CURRENCIES),
    denom,
    denomWord,
    motto,
    series: r.int(1921, 1958),
    prefix: String.fromCharCode(65 + r.int(0, 25), 65 + r.int(0, 25)),
    digits,
    sitter: r.pick(SITTERS),
    pal: r.pick(PALETTES),
    ros: [r.pick([96, 105, 120]), r.pick([7, 9, 11, 13]), r.range(14, 24)],
    ros2: [r.pick([60, 72, 84]), r.pick([5, 7, 9]), r.range(10, 18)],
    fibers,
    fx: {
      microRow: r.int(0, 1),
      microIdx: r.int(1, Math.max(1, perRow - 2)),
      microText: misspellSame(seg.trim(), r) + ' ',
      motto: mottoTypo(motto, r),
      corner: r.int(0, 3),
      cornerDenom: r.pick(others)[0],
      topDigit,
      topValue,
      gapY: r.range(120, 330),
      uvDenom: r.pick(others)[0],
      uvSerial: r.int(0, 1),
    },
  };
}

function misspellSame(word: string, r: ReturnType<typeof rng>): string {
  for (let i = 0; i < 10; i++) {
    const m = misspell(word, r);
    if (m.length === word.length && m !== word) return m;
  }
  return word.slice(0, -2) + word.slice(-1) + word.slice(-2, -1);
}

function mottoTypo(motto: string, r: ReturnType<typeof rng>): string {
  const words = motto.split(' ');
  const longest = words.map((w, i) => [w.length, i] as const).filter(([n]) => n >= 4);
  const [, i] = r.pick(longest.length ? longest : [[0, 0] as const]);
  words[i] = misspellSame(words[i]!, r);
  return words.join(' ');
}

/** Engraved bust in profile facing right inside a 200×240 box. */
const BUST = 'M14 240C16 204 46 188 80 180L82 152C62 142 50 112 55 86C58 46 90 22 121 24C152 26 170 46 171 72L173 84C179 92 187 101 189 109L177 115C179 120 179 124 175 127C178 131 177 136 172 139C171 147 166 153 156 156C145 157 136 159 131 166L133 181C162 187 192 201 198 240Z';
const HAIR = 'M55 88C52 50 84 18 122 20C150 22 168 38 172 62C160 52 140 46 118 50C104 53 98 66 100 82C94 96 86 110 84 128C70 122 58 108 55 88Z';

function render(s: NoteSpec, flawList: readonly string[], mode: Mode, idp: string): string {
  const has = (f: string) => flawList.includes(f);
  const uv = mode === 'uv';
  const P = s.pal;
  const ink = uv ? '#4a3c78' : P.ink;
  const accent = uv ? '#3e3268' : P.accent;
  const tint = uv ? '#2a1f4a' : P.tint;
  const paper = uv ? '#170d2c' : P.paper;
  const paper2 = uv ? '#1d1236' : P.paper2;
  const textInk = uv ? '#6a5aa0' : P.ink;
  const o: string[] = [];

  o.push(`<defs>
<linearGradient id="${idp}pp" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${paper}"/><stop offset="1" stop-color="${paper2}"/></linearGradient>
<radialGradient id="${idp}pv" cx="0.5" cy="0.5" r="0.75"><stop offset="0.6" stop-color="${paper}" stop-opacity="0"/><stop offset="1" stop-color="${uv ? '#000' : P.ink}" stop-opacity="${uv ? 0.4 : 0.12}"/></radialGradient>
<pattern id="${idp}hatch" width="3.2" height="3.2" patternUnits="userSpaceOnUse" patternTransform="rotate(-8)"><path d="M0 1.6H3.2" stroke="${ink}" stroke-width="1.25"/></pattern>
<pattern id="${idp}hatch2" width="2.4" height="2.4" patternUnits="userSpaceOnUse" patternTransform="rotate(28)"><path d="M0 1.2H2.4" stroke="${ink}" stroke-width="1.3"/></pattern>
<filter id="${idp}blur" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="4"/></filter>
<filter id="${idp}glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
<clipPath id="${idp}oval"><ellipse cx="${PORT.cx}" cy="${PORT.cy}" rx="${PORT.rx}" ry="${PORT.ry}"/></clipPath>
<path id="${idp}ring" d="M${SEAL.cx - 74} ${SEAL.cy}a74 74 0 1 1 148 0a74 74 0 1 1 -148 0"/>
<path id="${idp}rib" d="M128 398Q${PORT.cx} 430 372 398"/>
</defs>`);

  // paper
  o.push(`<rect x="2" y="2" width="${W - 4}" height="${H - 4}" rx="16" fill="url(#${idp}pp)"/>`);
  // background guilloche field
  o.push(`<g fill="none" stroke="${tint}" stroke-width="0.8" opacity="${uv ? 0.7 : 0.9}">`);
  for (let i = 0; i < 9; i++) o.push(`<path d="${wave(40, 960, 80 + i * 40, 14, 120, i * 0.7)}"/>`);
  o.push(`<path d="${rosette(540, 250, s.ros[0], s.ros[1], s.ros[2], 1.15)}"/>`);
  o.push('</g>');

  // border
  o.push(`<rect x="14" y="14" width="${W - 28}" height="${H - 28}" rx="10" fill="none" stroke="${ink}" stroke-width="2.2"/>`);
  o.push(`<rect x="46" y="46" width="${W - 92}" height="${H - 92}" rx="4" fill="none" stroke="${ink}" stroke-width="1.2"/>`);
  o.push(`<g fill="none" stroke="${accent}" stroke-width="0.9">`);
  for (let k = 0; k < 4; k++) {
    const ph = k * (Math.PI / 2);
    o.push(`<path d="${wave(22, 978, 30, 7, 26, ph)}"/><path d="${wave(22, 978, H - 30, 7, 26, ph)}"/>`);
    o.push(`<path d="${vwave(36, H - 36, 30, 7, 26, ph)}"/><path d="${vwave(36, H - 36, W - 30, 7, 26, ph)}"/>`);
  }
  o.push('</g>');

  // microtext rows
  const seg = microSeg(s.country);
  const segW = seg.length * MICRO.size * MONO_W;
  MICRO.ys.forEach((y, row) => {
    for (let i = 0, x = MICRO.x0; x + segW <= MICRO.x1 + 1; i++, x += segW) {
      const t = has('microtext') && row === s.fx.microRow && i === s.fx.microIdx ? s.fx.microText : seg;
      o.push(text(x, y, t, { size: MICRO.size, fill: textInk, font: FONT.mono }));
    }
  });

  // security thread (normal: windowed silver; UV: glowing)
  if (!uv) {
    o.push(`<line x1="${THREAD.x}" y1="${THREAD.y0}" x2="${THREAD.x}" y2="${THREAD.y1}" stroke="#9aa3ad" stroke-width="5" stroke-dasharray="22 14" opacity="0.85"/>`);
    o.push(`<line x1="${THREAD.x - 1.5}" y1="${THREAD.y0}" x2="${THREAD.x - 1.5}" y2="${THREAD.y1}" stroke="#eef2f5" stroke-width="1.2" stroke-dasharray="22 14" opacity="0.9"/>`);
  }

  // portrait
  o.push(`<g clip-path="url(#${idp}oval)">`);
  o.push(`<ellipse cx="${PORT.cx}" cy="${PORT.cy}" rx="${PORT.rx}" ry="${PORT.ry}" fill="${paper}"/>`);
  o.push(`<g fill="none" stroke="${tint}" stroke-width="0.9"><path d="${rosette(PORT.cx, PORT.cy, s.ros2[0], s.ros2[1], s.ros2[2], 2.1)}"/></g>`);
  const faceLeft = has('portrait');
  const bx = PORT.cx - 100, by = PORT.cy - 112;
  const tf = faceLeft ? `translate(${bx + 200} ${by}) scale(-1 1)` : `translate(${bx} ${by})`;
  o.push(`<g transform="${tf}"><path d="${BUST}" fill="url(#${idp}hatch)"/><path d="${BUST}" fill="none" stroke="${ink}" stroke-width="1.6"/>` +
    `<path d="${HAIR}" fill="url(#${idp}hatch2)" stroke="${ink}" stroke-width="1"/>` +
    `<path d="M98 96c8-6 16 0 14 10s-4 14-10 14" fill="none" stroke="${ink}" stroke-width="2"/>` +
    `<path d="M150 94q8-5 15 0" fill="none" stroke="${ink}" stroke-width="2"/><path d="M152 99q6 3 12 0" fill="none" stroke="${ink}" stroke-width="1.2"/>` +
    `<path d="M70 196q60 18 116 6M60 214q70 16 138 4" fill="none" stroke="${paper}" stroke-width="2.2" opacity="0.8"/></g>`);
  o.push('</g>');
  o.push(`<ellipse cx="${PORT.cx}" cy="${PORT.cy}" rx="${PORT.rx}" ry="${PORT.ry}" fill="none" stroke="${ink}" stroke-width="2.4"/>`);
  o.push(`<ellipse cx="${PORT.cx}" cy="${PORT.cy}" rx="${PORT.rx + 7}" ry="${PORT.ry + 7}" fill="none" stroke="${ink}" stroke-width="0.8"/>`);
  o.push(laurel(PORT.cx, PORT.cy, PORT.rx + 18, Math.PI * 0.62, Math.PI * 0.98, accent, 6));
  o.push(laurel(PORT.cx, PORT.cy, PORT.rx + 18, Math.PI * 0.38, Math.PI * 0.02, accent, 6));

  // ribbon + motto
  o.push(`<path d="M112 392L128 398Q${PORT.cx} 430 372 398L388 392L382 414Q${PORT.cx} 452 118 414Z" fill="${uv ? '#22173f' : P.paper2}" stroke="${ink}" stroke-width="1.3"/>`);
  o.push(`<text font-family="${FONT.engraved}" font-size="13" font-weight="700" fill="${textInk}" letter-spacing="1"><textPath href="#${idp}rib" startOffset="50%" text-anchor="middle" dy="13">${esc(has('motto') ? s.fx.motto : s.motto)}</textPath></text>`);
  o.push(text(PORT.cx, 76, s.sitter.toUpperCase(), { size: 9, fill: textInk, anchor: 'middle', spacing: 1.5 }));

  // centre text
  const bank = `BANK OF ${s.country.toUpperCase()}`;
  const bankSize = Math.min(30, 300 / (bank.length * 0.72));
  o.push(text(542, 108, bank, { size: bankSize, fill: textInk, anchor: 'middle', weight: 700, spacing: 1 }));
  o.push(text(542, 134, `SERIES ${s.series}`, { size: 12, fill: textInk, anchor: 'middle', spacing: 3 }));
  o.push(text(542, 186, 'Will pay the bearer on demand', { size: 16, fill: textInk, anchor: 'middle', font: FONT.old, italic: true }));
  const word = `${s.denomWord} ${s.cur[1].toUpperCase()}`;
  const wordSize = Math.min(32, 300 / (word.length * 0.72));
  o.push(text(542, 246, word, { size: wordSize, fill: textInk, anchor: 'middle', weight: 700 }));
  o.push(`<path d="M420 262H664" stroke="${ink}" stroke-width="1"/><path d="M450 268H634" stroke="${ink}" stroke-width="0.6"/>`);
  const sr = rng(s.seed ^ 0x51);
  o.push(`<path d="${signature(426, 330, 92, sr)}" fill="none" stroke="${textInk}" stroke-width="1.6"/>`);
  o.push(`<path d="${signature(570, 330, 92, sr)}" fill="none" stroke="${textInk}" stroke-width="1.6"/>`);
  o.push(`<path d="M420 344H526M562 344H668" stroke="${ink}" stroke-width="0.8"/>`);
  o.push(text(473, 358, 'GOVERNOR', { size: 9, fill: textInk, anchor: 'middle', spacing: 1.5 }));
  o.push(text(615, 358, 'CHIEF CASHIER', { size: 9, fill: textInk, anchor: 'middle', spacing: 1.5 }));

  // corner numerals
  CORNERS.forEach(([x, y, a], i) => {
    const v = has('corner') && i === s.fx.corner ? s.fx.cornerDenom : s.denom;
    o.push(text(x, y, String(v), { size: CORNER_SIZE, fill: textInk, anchor: a, weight: 700 }));
  });

  // seal (embossed)
  const sh = has('shadow') ? -1 : 1;
  o.push(`<g fill="none" stroke="${accent}" stroke-width="0.9"><path d="${rosette(SEAL.cx, SEAL.cy, 90, 6, 14, 1.0, 1400)}"/></g>`);
  o.push(`<circle cx="${SEAL.cx + 6 * sh}" cy="${SEAL.cy + 6 * sh}" r="60" fill="#000" opacity="${uv ? 0.55 : 0.32}" filter="url(#${idp}blur)"/>`);
  o.push(`<circle cx="${SEAL.cx}" cy="${SEAL.cy}" r="60" fill="${uv ? '#241947' : P.tint}" stroke="${ink}" stroke-width="2"/>`);
  o.push(`<circle cx="${SEAL.cx}" cy="${SEAL.cy}" r="60" fill="none" stroke="${uv ? '#3a2d66' : '#fff'}" stroke-width="3" stroke-dasharray="94 283" transform="rotate(${sh > 0 ? 180 : 0} ${SEAL.cx} ${SEAL.cy})" opacity="0.8"/>`);
  o.push(`<circle cx="${SEAL.cx}" cy="${SEAL.cy}" r="52" fill="none" stroke="${ink}" stroke-width="0.8"/>`);
  o.push(`<text font-family="${FONT.engraved}" font-size="10.5" fill="${textInk}" letter-spacing="2.2"><textPath href="#${idp}ring">${esc(`${bank} · LEGAL TENDER · ${bank} · `)}</textPath></text>`);
  o.push(text(SEAL.cx + 2.5 * sh, SEAL.cy + 17 + 2.5 * sh, String(s.denom), { size: 46, fill: '#000', anchor: 'middle', weight: 700, extra: `opacity="${uv ? 0.5 : 0.28}"` }));
  o.push(text(SEAL.cx, SEAL.cy + 17, String(s.denom), { size: 46, fill: textInk, anchor: 'middle', weight: 700 }));

  // serials
  const serial = `${s.prefix} ${s.digits}${checkDigit(s.digits)}`;
  const badCheck = `${s.prefix} ${s.digits}${(Number(checkDigit(s.digits)) + 3 + (s.seed % 5)) % 10}`;
  let top = has('serial-check') ? badCheck : serial;
  let bottom = top;
  if (has('serial-match')) {
    const d = [...s.digits];
    d[s.fx.topDigit] = s.fx.topValue;
    top = `${s.prefix} ${d.join('')}${checkDigit(s.digits)}`;
  }
  const serialFill = (which: number) => (uv ? (has('uv-serial') && s.fx.uvSerial === which ? '#3a2d60' : '#ffb347') : P.serial);
  const glowAttr = (which: number) => (uv && serialFill(which) === '#ffb347' ? `filter="url(#${idp}glow)"` : '');
  o.push(text(SER.top.x, SER.top.y, top, { size: SER.size, fill: serialFill(0), font: FONT.mono, anchor: SER.top.anchor, weight: 700, extra: glowAttr(0) }));
  o.push(text(SER.bottom.x, SER.bottom.y, bottom, { size: SER.size, fill: serialFill(1), font: FONT.mono, anchor: SER.bottom.anchor, weight: 700, extra: glowAttr(1) }));

  // UV-only features
  if (uv) {
    const col = ['#ff6bd6', '#5ff6ff', '#e8ff5a'];
    o.push(`<g fill="none" stroke-width="1.4" stroke-linecap="round" opacity="0.9">`);
    for (const [x, y, a, l, c] of s.fibers) {
      const x2 = x! + Math.cos(a!) * l!, y2 = y! + Math.sin(a!) * l!;
      o.push(`<path d="M${f1(x!)} ${f1(y!)}Q${f1((x! + x2) / 2 + 4)} ${f1((y! + y2) / 2 - 4)} ${f1(x2)} ${f1(y2)}" stroke="${col[c!]}"/>`);
    }
    o.push('</g>');
    const uvNum = has('uv-numeral') ? s.fx.uvDenom : s.denom;
    o.push(text(542, 330, String(uvNum), { size: 120, fill: '#e8ff5a', anchor: 'middle', weight: 700, extra: `opacity="0.32" filter="url(#${idp}glow)"` }));
    const segs: [number, number][] = has('uv-thread') ? [[THREAD.y0, s.fx.gapY], [s.fx.gapY + 70, THREAD.y1]] : [[THREAD.y0, THREAD.y1]];
    for (const [a, b] of segs) o.push(`<rect x="${THREAD.x - 2.5}" y="${f1(a)}" width="5" height="${f1(b - a)}" fill="#5ff6ff" filter="url(#${idp}glow)"/>`);
    for (let y = THREAD.y0 + 20; y < THREAD.y1 - 20; y += 64) {
      if (has('uv-thread') && y > s.fx.gapY - 40 && y < s.fx.gapY + 70) continue;
      o.push(text(THREAD.x + 14, y, `${s.country.slice(0, 3).toUpperCase()} ${s.denom}`, { size: 9, fill: '#5ff6ff', font: FONT.mono, extra: `transform="rotate(90 ${THREAD.x + 14} ${y})"` }));
    }
  }

  o.push(`<rect x="2" y="2" width="${W - 4}" height="${H - 4}" rx="16" fill="url(#${idp}pv)" pointer-events="none"/>`);
  return o.join('');
}

function regions(s: NoteSpec, flaw: string): Rect[] {
  const serialLen = 2 + 1 + 7;
  const topBox = monoBox(SER.top.x, SER.top.y, serialLen, SER.size, 'end');
  const botBox = monoBox(SER.bottom.x, SER.bottom.y, serialLen, SER.size, 'middle');
  switch (flaw) {
    case 'serial-check':
      return [topBox, botBox];
    case 'serial-match':
      return [topBox];
    case 'motto':
      return [{ x: 120, y: 388, w: 260, h: 44 }];
    case 'microtext': {
      const seg = microSeg(s.country);
      const segW = seg.length * MICRO.size * MONO_W;
      return [monoBox(MICRO.x0 + s.fx.microIdx * segW, MICRO.ys[s.fx.microRow]!, seg.length, MICRO.size)];
    }
    case 'corner': {
      const [x, y, a] = CORNERS[s.fx.corner]!;
      return [textBox(x, y, String(s.fx.cornerDenom), CORNER_SIZE, a, 0.75)];
    }
    case 'shadow':
      return [{ x: SEAL.cx - 72, y: SEAL.cy - 72, w: 144, h: 144 }];
    case 'portrait':
      return [{ x: PORT.cx - PORT.rx, y: PORT.cy - PORT.ry, w: PORT.rx * 2, h: PORT.ry * 2 }];
    case 'uv-thread':
      return [{ x: THREAD.x - 14, y: s.fx.gapY - 10, w: 28, h: 90 }];
    case 'uv-numeral':
      return [{ x: 470, y: 236, w: 144, h: 104 }];
    case 'uv-serial':
      return [s.fx.uvSerial === 0 ? topBox : botBox];
  }
  return [];
}

export const banknote: ArtifactType<NoteSpec> = {
  kind: 'banknote',
  label: 'Banknote',
  category: 'Money',
  w: W,
  h: H,
  flaws,
  spec,
  render,
  regions,
  title: (s) => `${s.denom} ${s.cur[1]}, Bank of ${s.country}, series ${s.series}`,
  facts: (s) => [`Issuer: Bank of ${s.country}`, `Value: ${s.denom} ${s.cur[1]}`, `Motto: ${s.motto}`, `Portrait: ${s.sitter}`],
};
