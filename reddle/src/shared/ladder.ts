import { LADDER_GROUPS, LADDER_STARTS, LADDER_UNREACHABLE } from './words';

export const TARGET = 'REDDIT';
export const MIN_LEN = 3;
export const MAX_LEN = 7;

/* ───────── days (UTC calendar days, YYYY-MM-DD) ───────── */
export type DayKey = string;
export const EPOCH_DAY: DayKey = '2026-11-19'; // Reddle #1
const DAY_MS = 86_400_000;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

export const isDayKey = (v: unknown): v is DayKey =>
  typeof v === 'string' && DAY_RE.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));
export const utcDayKey = (d: Date = new Date()): DayKey => d.toISOString().slice(0, 10);
const dayStartMs = (day: DayKey): number => Date.parse(`${day}T00:00:00Z`);
export const addDays = (day: DayKey, n: number): DayKey => utcDayKey(new Date(dayStartMs(day) + n * DAY_MS));
export const dayNumber = (day: DayKey): number => Math.round((dayStartMs(day) - dayStartMs(EPOCH_DAY)) / DAY_MS) + 1;
export const msUntilRollover = (now = Date.now()): number =>
  Math.max(0, dayStartMs(utcDayKey(new Date(now))) + DAY_MS - now);
/** A day is playable from launch up to today (UTC). */
export const isPlayableDay = (day: unknown): day is DayKey =>
  isDayKey(day) && day >= EPOCH_DAY && day <= utcDayKey();

/* ───────── dictionary ───────── */
const DIST = new Map<string, number>();
LADDER_GROUPS.split('|').forEach((g, d) => {
  if (g) for (const w of g.split(',')) DIST.set(w, d);
});
const UNREACH = new Set(LADDER_UNREACHABLE.split(','));
const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export const isWord = (w: string): boolean => DIST.has(w) || UNREACH.has(w);
export const distance = (w: string): number | undefined => DIST.get(w);

/** True when b is a, with exactly one letter changed, added, or removed. */
export const oneStep = (a: string, b: string): boolean => {
  if (a === b) return false;
  if (a.length === b.length) {
    let n = 0;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i] && ++n > 1) return false;
    return n === 1;
  }
  if (Math.abs(a.length - b.length) !== 1) return false;
  const [s, l] = a.length < b.length ? [a, b] : [b, a];
  for (let i = 0; i < l.length; i++) if (l.slice(0, i) + l.slice(i + 1) === s) return true;
  return false;
};

const neighbors = (w: string): string[] => {
  const r = new Set<string>();
  for (let i = 0; i <= w.length; i++) {
    for (const c of ABC) {
      const ins = w.slice(0, i) + c + w.slice(i);
      if (DIST.has(ins)) r.add(ins);
      if (i < w.length) {
        const sub = w.slice(0, i) + c + w.slice(i + 1);
        if (sub !== w && DIST.has(sub)) r.add(sub);
      }
    }
    if (i < w.length) {
      const del = w.slice(0, i) + w.slice(i + 1);
      if (DIST.has(del)) r.add(del);
    }
  }
  return [...r];
};

/** One shortest ladder from `start` to REDDIT (inclusive of both ends). */
export const bestPath = (start: string): string[] => {
  const path = [start];
  let w = start;
  while (w !== TARGET) {
    const d = DIST.get(w) ?? 0;
    const next = neighbors(w).filter((n) => DIST.get(n) === d - 1).sort()[0];
    if (!next) break;
    path.push(next);
    w = next;
  }
  return path;
};

/* ───────── daily start word ───────── */
const mulberry32 = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const ORDER: string[] = (() => {
  const a = LADDER_STARTS.slice();
  const r = mulberry32(1337);
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
})();
export const startForDay = (day: DayKey): string => {
  const n = dayNumber(day) - 1;
  return ORDER[((n % ORDER.length) + ORDER.length) % ORDER.length]!;
};
export const bestForDay = (day: DayKey): number => distance(startForDay(day)) ?? 0;

/** Why a guess is not allowed, or null when it is. */
export const guessError = (prev: string, word: string): string | null => {
  if (word.length < MIN_LEN) return 'Not enough letters';
  if (word.length > MAX_LEN || !/^[A-Z]+$/.test(word) || !isWord(word)) return 'Not in word list';
  if (!oneStep(prev, word)) return 'Change, add, or remove exactly one letter';
  return null;
};
