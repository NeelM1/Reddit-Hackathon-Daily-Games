/** Legal documents: numbered clauses, parties, witnesses and a notary block. */
import { rng } from '../../rng';
import { FONT, text, type FlawDef, type Mode, type Rect } from '../kit';
import {
  COMPANIES, FIRMS, PALETTES, STATES, STREETS, addDays, addYears, colors, date, defs, dLong, emboss, erasureHalo, fibres, full, inkStamp, moneyWords, money,
  paperBg, person, signLine, typoPhrase, typoSame, type D, type Pal, type Person,
} from './common';
import { makeType, pickFlaws, type Built } from './family';

const W = 820, H = 1100;

type LegalDef = {
  kind: string;
  label: string;
  title: string;
  court?: boolean;
  roles: [string, string];
  clauses: string[];
  amount?: [number, number];
  /** Two dates that must be in order: [label of first, label of second, rule]. */
  term?: [string, string, string];
  termYears?: [number, number];
  witnesses: number;
  notary: boolean;
};

const DEFS: LegalDef[] = [
  { kind: 'last-will', label: 'Last will and testament', title: 'Last Will and Testament', roles: ['Testator', 'Executor'], witnesses: 2, notary: false, amount: [500, 90000],
    clauses: ['I, {P1}, of {ADDR}, being of sound mind, declare this to be my last will and revoke all earlier wills.', 'I appoint {P2} as executor of this will.', 'I leave to my executor, in trust for my heirs, the sum of {AMOUNT}', 'The residue of my estate I leave to the {COUNTY} Hospital.'] },
  { kind: 'property-deed', label: 'Property deed', title: 'Deed of Conveyance', roles: ['Vendor', 'Purchaser'], witnesses: 1, notary: true, amount: [8000, 250000],
    clauses: ['{P1} of {ADDR} conveys to {P2} the freehold land and buildings known as {PROP}.', 'In consideration of the purchase price, receipt of which the Vendor acknowledges: {AMOUNT}', 'The Vendor warrants that the property is free of all charges and encumbrances.', 'Possession passes to the Purchaser on completion.'] },
  { kind: 'lease', label: 'Lease agreement', title: 'Lease Agreement', roles: ['Landlord', 'Tenant'], witnesses: 1, notary: false, amount: [400, 4000], term: ['commencing on', 'and ending on', 'The lease ends after it begins.'], termYears: [1, 5],
    clauses: ['{P1} lets to {P2} the dwelling at {PROP} for the term below.', 'The Tenant shall pay a yearly rent of {AMOUNT}', 'The term of this lease is {TERM}', 'The Tenant shall keep the premises in good repair.'] },
  { kind: 'employment-contract', label: 'Employment contract', title: 'Contract of Employment', roles: ['Employer', 'Employee'], witnesses: 0, notary: false, amount: [900, 9000], term: ['beginning on', 'until', 'Employment ends after it begins.'], termYears: [1, 4],
    clauses: ['{CO} ("the Employer") engages {P2} as a clerk at its offices in {COUNTY}.', 'The Employee shall receive an annual salary of {AMOUNT}', 'The engagement runs {TERM}', 'Either party may end this contract on one month’s written notice.'] },
  { kind: 'power-of-attorney', label: 'Power of attorney', title: 'General Power of Attorney', roles: ['Principal', 'Attorney'], witnesses: 1, notary: true,
    clauses: ['I, {P1}, of {ADDR}, appoint {P2} to be my attorney.', 'My attorney may manage my property, bank accounts and affairs on my behalf.', 'This power continues until revoked by me in writing.', 'I ratify everything my attorney lawfully does under this power.'] },
  { kind: 'affidavit', label: 'Sworn affidavit', title: 'Affidavit', roles: ['Deponent', 'Commissioner'], witnesses: 0, notary: true,
    clauses: ['I, {P1}, of {ADDR}, make oath and say as follows.', 'I was present at {PROP} on the evening described in the complaint.', 'I saw nobody enter or leave the building after nine o’clock.', 'The facts stated here are true to the best of my knowledge.'] },
  { kind: 'court-summons', label: 'Court summons', title: 'Summons to Appear', court: true, roles: ['Clerk of the Court', 'Judge'], witnesses: 0, notary: false, term: ['issued on', 'to appear on', 'The hearing date falls after the date of issue.'], termYears: [0, 0],
    clauses: ['To {P2}, of {ADDR}: you are summoned to appear before this Court.', 'The claim is brought by {P1} for the recovery of a debt of {AMOUNT}', 'You must attend in person on the dates stated below. {TERM}', 'If you fail to appear, judgment may be given against you.'], amount: [50, 3000] },
  { kind: 'bill-of-sale', label: 'Bill of sale', title: 'Bill of Sale', roles: ['Seller', 'Buyer'], witnesses: 1, notary: false, amount: [80, 6000],
    clauses: ['{P1} sells to {P2} the motor vehicle described as {CAR}.', 'The Buyer has paid the full price of {AMOUNT}', 'The Seller declares that the vehicle is their sole property.', 'The vehicle is sold as seen, without further warranty.'] },
  { kind: 'nda', label: 'Confidentiality agreement', title: 'Confidentiality Agreement', roles: ['Company', 'Recipient'], witnesses: 0, notary: false, term: ['effective from', 'and binding until', 'The agreement expires after it takes effect.'], termYears: [2, 10],
    clauses: ['{CO} will disclose to {P2} certain designs and trade secrets.', 'The Recipient shall keep all such information strictly confidential.', 'The obligations of this agreement are {TERM}', 'Breach entitles the Company to damages and an injunction.'] },
  { kind: 'promissory-note', label: 'Promissory note', title: 'Promissory Note', roles: ['Borrower', 'Lender'], witnesses: 1, notary: false, amount: [100, 20000], term: ['dated', 'repayable on', 'The note falls due after the date it was made.'], termYears: [1, 6],
    clauses: ['I, {P1}, promise to pay {P2} or order the principal sum of {AMOUNT}', 'with interest at six per cent a year, the loan {TERM}', 'Payment is to be made at the Lender’s address, {ADDR}.', 'If any instalment is missed, the whole sum becomes due at once.'] },
  { kind: 'divorce-decree', label: 'Divorce decree', title: 'Decree Absolute', court: true, roles: ['Registrar', 'Judge'], witnesses: 0, notary: false,
    clauses: ['In the matter of the marriage of {P1} and {P2}.', 'The Court, having heard the petition, orders that the marriage be dissolved.', 'The Respondent shall pay to the Petitioner a settlement of {AMOUNT}', 'This decree is final and takes effect on the date below.'], amount: [200, 40000] },
  { kind: 'loan-agreement', label: 'Loan agreement', title: 'Loan Agreement', roles: ['Lender', 'Borrower'], witnesses: 1, notary: true, amount: [500, 80000], term: ['advanced on', 'to be repaid by', 'The loan is repaid after it is advanced.'], termYears: [2, 15],
    clauses: ['{P1} agrees to lend to {P2} the sum of {AMOUNT}', 'The loan is {TERM}', 'The Borrower pledges the property at {PROP} as security.', 'Interest accrues monthly at five per cent a year.'] },
  { kind: 'partnership-deed', label: 'Partnership deed', title: 'Deed of Partnership', roles: ['First Partner', 'Second Partner'], witnesses: 2, notary: true, amount: [1000, 60000],
    clauses: ['{P1} and {P2} agree to carry on business together as {FIRM}.', 'Each partner shall contribute capital of {AMOUNT}', 'Profits and losses are shared equally between the partners.', 'The partnership is governed by the laws of {STATE}.'] },
];

type LegalSpec = {
  seed: number;
  def: LegalDef;
  state: string;
  county: string;
  firm: string;
  p1: Person;
  p2: Person;
  witnessNames: Person[];
  addr: string;
  prop: string;
  co: string;
  signed: D;
  start: D;
  end: D;
  amount: number;
  pal: Pal;
  fx: { skip: number; badWords: number; partyTypo: string; notaryCounty: string; notaryDate: D; firmTypo: string; badEnd: D };
};

function flawsFor(d: LegalDef): FlawDef[] {
  const all: Record<string, FlawDef> = {
    clauses: { id: 'clauses', name: 'Skip a clause number', rule: 'Clauses are numbered consecutively from 1.', reveal: 'The clause numbering skips a number.' },
    amount: { id: 'amount', group: 'amt', name: 'Mismatch words and figures', rule: 'Every sum written in words matches its figures in brackets.', reveal: 'The amount in words doesn’t match the figures.' },
    party: { id: 'party', name: 'Misspell a party’s name', rule: 'Each party’s name is spelled the same in the text and under their signature.', reveal: 'A name under a signature is spelled differently.' },
    witness: { id: 'witness', name: 'Drop a witness signature', rule: `The document is signed by ${d.witnesses === 1 ? 'one witness' : `${d.witnesses} witnesses`}.`, reveal: 'A witness line was never signed.' },
    'notary-county': { id: 'notary-county', group: 'seal', name: 'Use another county’s notary seal', rule: 'The notary’s seal names the same county as the heading.', reveal: 'The notary seal is from a different county.' },
    'notary-date': { id: 'notary-date', name: 'Backdate the notary stamp', rule: 'It is notarised on or after the day it was signed.', reveal: 'The notary stamp predates the signing.' },
    dates: { id: 'dates', name: 'Reverse the dates', rule: d.term?.[2] ?? '', reveal: 'The two dates are in the wrong order.' },
    letterhead: { id: 'letterhead', name: 'Misspell the letterhead', rule: 'The letterhead is spelled exactly as in the reference facts.', reveal: 'The letterhead is misspelled.' },
    seal: { id: 'seal', group: 'seal', name: 'Flip the seal emboss', rule: 'The embossed seal is lit from the upper left: its shadow falls down and to the right.', reveal: 'The seal’s shadow falls the wrong way.' },
    'uv-erasure': { id: 'uv-erasure', uv: true, group: 'amt', name: 'Erase and rewrite a figure', rule: 'Under UV, the paper shows no glowing halos from chemical erasure.', reveal: 'Under UV, an erasure halo shows a value was rewritten.' },
  };
  const ids = ['clauses', ...(d.amount ? ['amount'] : []), 'party', ...(d.witnesses ? ['witness'] : []), ...(d.notary ? ['notary-county', 'notary-date'] : []), ...(d.term ? ['dates'] : []), 'letterhead', 'seal', 'uv-erasure'];
  return pickFlaws(all, ids);
}

const wrap = (s: string, max: number) => {
  const out: string[] = [];
  let line = '';
  for (const w of s.split(' ')) {
    if ((line + ' ' + w).trim().length > max) {
      out.push(line.trim());
      line = w;
    } else line += ' ' + w;
  }
  if (line.trim()) out.push(line.trim());
  return out;
};

function specFor(d: LegalDef) {
  return (seed: number): LegalSpec => {
    const r = rng(`${d.kind}:${seed}`);
    const st = r.pick(STATES);
    const county = r.pick(st.counties);
    const signed = date(r, 1925, 1980);
    const start = d.court ? signed : addDays(signed, r.int(0, 30));
    const years = d.termYears ? r.int(d.termYears[0], d.termYears[1]) : 0;
    const end = d.court ? addDays(signed, r.int(14, 60)) : addYears(start, Math.max(1, years));
    const amount = d.amount ? r.int(d.amount[0], d.amount[1]) * 100 + (r.chance(0.4) ? r.pick([25, 50, 75]) : 0) : 0;
    const p2 = person(r);
    const firm = d.court ? `${st.name} County Court of ${county}` : r.pick(FIRMS);
    let badWords = amount + r.pick([100, 1000, 10000, -100].filter((x) => amount + x > 0));
    if (badWords === amount) badWords += 200;
    return {
      seed,
      def: d,
      state: st.name,
      county,
      firm,
      p1: person(r),
      p2,
      witnessNames: [person(r), person(r)],
      addr: `${r.int(2, 140)} ${r.pick(STREETS)}, ${county}`,
      prop: `${r.int(2, 140)} ${r.pick(STREETS)}`,
      co: r.pick(COMPANIES),
      signed,
      start,
      end,
      amount,
      pal: { ...PALETTES[3]!, paper: r.pick(['#f6f1e4', '#f3efe6', '#f1ebdc']), paper2: '#e9dfc8', line: '#e2d7bd' },
      fx: {
        skip: r.int(2, 3),
        badWords,
        partyTypo: typoSame(p2.last, r),
        notaryCounty: r.pick(st.counties.filter((c) => c !== county)),
        notaryDate: addDays(signed, -r.int(2, 120)),
        firmTypo: typoPhrase(firm, r),
        badEnd: d.court ? addDays(signed, -r.int(3, 40)) : addYears(start, -r.int(1, 3)),
      },
    };
  };
}

function fill(t: string, s: LegalSpec) {
  return t
    .replace(/\{P1\}/g, full(s.p1))
    .replace(/\{P2\}/g, full(s.p2))
    .replace(/\{ADDR\}/g, s.addr)
    .replace(/\{PROP\}/g, s.prop)
    .replace(/\{COUNTY\}/g, s.county)
    .replace(/\{CO\}/g, s.co)
    .replace(/\{STATE\}/g, s.state)
    .replace(/\{FIRM\}/g, `${s.p1.last} & ${s.p2.last}`)
    .replace(/\{CAR\}/g, 'a Halberd Roadster, chassis no. HR-40217');
}

function build(s: LegalSpec, flawList: readonly string[], mode: Mode, idp: string): Built {
  const has = (f: string) => flawList.includes(f);
  const uv = mode === 'uv';
  const c = colors(s.pal, mode);
  const r = rng(s.seed ^ 0x1e);
  const reg: Record<string, Rect[]> = {};
  const o: string[] = [defs(idp), paperBg(W, H, c, idp, r, 4, false)];
  // faint ruled lines like legal paper
  o.push(`<path d="M86 40V${H - 40}" stroke="${uv ? '#3a1f4a' : '#c9644f'}" stroke-width="1" opacity="0.5"/>`);
  // letterhead
  const firm = has('letterhead') ? s.fx.firmTypo : s.firm;
  const fSize = Math.min(28, 620 / (firm.length * 0.7));
  o.push(text(W / 2, 74, s.def.court ? firm.toUpperCase() : firm, { size: fSize, fill: c.head, anchor: 'middle', weight: 700, spacing: 1.5 }));
  reg.letterhead = [{ x: W / 2 - (firm.length * fSize * 0.8) / 2, y: 50, w: firm.length * fSize * 0.8, h: 32 }];
  o.push(text(W / 2, 98, s.def.court ? `Sitting at ${s.county}, Republic of ${s.state}` : `Solicitors & Notaries · ${s.county}, ${s.state}`, { size: 13, fill: c.ink, anchor: 'middle', font: FONT.old, italic: true }));
  o.push(`<path d="M60 112H${W - 60}M60 116H${W - 60}" stroke="${c.head}" stroke-width="1"/>`);
  o.push(text(W / 2, 168, s.def.title.toUpperCase(), { size: 28, fill: c.ink, anchor: 'middle', weight: 700, spacing: 3 }));
  o.push(text(W / 2, 198, `Republic of ${s.state} · County of ${s.county}`, { size: 14, fill: c.ink, anchor: 'middle', spacing: 1 }));
  // clauses
  let y = 250;
  const n = s.def.clauses.length;
  for (let i = 0; i < n; i++) {
    const num = has('clauses') && i + 1 >= s.fx.skip ? i + 2 : i + 1;
    const raw = s.def.clauses[i]!;
    const lines = wrap(fill(raw.replace(/ \{AMOUNT\}| \{TERM\}/g, ''), s), 74);
    o.push(text(100, y, `${num}.`, { size: 17, fill: c.ink, font: FONT.old, weight: 700 }));
    if (i + 1 === s.fx.skip) reg.clauses = [{ x: 92, y: y - 18, w: 34, h: 24 }];
    lines.forEach((ln, k) => o.push(text(132, y + k * 24, ln, { size: 16.5, fill: c.val, font: FONT.old })));
    y += lines.length * 24;
    const isAmountClause = s.def.amount && raw.includes('{AMOUNT}');
    if (isAmountClause) {
      const wordsTxt = moneyWords(has('amount') ? s.fx.badWords : s.amount);
      const fig = `(Cr ${money(s.amount)})`;
      const wl = wrap(`${wordsTxt} ${fig}`, 62);
      const box = { x: 150, y: y - 4, w: 560, h: wl.length * 24 + 4 };
      if (uv && has('uv-erasure')) o.push(erasureHalo(box, idp));
      wl.forEach((ln, k) => o.push(text(156, y + 16 + k * 24, ln, { size: 17, fill: c.val, font: FONT.type })));
      reg.amount = [box];
      reg['uv-erasure'] = [box];
      y += wl.length * 24 + 6;
    }
    const isTerm = !!s.def.term && raw.includes('{TERM}');
    if (isTerm && s.def.term) {
      const end = has('dates') ? s.fx.badEnd : s.end;
      const ln = `${s.def.term[0]} ${dLong(s.start)} ${s.def.term[1]} ${dLong(end)}`;
      const box = { x: 150, y: y - 2, w: Math.min(600, ln.length * 9 + 10), h: 28 };
      o.push(text(156, y + 18, ln, { size: 16, fill: c.val, font: FONT.type }));
      reg.dates = [box];
      y += 32;
    }
    y += 16;
  }
  if (!reg['uv-erasure']) {
    // documents without a sum: the erasure sits on the second party's name in clause 1
    reg['uv-erasure'] = [{ x: 132, y: 228, w: 560, h: 50 }];
    if (uv && has('uv-erasure')) o.push(erasureHalo({ x: 300, y: 236, w: 300, h: 30 }, idp));
  }
  if (!reg.clauses) reg.clauses = [{ x: 92, y: 230, w: 34, h: y - 230 }];
  o.push(text(100, y + 10, `Signed on ${dLong(s.signed)}.`, { size: 16, fill: c.ink, font: FONT.old, italic: true }));
  // signatures
  const sr = rng(s.seed ^ 0x5a);
  const sy = Math.max(y + 90, 760);
  const a = signLine(100, sy, 270, full(s.p1), s.def.roles[0], c, sr);
  const b = signLine(450, sy, 270, has('party') ? `${s.p2.first} ${s.fx.partyTypo}` : full(s.p2), s.def.roles[1], c, sr);
  o.push(a.svg, b.svg);
  reg.party = [b.nameBox, a.nameBox];
  // witnesses
  const wy = sy + 88;
  for (let i = 0; i < s.def.witnesses; i++) {
    const signed = !(has('witness') && i === s.def.witnesses - 1);
    const w = signLine(100 + i * 350, wy, 270, full(s.witnessNames[i]!), `Witness ${i + 1}`, c, sr, signed);
    o.push(w.svg);
    if (i === s.def.witnesses - 1) reg.witness = [w.box];
  }
  // seal / notary
  const sealY = Math.min(H - 110, wy + (s.def.witnesses ? 70 : 10));
  const ring = s.def.notary ? `Notary public · County of ${has('notary-county') ? s.fx.notaryCounty : s.county} · ` : `${s.firm} · `;
  const se = emboss(W - 150, sealY, 56, c, uv, idp, has('seal'), ring);
  o.push(se.svg);
  reg.seal = [se.box];
  if (s.def.notary) {
    reg['notary-county'] = [se.box];
    const ns = inkStamp(W - 330, sealY + 8, 54, 'NOTARISED', dateShortish(has('notary-date') ? s.fx.notaryDate : addDays(s.signed, 0)), s.county.toUpperCase(), uv ? '#4b3b80' : '#5b3fa0', -9);
    o.push(ns.svg);
    reg['notary-date'] = [ns.box];
  }
  o.push(text(W / 2, H - 34, 'Page 1 of 1', { size: 11, fill: c.ink, anchor: 'middle', font: FONT.mono }));
  if (uv) o.push(fibres(W, H, rng(s.seed ^ 11), 24));
  return { svg: o.join(''), regions: reg };
}

const dateShortish = (d: D) => `${String(d.d).padStart(2, '0')}.${String(d.m).padStart(2, '0')}.${d.y}`;

export const LEGAL_TYPES = DEFS.map((d) =>
  makeType<LegalSpec>({
    kind: d.kind,
    label: d.label,
    category: 'Legal',
    w: W,
    h: H,
    flaws: flawsFor(d),
    spec: specFor(d),
    build,
    title: (s) => `${d.label} between ${full(s.p1)} and ${full(s.p2)}, ${s.signed.y}`,
    facts: (s) => [`${d.court ? 'Court' : 'Law firm'}: ${s.firm}`, `Venue: County of ${s.county}, Republic of ${s.state}`, ...(d.witnesses ? [`Witnesses required: ${d.witnesses}`] : [])],
  }),
);

