/** Certificates: registers, diplomas, titles and securities. One layout family, many kinds. */
import { rng, type Rng } from '../../rng';
import { FONT, text, type FlawDef, type Mode, type Rect } from '../kit';
import {
  COMPANIES, MONTHS, OFFICIALS, PALETTES, STATES, UNIVERSITIES, UV_SYMBOLS, addDays, breakCheck, colors, date, defs, digits, dNum, dWords, emboss,
  erasureHalo, fibres, field, full, microRow, ornateBorder, paperBg, person, signLine, typoPhrase, typoSame, uvSymbol, withSumCheck, words,
  type D, type Pal, type Person, type UvSymbol,
} from './common';
import { makeType, pickFlaws, type Built } from './family';

const W = 1100, H = 780;

type Line = { t: string; role?: 'name' | 'date' | 'amount' | 'age' | 'value' };
type CertSpec = {
  seed: number;
  def: CertDef;
  state: string;
  county: string;
  issuer: string;
  p: Person;
  p2: Person;
  p3: Person;
  event: D;
  dob: D;
  reg: D;
  number: string;
  registrar: string;
  pal: Pal;
  sym: UvSymbol;
  amount: number;
  extra: string[];
  border: number;
  fx: { stubName: string; stubDate: D; earlyReg: D; badRegistrar: string; badNumber: string; issuerTypo: string; micro: string; microIdx: number; uvSym: UvSymbol; badAmount: number; badAge: number };
};

type CertDef = {
  kind: string;
  label: string;
  category: 'Certificates' | 'Legal' | 'Money';
  title: string;
  issuer: (state: string, county: string, r: Rng) => string;
  registrarRole: string;
  second: string;
  lines: (s: CertSpec, has: (f: string) => boolean) => Line[];
  /** Figures box in a corner (shares, bond value). */
  figures?: (s: CertSpec, has: (f: string) => boolean) => [string, string];
  extras?: (r: Rng) => string[];
  amount?: [number, number];
  age?: boolean;
  pal?: number;
  facts?: (s: CertSpec) => string[];
};

const place = (s: CertSpec) => `${s.county}, ${s.state}`;
const DEGREES = ['Bachelor of Arts', 'Bachelor of Science', 'Master of Engineering', 'Doctor of Medicine', 'Bachelor of Laws', 'Master of Music'];
const SCHOOLS = ['Greywater Grammar School', 'Saint Odile Academy', 'Lowmarch High School', 'Kellmark Lyceum'];
const ARTWORKS = ['Harbour at Dusk', 'The Copper Kettle', 'Portrait of a Clerk', 'Orchard in Rain', 'Two Boats, Morning'];
const ARTISTS = ['Vittoria Marchetti', 'Johan Edvardsen', 'Camille Rousselot', 'Agnes Whitlock'];
const MAKES = ['Halberd Roadster', 'Starling Coupé', 'Pellham Tourer', 'Corvine Six', 'Moorland Utility'];
const INVENTIONS = ['an improved typewriter carriage', 'a self-winding lamp', 'a folding umbrella frame', 'a pneumatic letter tube', 'a ship’s fog signal'];
const DEEDS = ['conspicuous gallantry at sea', 'twenty-five years of public service', 'saving life from fire', 'distinguished scholarship'];

const DEFS: CertDef[] = [
  { kind: 'birth-certificate', label: 'Birth certificate', category: 'Certificates', title: 'Certificate of Birth', issuer: (s, c) => `General Register Office · County of ${c}`, registrarRole: 'Registrar', second: 'Informant',
    lines: (s) => [{ t: 'This is to certify that' }, { t: full(s.p), role: 'name' }, { t: 'was born on' }, { t: dWords(s.event), role: 'date' }, { t: `at ${place(s)}, to` }, { t: `${full(s.p2)} and ${full(s.p3)}`, role: 'value' }] },
  { kind: 'marriage-certificate', label: 'Marriage certificate', category: 'Certificates', title: 'Certificate of Marriage', issuer: (s, c) => `Registry of Marriages · County of ${c}`, registrarRole: 'Registrar', second: 'Officiant', pal: 0,
    lines: (s) => [{ t: 'This is to certify that' }, { t: full(s.p), role: 'name' }, { t: `and ${full(s.p2)}` }, { t: 'were joined in marriage on' }, { t: dWords(s.event), role: 'date' }, { t: `at ${place(s)}` }] },
  { kind: 'death-certificate', label: 'Death certificate', category: 'Certificates', title: 'Certificate of Death', issuer: (s, c) => `General Register Office · County of ${c}`, registrarRole: 'Registrar', second: 'Medical examiner', age: true, pal: 3,
    lines: (s, has) => [{ t: 'This is to certify the death of' }, { t: full(s.p), role: 'name' }, { t: 'which occurred on' }, { t: dWords(s.event), role: 'date' }, { t: `at ${place(s)},` }, { t: `aged ${has('age') ? s.fx.badAge : ageAt(s.dob, s.event)} years`, role: 'age' }],
    facts: (s) => [`Date of birth on file: ${dNum(s.dob)}`] },
  { kind: 'university-diploma', label: 'University diploma', category: 'Certificates', title: 'Diploma', issuer: (_s, _c, r) => r.pick(UNIVERSITIES), registrarRole: 'Chancellor', second: 'Dean of Faculty', pal: 1, extras: (r) => [r.pick(DEGREES)],
    lines: (s) => [{ t: 'by authority of its Senate confers upon' }, { t: full(s.p), role: 'name' }, { t: 'the degree of' }, { t: s.extra[0]!, role: 'value' }, { t: 'with all its rights and privileges, on' }, { t: dWords(s.event), role: 'date' }] },
  { kind: 'school-diploma', label: 'School leaving certificate', category: 'Certificates', title: 'Leaving Certificate', issuer: (_s, _c, r) => r.pick(SCHOOLS), registrarRole: 'Headmaster', second: 'Chair of Governors', pal: 2,
    lines: (s) => [{ t: 'This certifies that' }, { t: full(s.p), role: 'name' }, { t: 'has satisfactorily completed the full course of study' }, { t: 'and is awarded this certificate on' }, { t: dWords(s.event), role: 'date' }] },
  { kind: 'stock-certificate', label: 'Stock certificate', category: 'Money', title: 'Share Certificate', issuer: (_s, _c, r) => r.pick(COMPANIES), registrarRole: 'Company Secretary', second: 'President', pal: 6, amount: [50, 9000],
    lines: (s, has) => [{ t: 'This certifies that' }, { t: full(s.p), role: 'name' }, { t: 'is the registered holder of' }, { t: `${words(has('amount') ? s.fx.badAmount : s.amount)} Shares`, role: 'amount' }, { t: 'fully paid, transferable only on the books of the company. Dated' }, { t: dWords(s.event), role: 'date' }],
    figures: (s) => ['SHARES', s.amount.toLocaleString('en-US')] },
  { kind: 'bond-certificate', label: 'Government bond', category: 'Money', title: 'Treasury Bond', issuer: (s) => `Treasury of the Republic of ${s}`, registrarRole: 'Treasurer', second: 'Comptroller', pal: 3, amount: [100, 5000],
    lines: (s, has) => [{ t: 'The Republic promises to pay to' }, { t: full(s.p), role: 'name' }, { t: 'the principal sum of' }, { t: `${words(has('amount') ? s.fx.badAmount : s.amount)} Crowns`, role: 'amount' }, { t: 'with interest at four per cent. Issued' }, { t: dWords(s.event), role: 'date' }],
    figures: (s) => ['CROWNS', s.amount.toLocaleString('en-US')] },
  { kind: 'art-authenticity', label: 'Certificate of authenticity', category: 'Certificates', title: 'Certificate of Authenticity', issuer: (_s, c) => `${c} Fine Art Society`, registrarRole: 'Appraiser', second: 'Curator', pal: 5, extras: (r) => [r.pick(ARTWORKS), r.pick(ARTISTS)],
    lines: (s) => [{ t: 'The Society certifies that the work' }, { t: `“${s.extra[0]}” by ${s.extra[1]}`, role: 'value' }, { t: 'owned by' }, { t: full(s.p), role: 'name' }, { t: 'is an original, examined and recorded on' }, { t: dWords(s.event), role: 'date' }] },
  { kind: 'naturalization', label: 'Naturalisation certificate', category: 'Legal', title: 'Certificate of Naturalisation', issuer: (s) => `Ministry of the Interior · Republic of ${s}`, registrarRole: 'Minister', second: 'Clerk of the Court', pal: 4,
    lines: (s) => [{ t: 'Be it known that' }, { t: full(s.p), role: 'name' }, { t: `having fulfilled the conditions of residence in ${s.state},` }, { t: 'was admitted as a citizen of the Republic on' }, { t: dWords(s.event), role: 'date' }] },
  { kind: 'land-title', label: 'Land title deed', category: 'Legal', title: 'Certificate of Title', issuer: (s, c) => `Land Registry · County of ${c}`, registrarRole: 'Registrar of Titles', second: 'Surveyor', pal: 2, amount: [2, 400],
    lines: (s, has) => [{ t: 'This certifies that' }, { t: full(s.p), role: 'name' }, { t: 'is the registered proprietor of' }, { t: `${words(has('amount') ? s.fx.badAmount : s.amount)} acres at ${s.county}`, role: 'amount' }, { t: 'as surveyed and entered on' }, { t: dWords(s.event), role: 'date' }],
    figures: (s) => ['ACRES', String(s.amount)] },
  { kind: 'vehicle-title', label: 'Vehicle title', category: 'Legal', title: 'Certificate of Ownership', issuer: (s) => `${s} Motor Registry`, registrarRole: 'Registrar of Vehicles', second: 'Inspector', pal: 1, extras: (r) => [r.pick(MAKES), String(r.int(1948, 1979))],
    lines: (s) => [{ t: 'This certifies that' }, { t: full(s.p), role: 'name' }, { t: 'is the lawful owner of the motor vehicle' }, { t: `${s.extra[0]}, ${s.extra[1]} model`, role: 'value' }, { t: 'first registered on' }, { t: dWords(s.event), role: 'date' }] },
  { kind: 'patent', label: 'Letters patent', category: 'Legal', title: 'Letters Patent', issuer: (s) => `Patent Office of the Republic of ${s}`, registrarRole: 'Commissioner of Patents', second: 'Examiner', pal: 4, extras: (r) => [r.pick(INVENTIONS)],
    lines: (s) => [{ t: 'Exclusive rights are hereby granted to' }, { t: full(s.p), role: 'name' }, { t: 'for an invention described as' }, { t: s.extra[0]!, role: 'value' }, { t: 'for a term of twenty years from' }, { t: dWords(s.event), role: 'date' }] },
  { kind: 'adoption-certificate', label: 'Adoption certificate', category: 'Legal', title: 'Certificate of Adoption', issuer: (s, c) => `Family Court · County of ${c}`, registrarRole: 'Judge', second: 'Clerk of the Court', pal: 0,
    lines: (s) => [{ t: 'By order of this Court the child' }, { t: full(s.p), role: 'name' }, { t: 'was adopted by' }, { t: `${full(s.p2)} and ${full(s.p3)}`, role: 'value' }, { t: 'on' }, { t: dWords(s.event), role: 'date' }] },
  { kind: 'award-citation', label: 'Medal citation', category: 'Certificates', title: 'Citation for Merit', issuer: (s) => `Office of the President · Republic of ${s}`, registrarRole: 'President', second: 'Secretary of State', pal: 6, extras: (r) => [r.pick(DEEDS)],
    lines: (s) => [{ t: 'The Medal of Merit is awarded to' }, { t: full(s.p), role: 'name' }, { t: 'for' }, { t: s.extra[0]!, role: 'value' }, { t: 'Proclaimed on' }, { t: dWords(s.event), role: 'date' }] },
];

function ageAt(dob: D, at: D) {
  return at.y - dob.y - (at.m < dob.m || (at.m === dob.m && at.d < dob.d) ? 1 : 0);
}

function flawsFor(d: CertDef): FlawDef[] {
  const all: Record<string, FlawDef> = {
    'name-stub': { id: 'name-stub', name: 'Misspell the register name', rule: 'The name in the register strip matches the name in the text exactly.', reveal: 'The register strip spells the name differently.' },
    'date-stub': { id: 'date-stub', name: 'Mismatch the register date', rule: 'The date in the register strip matches the date written out in the text.', reveal: 'The register date differs from the date in the text.' },
    registered: { id: 'registered', name: 'Backdate the registration', rule: 'An entry is registered on or after the date it records.', reveal: 'It was registered before the event took place.' },
    registrar: { id: 'registrar', name: 'Sign as the wrong official', rule: 'The official named in the reference facts signs the certificate.', reveal: 'The wrong official signed it.' },
    number: { id: 'number', name: 'Fudge the serial number', rule: 'The serial number’s last digit is the sum of the others, ignoring tens.', reveal: 'The serial number’s check digit is wrong.' },
    title: { id: 'title', name: 'Misspell the issuer', rule: 'The issuing office is named exactly as in the reference facts.', reveal: 'The issuer’s name is misspelled.' },
    micro: { id: 'micro', name: 'Corrupt the border microtext', rule: 'The microtext along the bottom border repeats the state’s name correctly.', reveal: 'The border microtext is misspelled.' },
    seal: { id: 'seal', name: 'Flip the seal emboss', rule: 'The embossed seal is lit from the upper left: its shadow falls down and to the right.', reveal: 'The seal’s shadow falls the wrong way.' },
    amount: { id: 'amount', name: 'Mismatch words and figures', rule: 'The amount written in words matches the figures in the corner box.', reveal: 'The amount in words doesn’t match the figures.' },
    age: { id: 'age', name: 'Miscalculate the age', rule: 'The stated age matches the date of birth on file (see reference facts).', reveal: 'The stated age doesn’t fit the date of birth.' },
    'uv-watermark': { id: 'uv-watermark', uv: true, group: 'uv', name: 'Swap the UV watermark', rule: 'Under UV, the watermark named in the reference facts glows in the centre.', reveal: 'The UV watermark is the wrong symbol.' },
    'uv-erasure': { id: 'uv-erasure', uv: true, group: 'uv', name: 'Erase and rewrite the name', rule: 'Under UV, the paper shows no glowing halos from chemical erasure.', reveal: 'Under UV, an erasure halo shows the name was rewritten.' },
  };
  const ids = ['name-stub', 'date-stub', 'registered', 'registrar', 'number', 'title', 'micro', 'seal', ...(d.figures ? ['amount'] : []), ...(d.age ? ['age'] : []), 'uv-watermark', 'uv-erasure'];
  return pickFlaws(all, ids);
}

function specFor(d: CertDef) {
  return (seed: number): CertSpec => {
    const r = rng(`${d.kind}:${seed}`);
    const st = r.pick(STATES);
    const county = r.pick(st.counties);
    const event = date(r, 1920, 1980);
    const dob = { y: event.y - r.int(40, 88), m: r.int(1, 12), d: r.int(1, 28) };
    const reg = addDays(event, r.int(1, 40));
    const number = withSumCheck(digits(r, 8));
    const registrar = r.pick(OFFICIALS);
    const p = person(r);
    const amount = d.amount ? r.int(d.amount[0], d.amount[1]) : 0;
    const sym = r.pick(UV_SYMBOLS);
    const issuer = d.issuer(st.name, county, r);
    let badAmount = amount + r.pick([1, 10, 100, -1].filter((x) => amount + x > 0));
    if (badAmount === amount) badAmount += 2;
    const realAge = ageAt(dob, event);
    return {
      seed,
      def: d,
      state: st.name,
      county,
      issuer,
      p,
      p2: person(r),
      p3: person(r),
      event,
      dob,
      reg,
      number,
      registrar,
      pal: PALETTES[d.pal ?? r.int(0, PALETTES.length - 1)]!,
      sym,
      amount,
      extra: d.extras ? d.extras(r) : [],
      border: r.int(0, 2),
      fx: {
        stubName: typoSame(p.last.toUpperCase(), r),
        stubDate: { ...event, d: event.d > 14 ? event.d - r.int(1, 9) : event.d + r.int(1, 9) },
        earlyReg: addDays(event, -r.int(3, 300)),
        badRegistrar: r.pick(OFFICIALS.filter((x) => x !== registrar)),
        badNumber: breakCheck(number, r),
        issuerTypo: typoPhrase(issuer, r),
        micro: typoSame(st.name.toUpperCase(), r),
        microIdx: r.int(2, 12),
        uvSym: r.pick(UV_SYMBOLS.filter((x) => x !== sym)),
        badAmount,
        badAge: realAge + r.pick([-3, -2, 2, 3, 5]),
      },
    };
  };
}

function build(s: CertSpec, flawList: readonly string[], mode: Mode, idp: string): Built {
  const has = (f: string) => flawList.includes(f);
  const uv = mode === 'uv';
  const c = colors(s.pal, mode);
  const r = rng(s.seed ^ 0xce);
  const reg: Record<string, Rect[]> = {};
  const o: string[] = [defs(idp), paperBg(W, H, c, idp, r, 6), ornateBorder(W, H, c, s.border)];
  // issuer + title + number
  const issuer = has('title') ? s.fx.issuerTypo : s.issuer;
  const iSize = Math.min(20, 820 / (issuer.length * 0.68));
  o.push(text(W / 2, 92, issuer.toUpperCase(), { size: iSize, fill: c.head, anchor: 'middle', spacing: 2 }));
  reg.title = [{ x: W / 2 - (issuer.length * iSize * 0.78) / 2, y: 70, w: issuer.length * iSize * 0.78, h: 30 }];
  o.push(text(W / 2, 156, s.def.title, { size: 50, fill: c.head, anchor: 'middle', font: FONT.old, italic: true }));
  const number = has('number') ? s.fx.badNumber : s.number;
  o.push(text(W - 66, 72, `No. ${number}`, { size: 18, fill: c.red, anchor: 'end', font: FONT.mono, weight: 700 }));
  reg.number = [{ x: W - 66 - 13 * 11, y: 54, w: 13 * 11 + 6, h: 24 }];
  // figures box
  if (s.def.figures) {
    const [lab, val] = s.def.figures(s, has);
    o.push(`<rect x="62" y="48" width="150" height="70" rx="6" fill="none" stroke="${c.head}" stroke-width="2"/>`);
    o.push(text(137, 70, lab, { size: 11, fill: c.ink, anchor: 'middle', spacing: 2 }));
    o.push(text(137, 104, val, { size: 28, fill: c.val, anchor: 'middle', font: FONT.mono, weight: 700 }));
    reg.amount = [{ x: 56, y: 42, w: 162, h: 82 }];
  }
  // body
  const lines = s.def.lines(s, has);
  let y = 222;
  for (const ln of lines) {
    if (ln.role) {
      const size = ln.role === 'name' ? 38 : 27;
      const box = { x: W / 2 - (ln.t.length * size * 0.5) / 2 - 10, y: y - size * 0.85, w: ln.t.length * size * 0.5 + 20, h: size * 1.15 };
      if (ln.role === 'name' && uv && has('uv-erasure')) o.push(erasureHalo(box, idp));
      o.push(text(W / 2, y, ln.t, { size, fill: c.val, anchor: 'middle', font: FONT.old, italic: true }));
      if (ln.role === 'name') reg['uv-erasure'] = [box];
      if (ln.role === 'date') reg['date-stub'] = [box];
      if (ln.role === 'amount') reg.amount = [...(reg.amount ?? []), box];
      if (ln.role === 'age') reg.age = [box];
      y += size + 16;
    } else {
      o.push(text(W / 2, y, ln.t, { size: 19, fill: c.ink, anchor: 'middle', font: FONT.old }));
      y += 36;
    }
  }
  // register strip
  const sy = 600;
  o.push(`<rect x="70" y="${sy - 34}" width="${W - 140}" height="58" fill="${uv ? '#120a22' : '#ffffff'}" opacity="0.55" stroke="${c.line}"/>`);
  const cells: [string, string, number][] = [
    ['Entry no.', number, 84],
    ['Name in register', `${has('name-stub') ? s.fx.stubName : s.p.last.toUpperCase()}, ${s.p.first.toUpperCase()}`, 300],
    ['Date of event', dNum(has('date-stub') ? s.fx.stubDate : s.event), 640],
    ['Registered', dNum(has('registered') ? s.fx.earlyReg : s.reg), 860],
  ];
  for (const [label, value, x] of cells) {
    const f = field(x, sy + 12, label, value, c, 16);
    o.push(f.svg);
    if (label === 'Name in register') reg['name-stub'] = [f.box];
    if (label === 'Date of event') reg['date-stub'] = [...(reg['date-stub'] ?? []), f.box];
    if (label === 'Registered') reg.registered = [f.box];
  }
  // signatures + seal
  const sr = rng(s.seed ^ 0x51);
  const a = signLine(96, 700, 260, has('registrar') ? s.fx.badRegistrar : s.registrar, s.def.registrarRole, c, sr);
  const b = signLine(W - 356, 700, 260, `${full(s.p2).split(' ')[0]![0]}. ${s.p2.last}`, s.def.second, c, sr);
  o.push(a.svg, b.svg);
  reg.registrar = [a.nameBox, a.box];
  if (!uv) o.push(`<path d="M${W / 2 - 40} 736L${W / 2 - 58} 778L${W / 2 - 30} 768L${W / 2 - 18} 790Z M${W / 2 + 40} 736L${W / 2 + 58} 778L${W / 2 + 30} 768L${W / 2 + 18} 790Z" fill="${c.accent}" opacity="0.85"/>`);
  const se = emboss(W / 2, 690, 56, c, uv, idp, has('seal'), `${s.issuer} · `);
  o.push(se.svg);
  reg.seal = [se.box];
  // microtext
  const m = microRow(60, W - 60, H - 40, 6.5, s.state, has('micro') ? s.fx.micro : null, s.fx.microIdx, c.ink);
  o.push(m.svg);
  reg.micro = [m.box];
  // UV
  if (uv) {
    o.push(fibres(W, H, rng(s.seed ^ 3), 40));
    o.push(uvSymbol(W / 2, 380, 220, has('uv-watermark') ? s.fx.uvSym : s.sym, idp));
  }
  reg['uv-watermark'] = [{ x: W / 2 - 130, y: 260, w: 260, h: 240 }];
  return { svg: o.join(''), regions: reg };
}

export const CERT_TYPES = DEFS.map((d) =>
  makeType<CertSpec>({
    kind: d.kind,
    label: d.label,
    category: d.category,
    w: W,
    h: H,
    flaws: flawsFor(d),
    spec: specFor(d),
    build,
    title: (s) => `${d.label}: ${full(s.p)}, ${MONTHS[s.event.m - 1]} ${s.event.y}`,
    facts: (s) => [`Issued by: ${s.issuer}`, `${d.registrarRole}: ${s.registrar}`, `UV watermark: ${s.sym}`, ...(d.facts ? d.facts(s) : [])],
  }),
);

