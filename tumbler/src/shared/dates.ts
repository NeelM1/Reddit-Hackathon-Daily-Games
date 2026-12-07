/** One vault per UTC day, keyed "YYYY-MM-DD". Keys sort chronologically as plain strings. */
export type DayKey = string;

export const DAY_MS = 86_400_000;

/** Vault #1. */
export const EPOCH: DayKey = '2026-11-15';

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

export const dayKeyAt = (ms: number = Date.now()): DayKey => new Date(ms).toISOString().slice(0, 10);
export const today = (): DayKey => dayKeyAt();
export const dayStart = (k: DayKey): number => (DAY_RE.test(k) ? Date.parse(`${k}T00:00:00Z`) : Number.NaN);

export const isDayKey = (v: unknown): v is DayKey =>
  typeof v === 'string' && !Number.isNaN(dayStart(v)) && dayKeyAt(dayStart(v)) === v;

export const addDays = (k: DayKey, n: number): DayKey => dayKeyAt(dayStart(k) + n * DAY_MS);

/** Vault number: 1 on EPOCH. */
export const vaultNumber = (k: DayKey): number => Math.round((dayStart(k) - dayStart(EPOCH)) / DAY_MS) + 1;

export const isPlayableDay = (v: unknown, current: DayKey = today()): v is DayKey =>
  isDayKey(v) && v >= EPOCH && v <= current;

export const msUntilNextDay = (now = Date.now()): number => DAY_MS - (now % DAY_MS);

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'] as const;

/** "NOV 28" */
export const dayLabel = (k: DayKey): string => {
  const [, mo, d] = k.split('-').map(Number);
  return `${MONTHS[(mo ?? 1) - 1]} ${String(d).padStart(2, '0')}`;
};

/** Days from `from` up to and including `to`, oldest first. */
export const dayRange = (from: DayKey, to: DayKey): DayKey[] => {
  const out: DayKey[] = [];
  for (let k = from; k <= to; k = addDays(k, 1)) out.push(k);
  return out;
};
