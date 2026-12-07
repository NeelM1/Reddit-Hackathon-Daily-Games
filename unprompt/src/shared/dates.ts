/** One sketch per UTC day, keyed "YYYY-MM-DD". Keys sort chronologically as plain strings. */
export type DayKey = string;

export const DAY_MS = 86_400_000;

/** Sketch #001. */
export const EPOCH: DayKey = '2026-12-06';

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

export const dayKeyAt = (ms: number = Date.now()): DayKey => new Date(ms).toISOString().slice(0, 10);
export const today = (): DayKey => dayKeyAt();
export const dayStart = (k: DayKey): number => (DAY_RE.test(k) ? Date.parse(`${k}T00:00:00Z`) : Number.NaN);

export const isDayKey = (v: unknown): v is DayKey =>
  typeof v === 'string' && !Number.isNaN(dayStart(v)) && dayKeyAt(dayStart(v)) === v;

export const addDays = (k: DayKey, n: number): DayKey => dayKeyAt(dayStart(k) + n * DAY_MS);

/** Puzzle number: 1 on EPOCH. */
export const boardNumber = (k: DayKey): number => Math.round((dayStart(k) - dayStart(EPOCH)) / DAY_MS) + 1;

/** 0 = Sunday … 6 = Saturday. */
export const weekday = (k: DayKey): number => new Date(dayStart(k)).getUTCDay();

export const isPlayableDay = (v: unknown, current: DayKey = today()): v is DayKey =>
  isDayKey(v) && v >= EPOCH && v <= current;

export const msUntilNextDay = (now = Date.now()): number => DAY_MS - (now % DAY_MS);

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;

/** "Sat 28 Nov" */
export const dayLabel = (k: DayKey): string => {
  const [, mo, d] = k.split('-').map(Number);
  return `${DAYS[weekday(k)]!.slice(0, 3)} ${d} ${MONTHS[(mo ?? 1) - 1]}`;
};

export const dayName = (k: DayKey): string => DAYS[weekday(k)]!;

/** Days from `from` up to and including `to`, oldest first. */
export const dayRange = (from: DayKey, to: DayKey): DayKey[] => {
  const out: DayKey[] = [];
  for (let k = from; k <= to; k = addDays(k, 1)) out.push(k);
  return out;
};
