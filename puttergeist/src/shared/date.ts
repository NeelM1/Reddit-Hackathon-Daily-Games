/** All Puttergeist days are UTC calendar days in `YYYY-MM-DD` form. */
export type DayKey = string;

/** Puttergeist hole #1. */
export const EPOCH_DAY: DayKey = '2026-11-28';

const DAY_MS = 86_400_000;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

export const isDayKey = (value: unknown): value is DayKey =>
  typeof value === 'string' && DAY_RE.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));

export const utcDayKey = (date: Date = new Date()): DayKey => date.toISOString().slice(0, 10);

export const dayStartMs = (day: DayKey): number => Date.parse(`${day}T00:00:00Z`);

export const addDays = (day: DayKey, delta: number): DayKey => utcDayKey(new Date(dayStartMs(day) + delta * DAY_MS));

export const dayNumber = (day: DayKey): number => Math.round((dayStartMs(day) - dayStartMs(EPOCH_DAY)) / DAY_MS) + 1;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** `Nov 28, 2026` */
export const formatDay = (day: DayKey): string => {
  const [y, m, d] = day.split('-');
  return `${MONTHS[Number(m) - 1] ?? ''} ${Number(d)}, ${y ?? ''}`;
};

export const msUntilRollover = (now: number = Date.now()): number => {
  const next = dayStartMs(utcDayKey(new Date(now))) + DAY_MS;
  return Math.max(0, next - now);
};

/** `0:21.4` (tenths, like the in-game clock) */
export const formatClock = (ms: number): string => {
  const safe = Math.max(0, Math.floor(ms));
  const minutes = Math.floor(safe / 60_000);
  const seconds = Math.floor((safe % 60_000) / 1000);
  const tenths = Math.floor((safe % 1000) / 100);
  return `${minutes}:${String(seconds).padStart(2, '0')}.${tenths}`;
};
