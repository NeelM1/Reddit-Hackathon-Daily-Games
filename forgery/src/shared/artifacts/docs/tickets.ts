/** Tickets and passes with a tear-off stub: travel, events, admissions. */
import { rng, type Rng } from '../../rng';
import { FONT, text, type FlawDef, type Mode, type Rect } from '../kit';
import {
  DAYS, MONTHS, PALETTES, STATES, UV_SYMBOLS, barcode, breakCheck, bumpDigit, colors, date, defs, digits, fibres, full, monthStart, paperBg, person,
  typoPhrase, uvSymbol, weekday, withLuhn, type D, type Pal, type Person, type UvSymbol,
} from './common';
import { makeType, pickFlaws, type Built } from './family';

const W = 1000, H = 420, STUB = 760;

type TicketDef = {
  kind: string;
  label: string;
  operator: (r: Rng, state: string) => string;
  title: string;
  /** Main line, e.g. route or event name. */
  what: (r: Rng, state: { capital: string; counties: string[] }) => string;
  /** Two time labels that must be in order. */
  times: [string, string];
  classes: [string, number][];
  seat: (r: Rng) => string;
  pal?: number;
};

const DEFS: TicketDef[] = [
  { kind: 'rail-ticket', label: 'Rail ticket', operator: (_r, s) => `${s} State Railways`, title: 'RAIL TICKET', what: (r, s) => `${s.capital} → ${r.pick(s.counties)}`, times: ['Departs', 'Arrives'], classes: [['First', 1250], ['Second', 780], ['Third', 420]], seat: (r) => `Coach ${String.fromCharCode(65 + r.int(0, 7))} · Seat ${r.int(1, 64)}`, pal: 2 },
  { kind: 'boarding-pass', label: 'Boarding pass', operator: (r) => r.pick(['Starling Airways', 'Corvine Air', 'Aldmere Air Transport']), title: 'BOARDING PASS', what: (r, s) => `${s.capital.toUpperCase()} → ${r.pick(['NORDHAVEN', 'LISSEL', 'KELLMARK', 'SAINT BRISE'])}`, times: ['Boarding', 'Departs'], classes: [['First', 9800], ['Business', 6400], ['Economy', 2900]], seat: (r) => `Seat ${r.int(1, 32)}${String.fromCharCode(65 + r.int(0, 5))} · Gate ${r.int(1, 18)}`, pal: 1 },
  { kind: 'concert-ticket', label: 'Concert ticket', operator: (r) => r.pick(['The Orpheum Ballroom', 'Grand Mercury Hall', 'Rosewood Pavilion']), title: 'ADMIT ONE', what: (r) => r.pick(['THE VELVET COMETS', 'SILVER MOTH', 'MIDNIGHT ORCHARD', 'THE PAPER LIONS']), times: ['Doors', 'Show'], classes: [['Stalls', 450], ['Circle', 350], ['Balcony', 250]], seat: (r) => `Row ${String.fromCharCode(65 + r.int(0, 15))} · Seat ${r.int(1, 40)}`, pal: 4 },
  { kind: 'ferry-ticket', label: 'Ferry ticket', operator: (r) => r.pick(['Bluewater Shipping Co.', 'Northern Sound Ferries']), title: 'FERRY PASSAGE', what: (r, s) => `${s.capital} → ${r.pick(['Isle of Varrow', 'Kelso Point', 'Fenwick Pier'])}`, times: ['Sails', 'Docks'], classes: [['Cabin', 1600], ['Saloon', 900], ['Deck', 500]], seat: (r) => `Berth ${r.int(1, 120)}`, pal: 6 },
  { kind: 'theatre-ticket', label: 'Theatre ticket', operator: (r) => r.pick(['Royal Lyceum Theatre', 'The Avalon Theatre']), title: 'THEATRE', what: (r) => r.pick(['THE WINTER WALTZ', 'A CLERK’S TALE', 'LANTERNS AT SEA', 'THE GLASS HOUSE']), times: ['Curtain', 'Interval'], classes: [['Box', 900], ['Stalls', 600], ['Gallery', 300]], seat: (r) => `Row ${String.fromCharCode(65 + r.int(0, 15))} · Seat ${r.int(1, 30)}`, pal: 0 },
  { kind: 'cinema-ticket', label: 'Cinema ticket', operator: (r) => r.pick(['The Odeon Picture House', 'Bijou Cinema']), title: 'PICTURE HOUSE', what: (r) => r.pick(['NIGHT TRAIN TO LISSEL', 'THE COPPER KETTLE', 'STARLIGHT EXPRESS']), times: ['Doors', 'Feature'], classes: [['Balcony', 180], ['Stalls', 120], ['Front', 80]], seat: (r) => `Seat ${r.int(1, 300)}`, pal: 5 },
  { kind: 'museum-admission', label: 'Museum admission', operator: (_r, s) => `National Museum of ${s}`, title: 'ADMISSION', what: (r) => r.pick(['TREASURES OF THE DEEP', 'THE AGE OF STEAM', 'MASTERS OF THE NORTH']), times: ['Entry', 'Closes'], classes: [['Adult', 300], ['Student', 150], ['Child', 80]], seat: (r) => `Gallery ${r.int(1, 12)}`, pal: 3 },
  { kind: 'football-ticket', label: 'Match ticket', operator: (r) => r.pick(['Harbourside Athletic', 'Kellmark United']), title: 'MATCH DAY', what: (r) => r.pick(['ATHLETIC v ROVERS', 'UNITED v WANDERERS', 'CITY v ALBION']), times: ['Gates', 'Kick-off'], classes: [['Grandstand', 500], ['Terrace', 200], ['Enclosure', 300]], seat: (r) => `Block ${r.int(1, 30)} · Row ${r.int(1, 40)}`, pal: 2 },
  { kind: 'bus-pass', label: 'Coach ticket', operator: (_r, s) => `${s} Motor Coaches`, title: 'COACH TICKET', what: (r, s) => `${s.capital} → ${r.pick(s.counties)}`, times: ['Departs', 'Arrives'], classes: [['Express', 640], ['Standard', 380], ['Concession', 190]], seat: (r) => `Seat ${r.int(1, 48)}`, pal: 1 },
  { kind: 'lottery-ticket', label: 'Lottery ticket', operator: (_r, s) => `${s} State Lottery`, title: 'LOTTERY', what: (r) => `DRAW No. ${r.int(100, 999)}`, times: ['Sales close', 'Draw'], classes: [['Full', 200], ['Half', 100], ['Quarter', 50]], seat: (r) => `Book ${r.int(1, 99)} · Leaf ${r.int(1, 50)}`, pal: 0 },
];

type TicketSpec = {
  seed: number;
  def: TicketDef;
  op: string;
  what: string;
  p: Person;
  date: D;
  t1: number;
  t2: number;
  cls: number;
  seat: string;
  number: string;
  pal: Pal;
  sym: UvSymbol;
  fx: { wd: number; stubSeat: string; t2: number; price: number; badNumber: string; barcodeNo: string; opTypo: string; uvSym: UvSymbol };
};

const hm = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const cr = (c: number) => `Cr ${Math.floor(c / 100)}.${String(c % 100).padStart(2, '0')}`;

function flawsFor(d: TicketDef): FlawDef[] {
  const all: Record<string, FlawDef> = {
    weekday: { id: 'weekday', name: 'Get the weekday wrong', rule: 'The weekday matches the date (see the calendar in the reference facts).', reveal: 'The weekday doesn’t match the date.' },
    times: { id: 'times', name: 'Swap the times', rule: `${d.times[0]} comes before ${d.times[1]}.`, reveal: 'The times are in the wrong order.' },
    stub: { id: 'stub', name: 'Mismatch the stub', rule: 'The tear-off stub repeats the seat exactly.', reveal: 'The stub shows a different seat.' },
    fare: { id: 'fare', name: 'Charge the wrong fare', rule: 'The price matches the fare table in the reference facts.', reveal: 'The price doesn’t match the fare table.' },
    number: { id: 'number', group: 'number', name: 'Fudge the check digit', rule: 'The ticket number passes the Luhn check (the Tools tab can check it).', reveal: 'The ticket number fails its check digit.' },
    barcode: { id: 'barcode', group: 'number', name: 'Mismatch the barcode', rule: 'The digits under the barcode match the ticket number.', reveal: 'The barcode digits differ from the ticket number.' },
    operator: { id: 'operator', name: 'Misspell the operator', rule: 'The operator is named exactly as in the reference facts.', reveal: 'The operator’s name is misspelled.' },
    'uv-mark': { id: 'uv-mark', uv: true, name: 'Swap the UV mark', rule: 'Under UV, the security mark named in the reference facts glows on the ticket.', reveal: 'The UV security mark is the wrong one.' },
  };
  return pickFlaws(all, ['weekday', 'times', 'stub', 'fare', 'number', 'barcode', 'operator', 'uv-mark']);
}

function specFor(d: TicketDef) {
  return (seed: number): TicketSpec => {
    const r = rng(`${d.kind}:${seed}`);
    const st = r.pick(STATES);
    const dt = date(r, 1952, 1979);
    const wd = weekday(dt);
    const t1 = r.int(6 * 4, 20 * 4) * 15;
    const t2 = t1 + r.int(2, 12) * 15;
    const number = withLuhn(digits(r, 11));
    const seat = d.seat(r);
    let stubSeat = d.seat(r);
    if (stubSeat === seat) stubSeat = seat.replace(/\d+$/, (m) => String(Number(m) + 1));
    const cls = r.int(0, 2);
    const sym = r.pick(UV_SYMBOLS);
    const op = d.operator(r, st.name);
    return {
      seed, def: d, op, what: d.what(r, st), p: person(r), date: dt, t1, t2, cls, seat, number,
      pal: PALETTES[d.pal ?? r.int(0, PALETTES.length - 1)]!, sym,
      fx: { wd: (wd + r.int(1, 6)) % 7, stubSeat, t2: t1 - r.int(1, 8) * 15, price: d.classes[(cls + 1) % 3]![1], badNumber: breakCheck(number, r), barcodeNo: bumpDigit(number, r), opTypo: typoPhrase(op, r), uvSym: r.pick(UV_SYMBOLS.filter((x) => x !== sym)) },
    };
  };
}

function build(s: TicketSpec, flawList: readonly string[], mode: Mode, idp: string): Built {
  const has = (f: string) => flawList.includes(f);
  const uv = mode === 'uv';
  const c = colors(s.pal, mode);
  const r = rng(s.seed ^ 0x7c);
  const reg: Record<string, Rect[]> = {};
  const o: string[] = [defs(idp), paperBg(W, H, c, idp, r, 18)];
  // band
  o.push(`<path d="M1 19a18 18 0 0 1 18-18H${STUB - 10}V${H - 1}H19a18 18 0 0 1-18-18Z" fill="none"/><rect x="1" y="1" width="58" height="${H - 2}" rx="18" fill="${uv ? '#251a44' : c.head}"/>`);
  o.push(text(38, H / 2, s.def.title, { size: 26, fill: uv ? UV_TXT : '#fff', anchor: 'middle', weight: 700, spacing: 4, extra: `transform="rotate(-90 38 ${H / 2})"` }));
  // perforation
  for (let y = 10; y < H; y += 14) o.push(`<circle cx="${STUB}" cy="${y}" r="3.2" fill="${uv ? '#0b0616' : '#1d1d1d'}" opacity="0.55"/>`);
  // operator + main
  const op = has('operator') ? s.fx.opTypo : s.op;
  o.push(text(90, 58, op.toUpperCase(), { size: 22, fill: c.head, weight: 700, spacing: 1.5 }));
  reg.operator = [{ x: 84, y: 36, w: Math.min(640, op.length * 18), h: 30 }];
  o.push(text(90, 120, s.what, { size: s.what.length > 22 ? 34 : 42, fill: c.val, font: FONT.poster, spacing: 1.5 }));
  // date line
  const wd = DAYS[has('weekday') ? s.fx.wd : weekday(s.date)]!.toUpperCase();
  const dateTxt = `${wd} ${s.date.d} ${MONTHS[s.date.m - 1]!.toUpperCase()} ${s.date.y}`;
  o.push(text(90, 176, dateTxt, { size: 24, fill: c.ink, font: FONT.poster, spacing: 1.5 }));
  reg.weekday = [{ x: 84, y: 154, w: dateTxt.length * 11.5 + 12, h: 30 }];
  // times
  const t2 = has('times') ? s.fx.t2 : s.t2;
  const ft = (x: number, label: string, v: string) => text(x, 224, label.toUpperCase(), { size: 11, fill: c.ink, spacing: 1.5 }) + text(x, 256, v, { size: 30, fill: c.val, font: FONT.mono, weight: 700 });
  o.push(ft(90, s.def.times[0], hm(s.t1)), ft(270, s.def.times[1], hm(t2)));
  reg.times = [{ x: 84, y: 210, w: 300, h: 54 }];
  // class, seat, price
  const [cls, price] = s.def.classes[s.cls]!;
  o.push(text(470, 224, 'CLASS', { size: 11, fill: c.ink, spacing: 1.5 }), text(470, 256, cls.toUpperCase(), { size: 24, fill: c.val, font: FONT.type }));
  o.push(text(470, 296, 'SEAT', { size: 11, fill: c.ink, spacing: 1.5 }), text(470, 324, s.seat, { size: 20, fill: c.val, font: FONT.type }));
  o.push(text(90, 296, 'FARE', { size: 11, fill: c.ink, spacing: 1.5 }), text(90, 328, cr(has('fare') ? s.fx.price : price), { size: 28, fill: c.red, font: FONT.mono, weight: 700 }));
  reg.fare = [{ x: 84, y: 282, w: 180, h: 54 }];
  o.push(text(90, 368, `Passenger / guest: ${full(s.p)}`, { size: 14, fill: c.ink, font: FONT.type }));
  // number
  const num = has('number') ? s.fx.badNumber : s.number;
  o.push(text(STUB - 30, 58, `No. ${num}`, { size: 16, fill: c.red, font: FONT.mono, anchor: 'end', weight: 700 }));
  const nw = (num.length + 4) * 16 * 0.6125;
  const numBox = { x: STUB - 30 - nw - 6, y: 40, w: nw + 12, h: 26 };
  reg.number = [numBox];
  // stub
  o.push(text(STUB + 22, 52, s.def.title, { size: 15, fill: c.head, weight: 700, spacing: 2 }));
  o.push(text(STUB + 22, 92, `${s.date.d} ${MONTHS[s.date.m - 1]!.slice(0, 3).toUpperCase()} ${s.date.y}`, { size: 18, fill: c.val, font: FONT.type }));
  o.push(text(STUB + 22, 128, cls.toUpperCase(), { size: 16, fill: c.val, font: FONT.type }));
  const stubSeat = has('stub') ? s.fx.stubSeat : s.seat;
  o.push(text(STUB + 22, 162, stubSeat, { size: Math.min(16, 200 / (stubSeat.length * 0.6)), fill: c.val, font: FONT.type }));
  reg.stub = [{ x: STUB + 14, y: 144, w: 210, h: 26 }, { x: 464, y: 280, w: 280, h: 52 }];
  const b = barcode(STUB + 22, 200, 200, 110, s.number, has('barcode') ? s.fx.barcodeNo : s.number, c);
  o.push(b.svg);
  reg.barcode = [b.digitsBox, numBox];
  if (uv) {
    o.push(fibres(W, H, rng(s.seed ^ 2), 22));
    o.push(uvSymbol(640, 300, 120, has('uv-mark') ? s.fx.uvSym : s.sym, idp));
  }
  reg['uv-mark'] = [{ x: 570, y: 230, w: 140, h: 140 }];
  return { svg: o.join(''), regions: reg };
}

const UV_TXT = '#7566b0';

export const TICKET_TYPES = DEFS.map((d) =>
  makeType<TicketSpec>({
    kind: d.kind,
    label: d.label,
    category: 'Tickets',
    w: W,
    h: H,
    flaws: flawsFor(d),
    spec: specFor(d),
    build,
    title: (s) => `${d.label}: ${s.what}, ${s.date.d} ${MONTHS[s.date.m - 1]} ${s.date.y}`,
    facts: (s) => [`Operator: ${s.op}`, `Fares: ${d.classes.map(([n, p]) => `${n} ${cr(p)}`).join(' · ')}`, `Calendar: ${monthStart(s.date)}`, `UV security mark: ${s.sym}`],
  }),
);

