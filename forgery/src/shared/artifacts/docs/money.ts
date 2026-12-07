/** Money paper (cheques, orders, drafts) and records (receipts, invoices, bills). */
import { rng, type Rng } from '../../rng';
import { FONT, text, type FlawDef, type Mode, type Rect } from '../kit';
import {
  BANKS, COMPANIES, PALETTES, STATES, STREETS, addDays, boxStamp, breakCheck, bumpDigit, colors, date, defs, digits, dNum, erasureHalo, fibres, full,
  microRow, money, moneyWords, paperBg, person, signLine, typoPhrase, typoSame, withRoutingCheck, withSumCheck, type D, type Pal, type Person,
} from './common';
import { makeType, pickFlaws, type Built } from './family';

/* ═════════ cheques & orders ═════════ */

const CW = 1000, CH = 460;
type ChequeDef = { kind: string; label: string; title: string; maker: 'person' | 'bank' | 'post' | 'shop'; amount: [number, number]; pal?: number; stub?: boolean };
const CHEQUES: ChequeDef[] = [
  { kind: 'bank-cheque', label: 'Personal cheque', title: '', maker: 'person', amount: [5, 4000], pal: 1 },
  { kind: 'money-order', label: 'Money order', title: 'MONEY ORDER', maker: 'bank', amount: [5, 500], pal: 2, stub: true },
  { kind: 'postal-order', label: 'Postal order', title: 'POSTAL ORDER', maker: 'post', amount: [1, 50], pal: 0, stub: true },
  { kind: 'travellers-cheque', label: "Traveller's cheque", title: 'TRAVELLER’S CHEQUE', maker: 'bank', amount: [10, 100], pal: 6 },
  { kind: 'bank-draft', label: 'Bank draft', title: 'BANK DRAFT', maker: 'bank', amount: [200, 30000], pal: 4 },
  { kind: 'gift-certificate', label: 'Gift certificate', title: 'GIFT CERTIFICATE', maker: 'shop', amount: [5, 200], pal: 5, stub: true },
];

type ChequeSpec = {
  seed: number; def: ChequeDef; bank: string; branch: string; payer: Person; payee: Person; amount: number; dated: D; presented: D; serial: string; routing: string;
  account: string; pal: Pal;
  fx: { badWords: number; serialMicr: string; badRouting: string; stale: D; payeeTypo: string; bankTypo: string; micro: string; microIdx: number };
};

function chequeFlaws(d: ChequeDef): FlawDef[] {
  const all: Record<string, FlawDef> = {
    amount: { id: 'amount', group: 'amt', name: 'Mismatch words and figures', rule: 'The amount in words matches the amount in figures.', reveal: 'The words and figures disagree.' },
    serial: { id: 'serial', group: 'micr', name: 'Mismatch the serial', rule: 'The serial number at the top matches the serial in the magnetic line at the bottom.', reveal: 'The top serial differs from the magnetic-line serial.' },
    routing: { id: 'routing', group: 'micr', name: 'Fudge the routing number', rule: 'Routing numbers check out: digits × 3,7,1,3,7,1,3,7,1 add up to a multiple of 10 (the Tools tab can check it).', reveal: 'The routing number fails its check.' },
    stale: { id: 'stale', name: 'Present it too late', rule: 'It is paid within six months of its date (see the bank’s PAID stamp).', reveal: 'It was paid more than six months after its date.' },
    payee: d.stub
      ? { id: 'payee', name: 'Misspell the payee on the stub', rule: 'The payee’s name is the same on the stub and the order.', reveal: 'The stub names the payee differently.' }
      : { id: 'payee', name: 'Misspell the payee', rule: 'The payee is named exactly as in the reference facts.', reveal: 'The payee’s name is misspelled.' },
    bank: { id: 'bank', name: 'Misspell the bank', rule: 'The issuing bank is named exactly as in the reference facts.', reveal: 'The bank’s name is misspelled.' },
    micro: { id: 'micro', name: 'Corrupt the signature microprint', rule: 'The signature line is microprinted AUTHORIZED SIGNATURE, spelled correctly.', reveal: 'The signature-line microprint is misspelled.' },
    'uv-erasure': { id: 'uv-erasure', uv: true, group: 'amt', name: 'Wash and rewrite the amount', rule: 'Under UV, the paper shows no glowing halos from chemical washing.', reveal: 'Under UV, a halo shows the amount was washed and rewritten.' },
  };
  return pickFlaws(all, ['amount', 'serial', 'routing', 'stale', 'payee', 'bank', 'micro', 'uv-erasure']);
}

function chequeSpec(d: ChequeDef) {
  return (seed: number): ChequeSpec => {
    const r = rng(`${d.kind}:${seed}`);
    const st = r.pick(STATES);
    const amount = r.int(d.amount[0], d.amount[1]) * 100 + (r.chance(0.6) ? r.int(1, 99) : 0);
    const dated = date(r, 1948, 1980);
    const serial = digits(r, 6);
    const routing = withRoutingCheck(digits(r, 8));
    const payee = person(r);
    const bank = d.maker === 'post' ? `${st.name} Post Office` : d.maker === 'shop' ? r.pick(['Harrowgate Department Store', 'Lindqvist & Sons Emporium', 'The Grand Bazaar']) : r.pick(BANKS);
    let badWords = amount + r.pick([100, 1000, 900, -100].filter((x) => amount + x > 0));
    if (badWords === amount) badWords += 1000;
    return {
      seed, def: d, bank, branch: `${r.pick(st.counties)} branch`, payer: person(r), payee, amount, dated, presented: addDays(dated, r.int(2, 60)), serial, routing,
      account: withSumCheck(digits(r, 7)), pal: PALETTES[d.pal ?? 1]!,
      fx: { badWords, serialMicr: bumpDigit(serial, r, false), badRouting: breakCheck(routing, r), stale: addDays(dated, r.int(200, 500)), payeeTypo: typoSame(payee.last, r), bankTypo: typoPhrase(bank, r), micro: typoSame('AUTHORIZED', r), microIdx: r.int(0, 3) },
    };
  };
}

function chequeBuild(s: ChequeSpec, flawList: readonly string[], mode: Mode, idp: string): Built {
  const has = (f: string) => flawList.includes(f);
  const uv = mode === 'uv';
  const c = colors(s.pal, mode);
  const r = rng(s.seed ^ 0xc4);
  const reg: Record<string, Rect[]> = {};
  const o: string[] = [defs(idp), paperBg(CW, CH, c, idp, r, 10)];
  const x0 = s.def.stub ? 250 : 40;
  if (s.def.stub) {
    o.push(`<path d="M${x0 - 20} 10V${CH - 10}" stroke="${c.ink}" stroke-width="1.2" stroke-dasharray="6 6"/>`);
    o.push(text(30, 60, 'COUNTERFOIL', { size: 12, fill: c.ink, spacing: 2 }));
    o.push(text(30, 110, 'PAY TO', { size: 10, fill: c.ink, spacing: 1.5 }));
    const nm = has('payee') ? `${s.payee.first} ${s.fx.payeeTypo}` : full(s.payee);
    o.push(text(30, 134, nm, { size: Math.min(17, 190 / (nm.length * 0.55)), fill: c.val, font: FONT.type }));
    reg.payee = [{ x: 24, y: 116, w: 200, h: 26 }];
    o.push(text(30, 186, 'AMOUNT', { size: 10, fill: c.ink, spacing: 1.5 }), text(30, 214, `Cr ${money(s.amount)}`, { size: 20, fill: c.val, font: FONT.mono, weight: 700 }));
    o.push(text(30, 266, 'DATE', { size: 10, fill: c.ink, spacing: 1.5 }), text(30, 290, dNum(s.dated), { size: 16, fill: c.val, font: FONT.type }));
    o.push(text(30, 342, `No. ${s.serial}`, { size: 15, fill: c.red, font: FONT.mono, weight: 700 }));
  }
  // header
  const bank = has('bank') ? s.fx.bankTypo : s.bank;
  o.push(text(x0 + 10, 56, bank.toUpperCase(), { size: Math.min(24, 520 / (bank.length * 0.75)), fill: c.head, weight: 700, spacing: 1.2 }));
  reg.bank = [{ x: x0, y: 34, w: Math.min(560, bank.length * 18), h: 30 }];
  o.push(text(x0 + 10, 78, s.branch, { size: 13, fill: c.ink, font: FONT.old, italic: true }));
  if (s.def.title) o.push(text(CW - 40, 100, s.def.title, { size: 20, fill: c.head, anchor: 'end', weight: 700, spacing: 3 }));
  o.push(text(CW - 40, 56, s.serial, { size: 22, fill: c.red, anchor: 'end', font: FONT.mono, weight: 700 }));
  reg.serial = [{ x: CW - 40 - 6 * 14 - 6, y: 36, w: 6 * 14 + 12, h: 26 }];
  // date
  o.push(text(CW - 300, 140, 'DATE', { size: 10, fill: c.ink, spacing: 1.5 }), text(CW - 250, 140, dNum(s.dated), { size: 20, fill: c.val, font: FONT.type }));
  o.push(`<path d="M${CW - 255} 146H${CW - 40}" stroke="${c.ink}" stroke-width="0.8"/>`);
  // payee
  o.push(text(x0 + 10, 196, 'PAY', { size: 11, fill: c.ink, spacing: 1.5 }));
  const payeeName = !s.def.stub && has('payee') ? `${s.payee.first} ${s.fx.payeeTypo}` : full(s.payee);
  o.push(text(x0 + 60, 196, payeeName, { size: 24, fill: c.val, font: FONT.old, italic: true }));
  o.push(`<path d="M${x0 + 56} 202H${CW - 240}" stroke="${c.ink}" stroke-width="0.8"/>`);
  if (!s.def.stub) reg.payee = [{ x: x0 + 54, y: 174, w: payeeName.length * 13 + 12, h: 32 }];
  else reg.payee = [...reg.payee!, { x: x0 + 54, y: 174, w: payeeName.length * 13 + 12, h: 32 }];
  // figures box
  o.push(`<rect x="${CW - 220}" y="168" width="180" height="46" rx="4" fill="${uv ? '#120a22' : '#fff'}" opacity="0.7" stroke="${c.ink}"/>`);
  o.push(text(CW - 130, 200, `Cr ${money(s.amount)}`, { size: 22, fill: c.val, anchor: 'middle', font: FONT.mono, weight: 700 }));
  // words
  const wordsTxt = moneyWords(has('amount') ? s.fx.badWords : s.amount);
  const wSize = Math.min(19, (CW - x0 - 80) / (wordsTxt.length * 0.5));
  const wBox = { x: x0 + 4, y: 230, w: CW - x0 - 40, h: 34 };
  if (uv && has('uv-erasure')) o.push(erasureHalo(wBox, idp));
  o.push(text(x0 + 10, 256, wordsTxt, { size: wSize, fill: c.val, font: FONT.type }));
  o.push(`<path d="M${x0 + 6} 264H${CW - 40}" stroke="${c.ink}" stroke-width="0.8"/>`);
  reg.amount = [wBox, { x: CW - 226, y: 162, w: 192, h: 58 }];
  reg['uv-erasure'] = [wBox];
  // signature with microprint line
  const sr = rng(s.seed ^ 0x3d);
  const sl = signLine(CW - 360, 340, 300, full(s.payer), s.def.maker === 'person' ? 'Drawer' : 'Authorised officer', c, sr);
  o.push(sl.svg);
  const m = microRow(CW - 360, CW - 60, 338, 5.5, 'AUTHORIZED SIGNATURE', has('micro') ? `${s.fx.micro} SIGNATURE` : null, s.fx.microIdx, c.ink);
  o.push(m.svg);
  reg.micro = [m.box];
  // PAID stamp
  const ps = boxStamp(x0 + 190, 330, 210, 'PAID', dNum(has('stale') ? s.fx.stale : s.presented), uv ? '#4b3b80' : '#b0362b', -7);
  o.push(ps.svg);
  reg.stale = [ps.box];
  // MICR line
  const routing = has('routing') ? s.fx.badRouting : s.routing;
  const serialM = has('serial') ? s.fx.serialMicr : s.serial;
  const micr = `:${routing}:  ${s.account}"  ${serialM}`;
  o.push(text(x0 + 20, CH - 30, micr, { size: 22, fill: uv ? '#4c3f86' : '#1a1a1a', font: FONT.mono, spacing: 2 }));
  const cw = 22 * 0.6125 + 2;
  reg.routing = [{ x: x0 + 20, y: CH - 52, w: 11 * cw, h: 28 }];
  reg.serial.push({ x: x0 + 20 + (micr.length - 6) * cw - 6, y: CH - 52, w: 6 * cw + 12, h: 28 });
  if (uv) o.push(fibres(CW, CH, rng(s.seed ^ 6), 26));
  return { svg: o.join(''), regions: reg };
}

export const CHEQUE_TYPES = CHEQUES.map((d) =>
  makeType<ChequeSpec>({
    kind: d.kind, label: d.label, category: 'Money', w: CW, h: CH, flaws: chequeFlaws(d), spec: chequeSpec(d), build: chequeBuild,
    title: (s) => `${d.label} for Cr ${money(s.amount)}, ${s.bank}`,
    facts: (s) => [`Issuer: ${s.bank}`, `Payee: ${full(s.payee)}`, 'Magnetic line: :routing:  account"  serial'],
  }),
);

/* ═════════ receipts, invoices, bills ═════════ */

const LW = 760, LH = 1000;
type LedgerDef = { kind: string; label: string; title: string; issuer: (r: Rng, st: string) => string; items: [string, number][]; tax: number; stampWord: string; pal?: number; party: string };
const LEDGERS: LedgerDef[] = [
  { kind: 'shop-receipt', label: 'Shop receipt', title: 'RECEIPT', issuer: (r) => r.pick(['Harrowgate Department Store', 'Moorland Mills Shop', 'The Grand Bazaar']), items: [['Wool overcoat', 2400], ['Leather gloves', 650], ['Silk scarf', 480], ['Umbrella', 320], ['Hat box', 150], ['Cufflinks', 900]], tax: 10, stampWord: 'PAID', pal: 3, party: 'Customer' },
  { kind: 'invoice', label: 'Trade invoice', title: 'INVOICE', issuer: (r) => r.pick(COMPANIES), items: [['Steel rivets (gross)', 1250], ['Brass fittings', 840], ['Copper wire, 50 yd', 1990], ['Carriage', 600], ['Crating', 350], ['Oak planks', 2200]], tax: 15, stampWord: 'PAID', pal: 1, party: 'Bill to' },
  { kind: 'hotel-bill', label: 'Hotel bill', title: 'GUEST ACCOUNT', issuer: (r) => r.pick(['Grand Hotel Valemoor', 'The Harbour Arms', 'Hotel Belcourt']), items: [['Room, per night', 1800], ['Breakfast', 350], ['Laundry', 220], ['Telephone', 140], ['Dinner', 760], ['Newspapers', 60]], tax: 12, stampWord: 'SETTLED', pal: 0, party: 'Guest' },
  { kind: 'customs-declaration', label: 'Customs declaration', title: 'CUSTOMS DECLARATION', issuer: (_r, st) => `${st} Customs & Excise`, items: [['Wristwatch', 9000], ['Perfume, 2 bottles', 2600], ['Camera', 14000], ['Wine, 3 bottles', 1800], ['Tobacco, 200 g', 1200], ['Silk fabric', 4300]], tax: 20, stampWord: 'CLEARED', pal: 6, party: 'Traveller' },
  { kind: 'bill-of-lading', label: 'Bill of lading', title: 'BILL OF LADING', issuer: () => 'Bluewater Shipping Co.', items: [['Crates of tea', 4800], ['Bales of cotton', 6200], ['Barrels of oil', 7400], ['Machine parts', 9900], ['Sacks of grain', 3100], ['Timber', 5500]], tax: 5, stampWord: 'SHIPPED', pal: 2, party: 'Consignee' },
  { kind: 'pay-slip', label: 'Pay slip', title: 'PAY ADVICE', issuer: (r) => r.pick(COMPANIES), items: [['Basic wage', 9600], ['Overtime', 1450], ['Night allowance', 800], ['Travel allowance', 450], ['Bonus', 2000], ['Tool allowance', 300]], tax: 18, stampWord: 'ISSUED', pal: 4, party: 'Employee' },
];

type LedgerSpec = {
  seed: number; def: LedgerDef; issuer: string; addr: string; who: Person; dated: D; paid: D; number: string; lines: { name: string; qty: number; unit: number }[]; pal: Pal;
  fx: { badLine: number; badLineAmt: number; badTotal: number; badTaxRate: number; earlyStamp: D; issuerTypo: string; badNumber: string };
};

function ledgerFlaws(d: LedgerDef): FlawDef[] {
  const all: Record<string, FlawDef> = {
    line: { id: 'line', name: 'Miscalculate a line', rule: 'Each line amount is quantity × unit price.', reveal: 'One line amount isn’t quantity × price.' },
    total: { id: 'total', group: 'amt', name: 'Inflate the total', rule: 'The total is the subtotal plus tax.', reveal: 'The total doesn’t add up.' },
    tax: { id: 'tax', name: 'Use the wrong tax rate', rule: `Tax is charged at ${d.tax}% (see reference facts).`, reveal: `Tax wasn’t charged at ${d.tax}%.` },
    stamp: { id: 'stamp', name: 'Backdate the stamp', rule: `The ${d.stampWord} stamp is dated on or after the document date.`, reveal: `The ${d.stampWord} stamp predates the document.` },
    issuer: { id: 'issuer', name: 'Misspell the issuer', rule: 'The issuer is named exactly as in the reference facts.', reveal: 'The issuer’s name is misspelled.' },
    number: { id: 'number', name: 'Fudge the reference number', rule: 'The reference number’s last digit is the sum of the others, ignoring tens.', reveal: 'The reference number’s check digit is wrong.' },
    'uv-erasure': { id: 'uv-erasure', uv: true, group: 'amt', name: 'Wash and rewrite a figure', rule: 'Under UV, the paper shows no glowing halos from chemical washing.', reveal: 'Under UV, a halo shows the total was rewritten.' },
  };
  return pickFlaws(all, ['line', 'total', 'tax', 'stamp', 'issuer', 'number', 'uv-erasure']);
}

function ledgerSpec(d: LedgerDef) {
  return (seed: number): LedgerSpec => {
    const r = rng(`${d.kind}:${seed}`);
    const st = r.pick(STATES);
    const lines = r.shuffle(d.items).slice(0, r.int(3, 5)).map(([name, unit]) => ({ name, qty: r.int(1, 6), unit: unit + r.int(-2, 4) * 10 }));
    const dated = date(r, 1948, 1980);
    const number = withSumCheck(digits(r, 6));
    const issuer = d.issuer(r, st.name);
    const badLine = r.int(0, lines.length - 1);
    return {
      seed, def: d, issuer, addr: `${r.int(2, 140)} ${r.pick(STREETS)}, ${r.pick(st.counties)}`, who: person(r), dated, paid: addDays(dated, r.int(0, 20)), number, lines, pal: PALETTES[d.pal ?? 3]!,
      fx: { badLine, badLineAmt: lines[badLine]!.qty * lines[badLine]!.unit + r.pick([100, 1000, -100, 500]), badTotal: r.pick([100, 1000, 500, 200]), badTaxRate: d.tax + r.pick([-5, 5, 2, 3]), earlyStamp: addDays(dated, -r.int(2, 60)), issuerTypo: typoPhrase(issuer, r), badNumber: breakCheck(number, r) },
    };
  };
}

function ledgerBuild(s: LedgerSpec, flawList: readonly string[], mode: Mode, idp: string): Built {
  const has = (f: string) => flawList.includes(f);
  const uv = mode === 'uv';
  const c = colors(s.pal, mode);
  const r = rng(s.seed ^ 0x1d);
  const reg: Record<string, Rect[]> = {};
  const o: string[] = [defs(idp), paperBg(LW, LH, c, idp, r, 4, false)];
  // perforated top edge like a pad
  for (let x = 12; x < LW; x += 16) o.push(`<circle cx="${x}" cy="10" r="3" fill="${uv ? '#0b0616' : '#1d1d1d'}" opacity="0.45"/>`);
  const issuer = has('issuer') ? s.fx.issuerTypo : s.issuer;
  o.push(text(LW / 2, 80, issuer.toUpperCase(), { size: Math.min(28, 640 / (issuer.length * 0.75)), fill: c.head, anchor: 'middle', weight: 700, spacing: 1.5 }));
  reg.issuer = [{ x: 40, y: 54, w: LW - 80, h: 34 }];
  o.push(text(LW / 2, 106, s.addr, { size: 14, fill: c.ink, anchor: 'middle', font: FONT.old, italic: true }));
  o.push(`<path d="M50 124H${LW - 50}" stroke="${c.head}" stroke-width="2"/>`);
  o.push(text(60, 172, s.def.title, { size: 30, fill: c.ink, weight: 700, spacing: 3 }));
  const num = has('number') ? s.fx.badNumber : s.number;
  o.push(text(LW - 60, 160, `No. ${num}`, { size: 18, fill: c.red, anchor: 'end', font: FONT.mono, weight: 700 }));
  reg.number = [{ x: LW - 60 - 11 * 11.5, y: 142, w: 11 * 11.5 + 6, h: 24 }];
  o.push(text(LW - 60, 186, `Date: ${dNum(s.dated)}`, { size: 15, fill: c.val, anchor: 'end', font: FONT.type }));
  o.push(text(60, 220, `${s.def.party}: ${full(s.who)}`, { size: 16, fill: c.val, font: FONT.type }));
  // table
  let y = 270;
  o.push(`<path d="M50 ${y - 24}H${LW - 50}M50 ${y + 6}H${LW - 50}" stroke="${c.ink}" stroke-width="1"/>`);
  o.push(text(60, y - 4, 'ITEM', { size: 11, fill: c.ink, spacing: 1.5 }), text(430, y - 4, 'QTY', { size: 11, fill: c.ink, spacing: 1.5, anchor: 'end' }), text(560, y - 4, 'UNIT', { size: 11, fill: c.ink, spacing: 1.5, anchor: 'end' }), text(LW - 60, y - 4, 'AMOUNT', { size: 11, fill: c.ink, spacing: 1.5, anchor: 'end' }));
  y += 40;
  let sub = 0;
  s.lines.forEach((ln, i) => {
    const real = ln.qty * ln.unit;
    const shown = has('line') && i === s.fx.badLine ? s.fx.badLineAmt : real;
    sub += shown;
    o.push(text(60, y, ln.name, { size: 17, fill: c.val, font: FONT.type }), text(430, y, String(ln.qty), { size: 17, fill: c.val, font: FONT.mono, anchor: 'end' }), text(560, y, money(ln.unit), { size: 17, fill: c.val, font: FONT.mono, anchor: 'end' }), text(LW - 60, y, money(shown), { size: 17, fill: c.val, font: FONT.mono, anchor: 'end' }));
    if (i === s.fx.badLine) reg.line = [{ x: 50, y: y - 20, w: LW - 100, h: 28 }];
    o.push(`<path d="M50 ${y + 12}H${LW - 50}" stroke="${c.line}" stroke-width="0.8" stroke-dasharray="3 3"/>`);
    y += 42;
  });
  y += 10;
  const rate = has('tax') ? s.fx.badTaxRate : s.def.tax;
  const tax = Math.round((sub * rate) / 100);
  const total = sub + tax + (has('total') ? s.fx.badTotal : 0);
  const sumRow = (label: string, v: string, big = false) => {
    o.push(text(560, y, label, { size: big ? 18 : 15, fill: c.ink, anchor: 'end', weight: big ? 700 : 400, spacing: 1 }), text(LW - 60, y, v, { size: big ? 22 : 17, fill: big ? c.red : c.val, font: FONT.mono, anchor: 'end', weight: big ? 700 : 400 }));
    y += big ? 44 : 34;
  };
  sumRow('Subtotal', money(sub));
  reg.tax = [{ x: 380, y: y - 22, w: LW - 430, h: 30 }];
  sumRow(`Tax ${rate}%`, money(tax));
  const totalBox = { x: 380, y: y - 26, w: LW - 430, h: 36 };
  if (uv && has('uv-erasure')) o.push(erasureHalo(totalBox, idp));
  sumRow('TOTAL Cr', money(total), true);
  reg.total = [totalBox];
  reg['uv-erasure'] = [totalBox];
  // stamp + signature
  const st = boxStamp(220, y + 70, 240, s.def.stampWord, dNum(has('stamp') ? s.fx.earlyStamp : s.paid), uv ? '#4b3b80' : '#b0362b', -8);
  o.push(st.svg);
  reg.stamp = [st.box];
  o.push(signLine(LW - 320, y + 110, 260, `for ${s.issuer.split(' ')[0]}`, 'Received with thanks', c, rng(s.seed ^ 4)).svg);
  o.push(text(LW / 2, LH - 40, 'Please retain this document · E. & O.E.', { size: 12, fill: c.ink, anchor: 'middle', font: FONT.old, italic: true }));
  if (uv) o.push(fibres(LW, LH, rng(s.seed ^ 8), 20));
  return { svg: o.join(''), regions: reg };
}

export const LEDGER_TYPES = LEDGERS.map((d) =>
  makeType<LedgerSpec>({
    kind: d.kind, label: d.label, category: 'Records', w: LW, h: LH, flaws: ledgerFlaws(d), spec: ledgerSpec(d), build: ledgerBuild,
    title: (s) => `${d.label} from ${s.issuer}, ${s.dated.y}`,
    facts: (s) => [`Issuer: ${s.issuer}`, `Tax rate: ${d.tax}%`],
  }),
);
