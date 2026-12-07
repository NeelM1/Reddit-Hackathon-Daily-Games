/**
 * The daily board. Six tiles are drawn from the classic deck (two of each 1–10, plus the big
 * ones) and the target is chosen so that it is always reachable exactly, with the length of the
 * shortest working following a weekly rhythm:
 *
 *   Mon, Tue  Warm-up    the best working needs 2–3 tiles
 *   Wed, Thu  Midweek    it needs exactly 4
 *   Fri       Stretch    it needs 5
 *   Sat       Odd Bigs   the big tiles are 12, 37, 62, 87 and the working needs 4
 *   Sun       Full House you need all six tiles
 */
import { boardNumber, weekday, type DayKey } from './dates';
import { hashString, mulberry32, pick, shuffle, type Rng } from './rng';
import { minTiles, solve, workingFor, type Reach, type Step } from './solver';

export const BIGS = [25, 50, 75, 100] as const;
export const ODD_BIGS = [12, 37, 62, 87] as const;
export const SMALLS = [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10] as const;

export type Tier = 'warmup' | 'midweek' | 'stretch' | 'oddbigs' | 'fullhouse';

export interface TierInfo {
  name: string;
  blurb: string;
  /** Allowed length (in tiles) of the shortest exact working. */
  min: number;
  max: number;
  bigs: readonly number[];
}

export const TIERS: Record<Tier, TierInfo> = {
  warmup: { name: 'Warm-up', blurb: 'A gentle one to start the week.', min: 2, max: 3, bigs: BIGS },
  midweek: { name: 'Midweek', blurb: 'Takes four tiles to land it.', min: 4, max: 4, bigs: BIGS },
  stretch: { name: 'Stretch', blurb: 'Five tiles, at least.', min: 5, max: 5, bigs: BIGS },
  oddbigs: { name: 'Odd Bigs', blurb: 'The big tiles are 12, 37, 62 and 87 today.', min: 4, max: 4, bigs: ODD_BIGS },
  fullhouse: { name: 'Full House', blurb: 'Every tile has to work for it.', min: 6, max: 6, bigs: BIGS },
};

const TIER_BY_WEEKDAY: Tier[] = ['fullhouse', 'warmup', 'warmup', 'midweek', 'midweek', 'stretch', 'oddbigs'];

export const tierFor = (date: DayKey): Tier => TIER_BY_WEEKDAY[weekday(date)]!;

export interface Puzzle {
  date: DayKey;
  number: number;
  tier: Tier;
  /** Big tiles first, the way the board is dealt. */
  tiles: number[];
  target: number;
  /** One shortest exact working. */
  solution: Step[];
}

const BIG_COUNTS = [0, 1, 1, 2, 2, 2, 3, 4];

const deal = (rng: Rng, bigs: readonly number[]): number[] => {
  // Odd Bigs is only fun with some of the odd ones on the board.
  const nBig = bigs === ODD_BIGS ? pick(rng, [1, 2, 2, 3]) : pick(rng, BIG_COUNTS);
  const big = shuffle(rng, bigs).slice(0, nBig).sort((a, b) => b - a);
  const small = shuffle(rng, SMALLS).slice(0, 6 - nBig);
  return [...big, ...small];
};

const candidates = (reach: Reach, lo: number, hi: number): number[] => {
  const out: number[] = [];
  for (let t = 101; t <= 999; t++) {
    const m = minTiles(reach, t);
    if (m >= lo && m <= hi) out.push(t);
  }
  return out;
};

const cache = new Map<DayKey, Puzzle>();

export const puzzleFor = (date: DayKey): Puzzle => {
  const hit = cache.get(date);
  if (hit) return hit;
  const tier = tierFor(date);
  const info = TIERS[tier];
  const rng = mulberry32(hashString(`tallyboard:${date}`));
  let lo = info.min;
  // Draw hands until one has targets of the right length. After a while, widen by a tile so
  // generation always ends (the verify script reports how often that happens).
  for (let attempt = 0; ; attempt++) {
    if (attempt > 0 && attempt % 40 === 0) lo = Math.max(2, lo - 1);
    const tiles = deal(rng, info.bigs);
    const reach = solve(tiles);
    const pool = candidates(reach, lo, info.max);
    if (!pool.length) continue;
    const target = pick(rng, pool);
    const p: Puzzle = { date, number: boardNumber(date), tier, tiles, target, solution: workingFor(reach, target)! };
    if (cache.size > 64) cache.clear();
    cache.set(date, p);
    return p;
  }
};

/* ───────── checking a player's working ───────── */

/** One move on the board: combine the tiles in slots `a` and `b`. The result takes slot `a`. */
export interface Move {
  a: number;
  op: Step['op'];
  b: number;
}

export type Slots = (number | null)[];

export type MoveResult = { ok: true; slots: Slots; step: Step } | { ok: false; reason: string };

export const applyMove = (slots: Slots, m: Move): MoveResult => {
  const x = slots[m.a];
  const y = slots[m.b];
  if (m.a === m.b || x == null || y == null) return { ok: false, reason: 'Pick two different tiles.' };
  let a = x;
  let b = y;
  // Subtraction and division are written big-first, whichever tile you tapped first.
  if ((m.op === '-' || m.op === '÷') && b > a) [a, b] = [b, a];
  if (m.op === '-' && a === b) return { ok: false, reason: 'That makes zero. Keep it above nothing.' };
  if (m.op === '÷' && a % b !== 0) return { ok: false, reason: `${a} doesn’t divide evenly by ${b}.` };
  const r = m.op === '+' ? a + b : m.op === '×' ? a * b : m.op === '-' ? a - b : a / b;
  const next = [...slots];
  next[m.a] = r;
  next[m.b] = null;
  return { ok: true, slots: next, step: { a, op: m.op, b, r } };
};

export type ReplayResult = { ok: true; slots: Slots; steps: Step[] } | { ok: false; reason: string };

export const replay = (tiles: readonly number[], moves: readonly Move[]): ReplayResult => {
  let slots: Slots = [...tiles];
  const steps: Step[] = [];
  for (const m of moves) {
    const r = applyMove(slots, m);
    if (!r.ok) return r;
    slots = r.slots;
    steps.push(r.step);
  }
  return { ok: true, slots, steps };
};

export const parseMoves = (raw: unknown): Move[] | null => {
  if (!Array.isArray(raw) || raw.length > 5) return null;
  const out: Move[] = [];
  for (const m of raw) {
    if (!m || typeof m !== 'object') return null;
    const { a, b, op } = m as Record<string, unknown>;
    if (!Number.isInteger(a) || !Number.isInteger(b) || (a as number) < 0 || (a as number) > 5 || (b as number) < 0 || (b as number) > 5) return null;
    if (op !== '+' && op !== '-' && op !== '×' && op !== '÷') return null;
    out.push({ a: a as number, b: b as number, op });
  }
  return out;
};

/* ───────── scoring (the studio's rules) ───────── */

export const pointsFor = (distance: number): number => (distance === 0 ? 10 : distance <= 5 ? 7 : distance <= 10 ? 5 : 0);

export const verdictFor = (distance: number): string =>
  distance === 0 ? 'Dead on' : distance <= 5 ? 'Close' : distance <= 10 ? 'Near enough' : 'Not this time';
