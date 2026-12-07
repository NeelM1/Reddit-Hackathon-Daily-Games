/** Airplane cabin layouts. Nose is up; row 1 is at the front. */

export type Attr =
  | 'window'
  | 'aisle'
  | 'middle'
  | 'exit'
  | 'premium'
  | 'wing'
  | 'front'
  | 'back'
  | 'lav'
  | 'fronthalf'
  | 'backhalf';

export const ATTRS: Record<Attr, { label: string; phrase: string; gripe: string }> = {
  window: { label: 'Window', phrase: 'a window seat', gripe: 'a window' },
  aisle: { label: 'Aisle', phrase: 'an aisle seat', gripe: 'the aisle' },
  middle: { label: 'Middle', phrase: 'a middle seat', gripe: 'the middle' },
  exit: { label: 'Exit row', phrase: 'the exit row', gripe: 'the exit row' },
  premium: { label: 'Premium', phrase: 'a premium seat', gripe: 'premium' },
  wing: { label: 'Wing view', phrase: 'a window over the wing', gripe: 'the wing view' },
  front: { label: 'Row 1', phrase: 'the front row', gripe: 'row 1' },
  back: { label: 'Last row', phrase: 'the last row', gripe: 'the last row' },
  lav: { label: 'Lavatory', phrase: 'a back-row seat on the lavatory side', gripe: 'the lavatory' },
  fronthalf: { label: 'Front half', phrase: 'the front half of the cabin', gripe: 'the front' },
  backhalf: { label: 'Back half', phrase: 'the back half of the cabin', gripe: 'the back' },
};

export type Tier = 'premium' | 'exit' | 'economy';

export interface Seat {
  id: number;
  row: number;
  col: number;
  side: 0 | 1;
  label: string;
  tier: Tier;
  attrs: Attr[];
  /** Cabin units; seat centre. */
  x: number;
  y: number;
}

export interface CabinSpec {
  rows: number;
  left: number;
  right: number;
  premiumRows: number;
  exitRows: number[];
  wingRows: number[];
  /** Seat labels that are out of service, e.g. "4C". */
  inop: string[];
}

export interface Layout {
  spec: CabinSpec;
  seats: Seat[];
  /** Cabin width/height in units (seats are 1x1, aisle AISLE wide). */
  w: number;
  h: number;
  aisleX: number;
  rowY: number[];
  inopSeats: { label: string; x: number; y: number }[];
}

export const AISLE = 0.72;
export const ROW_PITCH = 1.04;
export const COL_PITCH = 1.12;

export const letters = (left: number, right: number) => 'ABCDEFG'.slice(0, left + right).split('');

export const buildCabin = (spec: CabinSpec): Layout => {
  const L = letters(spec.left, spec.right);
  const seats: Seat[] = [];
  const inopSeats: Layout['inopSeats'] = [];
  const width = spec.left + spec.right;
  const rowY: number[] = [];
  const half = spec.rows / 2;
  for (let r = 0; r < spec.rows; r++) {
    const y = r * ROW_PITCH + 0.5;
    rowY.push(y);
    for (let c = 0; c < width; c++) {
      const side: 0 | 1 = c < spec.left ? 0 : 1;
      const x = c * COL_PITCH + 0.56 + (side === 1 ? AISLE : 0);
      const label = `${r + 1}${L[c]}`;
      if (spec.inop.includes(label)) {
        inopSeats.push({ label, x, y });
        continue;
      }
      const attrs: Attr[] = [];
      const sideCount = side === 0 ? spec.left : spec.right;
      const sc = side === 0 ? c : c - spec.left;
      const isWindow = side === 0 ? sc === 0 : sc === sideCount - 1;
      const isAisle = side === 0 ? sc === sideCount - 1 : sc === 0;
      if (isWindow) attrs.push('window');
      if (isAisle) attrs.push('aisle');
      if (!isWindow && !isAisle) attrs.push('middle');
      const premium = r < spec.premiumRows;
      const exit = spec.exitRows.includes(r);
      if (premium) attrs.push('premium');
      if (exit) attrs.push('exit');
      if (isWindow && spec.wingRows.includes(r)) attrs.push('wing');
      if (r === 0) attrs.push('front');
      if (r === spec.rows - 1) attrs.push('back');
      if (r === spec.rows - 1 && side === 0) attrs.push('lav');
      attrs.push(r < half ? 'fronthalf' : 'backhalf');
      if (spec.rows % 2 === 1 && r === Math.floor(half)) attrs.pop();
      seats.push({ id: seats.length, row: r, col: c, side, label, tier: premium ? 'premium' : exit ? 'exit' : 'economy', attrs, x, y });
    }
  }
  return {
    spec,
    seats,
    w: width * COL_PITCH + AISLE,
    h: (spec.rows - 1) * ROW_PITCH + 1,
    aisleX: spec.left * COL_PITCH,
    rowY,
    inopSeats,
  };
};

/** The cabin configurations the generator draws from (10-16 seats each). */
export const CABINS: CabinSpec[] = [
  { rows: 4, left: 2, right: 2, premiumRows: 1, exitRows: [2], wingRows: [1, 2], inop: [] },
  { rows: 4, left: 2, right: 2, premiumRows: 1, exitRows: [2], wingRows: [1, 2], inop: ['4C', '4D'] },
  { rows: 4, left: 2, right: 2, premiumRows: 0, exitRows: [1], wingRows: [1, 2], inop: ['4A'] },
  { rows: 6, left: 1, right: 2, premiumRows: 1, exitRows: [3], wingRows: [2, 3], inop: ['1A', '6B', '6C', '3A'] },
  { rows: 5, left: 1, right: 2, premiumRows: 1, exitRows: [3], wingRows: [2, 3], inop: [] },
  { rows: 4, left: 1, right: 2, premiumRows: 1, exitRows: [2], wingRows: [1, 2], inop: [] },
  { rows: 5, left: 2, right: 2, premiumRows: 1, exitRows: [3], wingRows: [2, 3], inop: ['1A', '1B', '5C', '5D'] },
  { rows: 6, left: 1, right: 1, premiumRows: 1, exitRows: [3], wingRows: [2, 3], inop: [] },
  { rows: 7, left: 1, right: 1, premiumRows: 1, exitRows: [4], wingRows: [3, 4], inop: ['7B'] },
  { rows: 8, left: 1, right: 1, premiumRows: 2, exitRows: [4], wingRows: [3, 4, 5], inop: [] },
  { rows: 5, left: 1, right: 2, premiumRows: 1, exitRows: [2], wingRows: [2, 3], inop: ['5A'] },
  { rows: 5, left: 2, right: 2, premiumRows: 1, exitRows: [2], wingRows: [2, 3], inop: ['5A', '5B', '5C', '5D', '1C'] },
];
