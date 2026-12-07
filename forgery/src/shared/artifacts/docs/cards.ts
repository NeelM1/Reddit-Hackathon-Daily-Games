/** Identity cards, licences, badges and passes: one family, many kinds. */
import { rng } from '../../rng';
import { FONT, f1, text, type FlawDef, type Mode, type Rect } from '../kit';
import {
  PALETTES, STATES, UNIVERSITIES, COMPANIES, UV, UV_SYMBOLS, addYears, barcode, bumpDigit, breakCheck, colors, date, defs, digits, dShort, emboss, erasureHalo,
  fibres, field, full, microRow, paperBg, person, photoCols, portrait, typoPhrase, typoSame, uvCrest, uvSymbol, withSumCheck, type D, type Pal, type Person, type UvSymbol,
} from './common';
import { makeType, pickFlaws, type Built } from './family';

type Extra = 'class' | 'dept' | 'role' | 'member' | 'blood' | 'address' | 'height' | 'eyes' | 'course' | 'vehicle' | 'insurer' | 'district' | 'grade' | 'outlet' | 'species' | 'aircraft';

type CardDef = {
  kind: string;
  label: string;
  category: 'Identity' | 'Travel';
  title: string;
  /** Who issues it: a state ministry or a named organisation. */
  issuer: (state: string, r: ReturnType<typeof rng>) => string;
  orient: 'land' | 'port';
  extras: Extra[];
  validity: number;
  minAge?: number;
  pal?: number;
  uvMode: 'crest' | 'symbol';
};

const EXTRA_LABEL: Record<Extra, string> = {
  class: 'Class', dept: 'Department', role: 'Position', member: 'Member since', blood: 'Blood group', address: 'Address', height: 'Height', eyes: 'Eyes',
  course: 'Course', vehicle: 'Vehicle class', insurer: 'Scheme', district: 'District', grade: 'Grade', outlet: 'Publication', species: 'Licensed for', aircraft: 'Ratings',
};
const EXTRA_VALUES: Record<Extra, string[]> = {
  class: ['A', 'B', 'B, C', 'A, B', 'D'],
  dept: ['Logistics', 'Research', 'Accounts', 'Foundry', 'Archives', 'Security'],
  role: ['Inspector', 'Clerk', 'Engineer', 'Technician', 'Supervisor', 'Courier'],
  member: ['1961', '1966', '1970', '1974', '1979'],
  blood: ['A+', 'O-', 'B+', 'AB+', 'O+'],
  address: ['14 Linden Row', '3 Quay Parade', '27 Mill Road', '9 Abbey Close', '61 Kingsgate'],
  height: ['168 cm', '174 cm', '181 cm', '159 cm', '190 cm'],
  eyes: ['Brown', 'Blue', 'Grey', 'Green', 'Hazel'],
  course: ['Engineering', 'Law', 'Medicine', 'History', 'Chemistry', 'Music'],
  vehicle: ['Motorcar', 'Motorcycle', 'Lorry', 'Omnibus', 'Tractor'],
  insurer: ['General', 'Maritime', 'Industrial', 'Civil Service'],
  district: ['Eskeldale', 'Varrow', 'Lowmarch', 'Orlaine', 'Fenwick'],
  grade: ['II', 'III', 'IV', 'Senior', 'Junior'],
  outlet: ['The Morning Ledger', 'Harbour Gazette', 'Evening Clarion', 'Telegraph & Post'],
  species: ['Trout, salmon', 'Coarse fish', 'Sea angling', 'Pike, perch'],
  aircraft: ['Single-engine', 'Multi-engine', 'Seaplane', 'Glider'],
};

const DEFS: CardDef[] = [
  { kind: 'id-card', label: 'National ID card', category: 'Identity', title: 'IDENTITY CARD', issuer: (s) => `REPUBLIC OF ${s.toUpperCase()}`, orient: 'land', extras: ['address', 'height', 'eyes'], validity: 10, uvMode: 'crest' },
  { kind: 'driving-licence', label: "Driver's licence", category: 'Identity', title: 'DRIVING LICENCE', issuer: (s) => `${s.toUpperCase()} MOTOR REGISTRY`, orient: 'land', extras: ['class', 'address', 'eyes'], validity: 5, minAge: 17, pal: 3, uvMode: 'symbol' },
  { kind: 'student-card', label: 'Student card', category: 'Identity', title: 'STUDENT CARD', issuer: (_s, r) => r.pick(UNIVERSITIES).toUpperCase(), orient: 'land', extras: ['course', 'member'], validity: 4, minAge: 16, pal: 1, uvMode: 'symbol' },
  { kind: 'employee-badge', label: 'Employee badge', category: 'Identity', title: 'STAFF PASS', issuer: (_s, r) => r.pick(COMPANIES).toUpperCase(), orient: 'port', extras: ['dept', 'role'], validity: 3, minAge: 16, pal: 6, uvMode: 'symbol' },
  { kind: 'press-pass', label: 'Press pass', category: 'Identity', title: 'PRESS', issuer: (s) => `${s.toUpperCase()} PRESS COUNCIL`, orient: 'port', extras: ['outlet', 'role'], validity: 2, minAge: 18, pal: 0, uvMode: 'symbol' },
  { kind: 'library-card', label: 'Library card', category: 'Identity', title: 'READER’S TICKET', issuer: (s) => `${s.toUpperCase()} PUBLIC LIBRARY`, orient: 'land', extras: ['member', 'district'], validity: 3, pal: 5, uvMode: 'symbol' },
  { kind: 'residence-permit', label: 'Residence permit', category: 'Travel', title: 'RESIDENCE PERMIT', issuer: (s) => `${s.toUpperCase()} MINISTRY OF THE INTERIOR`, orient: 'land', extras: ['address', 'district'], validity: 5, pal: 4, uvMode: 'crest' },
  { kind: 'health-card', label: 'Health insurance card', category: 'Identity', title: 'HEALTH INSURANCE', issuer: (s) => `${s.toUpperCase()} HEALTH FUND`, orient: 'land', extras: ['insurer', 'blood'], validity: 6, pal: 6, uvMode: 'symbol' },
  { kind: 'fishing-licence', label: 'Fishing licence', category: 'Identity', title: 'ANGLING LICENCE', issuer: (s) => `${s.toUpperCase()} RIVER BOARD`, orient: 'land', extras: ['species', 'district'], validity: 1, minAge: 12, pal: 2, uvMode: 'symbol' },
  { kind: 'pilot-licence', label: 'Pilot licence', category: 'Identity', title: 'PILOT LICENCE', issuer: (s) => `${s.toUpperCase()} CIVIL AVIATION BOARD`, orient: 'land', extras: ['aircraft', 'class'], validity: 5, minAge: 17, pal: 1, uvMode: 'crest' },
  { kind: 'voter-card', label: 'Voter registration card', category: 'Identity', title: 'ELECTOR’S CARD', issuer: (s) => `${s.toUpperCase()} ELECTORAL COMMISSION`, orient: 'land', extras: ['district', 'address'], validity: 10, minAge: 21, pal: 0, uvMode: 'crest' },
  { kind: 'security-clearance', label: 'Security clearance badge', category: 'Identity', title: 'CLEARANCE', issuer: (s) => `${s.toUpperCase()} MINISTRY OF DEFENCE`, orient: 'port', extras: ['grade', 'dept'], validity: 2, minAge: 18, pal: 4, uvMode: 'crest' },
  { kind: 'seaman-card', label: "Seafarer's card", category: 'Travel', title: 'SEAFARER’S IDENTITY', issuer: (s) => `${s.toUpperCase()} MARITIME AUTHORITY`, orient: 'land', extras: ['role', 'height'], validity: 5, minAge: 16, pal: 1, uvMode: 'crest' },
  { kind: 'firearms-certificate', label: 'Hunting permit', category: 'Identity', title: 'HUNTING PERMIT', issuer: (s) => `${s.toUpperCase()} FORESTRY OFFICE`, orient: 'land', extras: ['district', 'class'], validity: 3, minAge: 18, pal: 5, uvMode: 'symbol' },
];

const W_L = 1000, H_L = 630, W_P = 630, H_P = 1000;

type CardSpec = {
  seed: number;
  def: CardDef;
  state: string;
  issuer: string;
  p: Person;
  dob: D;
  issue: D;
  number: string;
  extras: [string, string][];
  pal: Pal;
  hair: number;
  tone: number;
  glasses: boolean;
  stars: number;
  sym: UvSymbol;
  fx: { expiryYears: number; badCheck: string; barcodeNo: string; youngDob: D; microIdx: number; micro: string; issuerTypo: string; uvStars: number; uvSym: UvSymbol };
};

function flawsFor(d: CardDef): FlawDef[] {
  const all: Record<string, FlawDef> = {
    expiry: { id: 'expiry', name: 'Stretch the expiry date', rule: `The card expires exactly ${d.validity} year${d.validity > 1 ? 's' : ''} after its date of issue, on the same day.`, reveal: `The expiry date isn't ${d.validity} year${d.validity > 1 ? 's' : ''} after issue.` },
    check: { id: 'check', group: 'number', name: 'Fudge the check digit', rule: 'The last digit of the card number is the sum of the other digits, ignoring tens.', reveal: "The card number's check digit is wrong." },
    barcode: { id: 'barcode', group: 'number', name: 'Mismatch the barcode', rule: 'The digits printed under the barcode match the card number.', reveal: 'The barcode digits differ from the card number.' },
    age: { id: 'age', name: 'Make the holder too young', rule: `Holders must be at least ${d.minAge} years old on the date of issue.`, reveal: `The holder was under ${d.minAge} when the card was issued.` },
    micro: { id: 'micro', name: 'Corrupt the microtext', rule: "The microtext under the signature repeats the holder's surname, spelled correctly.", reveal: 'The microtext misspells the surname.' },
    seal: { id: 'seal', name: 'Flip the seal emboss', rule: 'The embossed seal is lit from the upper left: its shadow falls down and to the right.', reveal: "The seal's shadow falls the wrong way." },
    issuer: { id: 'issuer', name: 'Misspell the issuer', rule: 'The issuer is named exactly as in the reference facts.', reveal: "The issuer's name is misspelled." },
    'uv-ghost': { id: 'uv-ghost', uv: true, group: 'uv', name: 'Doctor the ghost image', rule: 'Under UV, a ghost copy of the photo appears. It matches the main photo exactly.', reveal: "The UV ghost image doesn't match the photo." },
    'uv-mark': d.uvMode === 'crest'
      ? { id: 'uv-mark', uv: true, group: 'uv2', name: 'Miscount the crest stars', rule: 'Under UV, the crest glows with the number of stars given in the reference facts.', reveal: 'The UV crest has the wrong number of stars.' }
      : { id: 'uv-mark', uv: true, group: 'uv2', name: 'Swap the UV symbol', rule: 'Under UV, the security symbol named in the reference facts glows on the card.', reveal: 'The UV security symbol is the wrong one.' },
    'uv-erasure': { id: 'uv-erasure', uv: true, group: 'uv2', name: 'Erase and retype the name', rule: 'Under UV, the card shows no glowing halos from chemical erasure.', reveal: 'Under UV, an erasure halo shows the surname was retyped.' },
  };
  const ids = ['expiry', 'check', 'barcode', ...(d.minAge ? ['age'] : []), 'micro', 'seal', 'issuer', 'uv-ghost', 'uv-mark', 'uv-erasure'];
  return pickFlaws(all, ids);
}

function specFor(d: CardDef) {
  return (seed: number): CardSpec => {
    const r = rng(`${d.kind}:${seed}`);
    const st = r.pick(STATES);
    const p = person(r);
    const issue = date(r, 1958, 1984);
    const dob = addYears(date(r, 0, 0), 0);
    Object.assign(dob, { y: issue.y - r.int((d.minAge ?? 16) + 2, 60), m: r.int(1, 12), d: r.int(1, 28) });
    const number = withSumCheck(digits(r, 8));
    const issuer = d.issuer(st.name, r);
    const stars = r.int(3, 7);
    const sym = r.pick(UV_SYMBOLS);
    return {
      seed,
      def: d,
      state: st.name,
      issuer,
      p,
      dob,
      issue,
      number,
      extras: d.extras.map((e) => [EXTRA_LABEL[e], r.pick(EXTRA_VALUES[e])] as [string, string]),
      pal: PALETTES[d.pal ?? r.int(0, PALETTES.length - 1)]!,
      hair: r.int(0, 3),
      tone: r.int(0, 3),
      glasses: r.chance(0.45),
      stars,
      sym,
      fx: {
        expiryYears: d.validity + r.pick([1, 2, -1].filter((x) => d.validity + x > 0)),
        badCheck: breakCheck(number, r),
        barcodeNo: bumpDigit(number, r),
        youngDob: { y: issue.y - r.int(Math.max(1, (d.minAge ?? 16) - 5), (d.minAge ?? 16) - 1), m: r.int(1, 12), d: r.int(1, 28) },
        microIdx: r.int(0, 3),
        micro: typoSame(p.last.toUpperCase(), r),
        issuerTypo: typoPhrase(issuer, r),
        uvStars: stars + (r.chance(0.5) || stars === 3 ? 1 : -1),
        uvSym: r.pick(UV_SYMBOLS.filter((x) => x !== sym)),
      },
    };
  };
}

function build(s: CardSpec, flawList: readonly string[], mode: Mode, idp: string): Built {
  const has = (f: string) => flawList.includes(f);
  const uv = mode === 'uv';
  const c = colors(s.pal, mode);
  const land = s.def.orient === 'land';
  const W = land ? W_L : W_P, H = land ? H_L : H_P;
  const r = rng(s.seed ^ 0x4f1);
  const reg: Record<string, Rect[]> = {};
  const o: string[] = [defs(idp), paperBg(W, H, c, idp, r, 30)];
  const dob = has('age') ? s.fx.youngDob : s.dob;
  const expiry = addYears(s.issue, has('expiry') ? s.fx.expiryYears : s.def.validity);
  const number = has('check') ? s.fx.badCheck : s.number;
  const issuer = has('issuer') ? s.fx.issuerTypo : s.issuer;
  const pcol = photoCols(uv, s.tone);

  // layout
  const L = land
    ? { head: 100, photo: { x: 46, y: 130, w: 220, h: 284 }, fx: 318, fy: 210, colW: 330, seal: { cx: 246, cy: 404, r: 40 }, sig: { x: 46, y: 470 }, micro: { x0: 46, x1: 270, y: 500 }, bar: { x: 300, y: 512, w: 380, h: 52 }, ghost: { x: 870, y: 150, w: 92, h: 120 }, mark: { cx: 820, cy: 360 }, num: { x: W - 40, y: 140 } }
    : { head: 150, photo: { x: 185, y: 180, w: 260, h: 330 }, fx: 70, fy: 640, colW: 260, seal: { cx: 436, cy: 494, r: 46 }, sig: { x: 70, y: 880 }, micro: { x0: 70, x1: 330, y: 910 }, bar: { x: 360, y: 860, w: 220, h: 50 }, ghost: { x: 494, y: 186, w: 92, h: 120 }, mark: { cx: 315, cy: 345 }, num: { x: W / 2, y: 615 } };

  // header: full band, thin strip, or angled ribbon (varies by seed)
  const band = uv ? '#251a44' : c.head;
  const hv = s.seed % 3;
  const onBand = hv !== 1;
  if (hv === 0) o.push(`<path d="M1 31a30 30 0 0 1 30-30H${W - 31}a30 30 0 0 1 30 30V${L.head}H1Z" fill="${band}"/>`);
  else if (hv === 1) o.push(`<path d="M1 31a30 30 0 0 1 30-30H${W - 31}a30 30 0 0 1 30 30V14H1Z" fill="${band}"/><path d="M30 ${L.head - 4}H${W - 30}" stroke="${band}" stroke-width="2"/>`);
  else o.push(`<path d="M1 31a30 30 0 0 1 30-30H${W - 31}a30 30 0 0 1 30 30V${L.head - 26}L1 ${L.head + 10}Z" fill="${band}"/>`);
  const hcol = onBand ? (uv ? UV.val : '#fff') : c.head;
  const issSize = Math.min(land ? 26 : 24, ((land ? 560 : 560) / Math.max(10, issuer.length)) * 1.55);
  if (land) {
    o.push(text(40, 48, issuer, { size: issSize, fill: hcol, weight: 700, spacing: 1 }));
    o.push(text(W - 40, 82, s.def.title, { size: 28, fill: hv === 2 ? c.head : hcol, anchor: 'end', weight: 700, spacing: 3 }));
    reg.issuer = [{ x: 30, y: 18, w: Math.min(W - 60, issuer.length * issSize * 0.72), h: 40 }];
  } else {
    o.push(text(W / 2, 60, issuer, { size: Math.min(22, issSize), fill: hcol, weight: 700, anchor: 'middle', spacing: 1 }));
    o.push(text(W / 2, 118, s.def.title, { size: s.def.title.length < 8 ? 52 : 34, fill: hv === 2 ? c.head : hcol, anchor: 'middle', weight: 700, spacing: 6 }));
    reg.issuer = [{ x: 30, y: 34, w: W - 60, h: 36 }];
  }

  // photo
  const P = L.photo;
  o.push(`<clipPath id="${idp}ph"><rect x="${P.x}" y="${P.y}" width="${P.w}" height="${P.h}" rx="6"/></clipPath><g clip-path="url(#${idp}ph)">${portrait(P.x, P.y, P.w, P.h, s.hair, s.glasses, pcol)}</g>`);
  o.push(`<rect x="${P.x}" y="${P.y}" width="${P.w}" height="${P.h}" rx="6" fill="none" stroke="${c.ink}" stroke-width="1.4"/>`);

  // fields
  const rows: [string, string][] = [
    ['Surname', s.p.last.toUpperCase()],
    ['Given names', s.p.first.toUpperCase()],
    ['Date of birth', dShort(dob)],
    ['Sex', s.p.sex],
    ['Date of issue', dShort(s.issue)],
    ['Expires', dShort(expiry)],
    ...s.extras.map(([l, v]) => [l, v.toUpperCase()] as [string, string]),
  ];
  const step = land ? 54 : 56;
  rows.forEach(([label, value], i) => {
    const col = land ? (i < 6 ? 0 : 1) : i % 2;
    const row = land ? (i < 6 ? i : i - 6) : Math.floor(i / 2);
    const x = L.fx + col * L.colW, y = L.fy - (land ? 50 : 0) + row * step;
    const big = label === 'Surname';
    const f = field(x, y, label, value, c, big ? 22 : 18);
    if (label === 'Surname' && has('uv-erasure') && uv) o.push(erasureHalo(f.box, idp));
    o.push(f.svg);
    if (label === 'Surname') reg['uv-erasure'] = [f.box];
    if (label === 'Date of birth') reg.age = [f.box];
    if (label === 'Expires') reg.expiry = [f.box];
  });
  // number
  o.push(text(L.num.x, L.num.y - 22, 'CARD NO.', { size: 10, fill: c.ink, anchor: land ? 'end' : 'middle', spacing: 1.5 }));
  o.push(text(L.num.x, L.num.y, number, { size: 24, fill: c.red, anchor: land ? 'end' : 'middle', font: FONT.mono, weight: 700 }));
  const nW = number.length * 24 * 0.62;
  const numBox = { x: land ? L.num.x - nW - 4 : L.num.x - nW / 2 - 4, y: L.num.y - 22, w: nW + 8, h: 28 };
  reg.check = [numBox];

  // signature + microtext
  const sr = rng(s.seed ^ 0x99);
  o.push(`<path d="M${L.sig.x} ${L.sig.y}H${L.sig.x + 220}" stroke="${c.ink}" stroke-width="0.8"/><path d="${signatureLine(L.sig.x + 10, L.sig.y - 12, 180, sr)}" fill="none" stroke="${c.blue}" stroke-width="1.7"/>`);
  const m = microRow(L.micro.x0, L.micro.x1, L.micro.y, 6, s.p.last, has('micro') ? s.fx.micro : null, s.fx.microIdx, c.ink);
  o.push(m.svg);
  reg.micro = [m.box];
  o.push(text(L.sig.x, L.micro.y + 16, "HOLDER'S SIGNATURE", { size: 8.5, fill: c.ink, spacing: 1.2 }));

  // barcode
  const shown = has('barcode') ? s.fx.barcodeNo : s.number;
  const b = barcode(L.bar.x, L.bar.y, L.bar.w, L.bar.h, s.number, shown, c);
  o.push(b.svg);
  reg.barcode = [b.digitsBox, numBox];

  // seal over the photo corner
  const se = emboss(L.seal.cx, L.seal.cy, L.seal.r, c, uv, idp, has('seal'), `${s.state} · official · `, 'crest');
  o.push(se.svg);
  reg.seal = [se.box];

  // UV features
  if (uv) {
    o.push(fibres(W, H, rng(s.seed ^ 7), 30));
    if (s.def.uvMode === 'crest') o.push(uvCrest(L.mark.cx, L.mark.cy, 70, has('uv-mark') ? s.fx.uvStars : s.stars, idp));
    else o.push(uvSymbol(L.mark.cx, L.mark.cy, 120, has('uv-mark') ? s.fx.uvSym : s.sym, idp));
    o.push(`<g filter="url(#${idp}gl)" opacity="0.95">${portrait(L.ghost.x, L.ghost.y, L.ghost.w, L.ghost.h, s.hair, has('uv-ghost') ? !s.glasses : s.glasses, { skin: '', dark: '', bg: '', line: UV.pink }, true)}</g>`);
  }
  reg['uv-mark'] = [{ x: L.mark.cx - 80, y: L.mark.cy - 80, w: 160, h: 160 }];
  reg['uv-ghost'] = [{ ...L.ghost }];
  return { svg: o.join(''), regions: reg };
}

function signatureLine(x: number, y: number, w: number, r: ReturnType<typeof rng>) {
  const p: string[] = [`M${f1(x)} ${f1(y + 6)}`];
  for (let i = 1; i <= 9; i++) p.push(`Q${f1(x + (i - 0.5) * (w / 9))} ${f1(y + (i % 2 ? -12 : 10) + r.range(-4, 4))} ${f1(x + i * (w / 9))} ${f1(y + r.range(-3, 5))}`);
  return p.join('');
}

export const CARD_TYPES = DEFS.map((d) =>
  makeType<CardSpec>({
    kind: d.kind,
    label: d.label,
    category: d.category,
    w: d.orient === 'land' ? W_L : W_P,
    h: d.orient === 'land' ? H_L : H_P,
    flaws: flawsFor(d),
    spec: specFor(d),
    build,
    title: (s) => `${d.label} of ${full(s.p)}, ${s.issuer.split(' ').map((w) => w[0] + w.slice(1).toLowerCase()).join(' ')}`,
    facts: (s) => [
      `Issuer: ${s.issuer}`,
      d.uvMode === 'crest' ? `UV crest: ${s.stars} stars` : `UV security symbol: ${s.sym}`,
      `Holder: ${full(s.p)}`,
    ],
  }),
);
