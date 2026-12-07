/** All Downshift days are UTC calendar days in `YYYY-MM-DD` form. */
export type DayKey = string;

/** Downshift #1 — launch day. */
export const EPOCH_DAY: DayKey = '2026-11-18';

const DAY_MS = 86_400_000;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

export const isDayKey = (value: unknown): value is DayKey =>
  typeof value === 'string' && DAY_RE.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));

export const utcDayKey = (date: Date = new Date()): DayKey => date.toISOString().slice(0, 10);

export const dayStartMs = (day: DayKey): number => Date.parse(`${day}T00:00:00Z`);

export const addDays = (day: DayKey, delta: number): DayKey =>
  utcDayKey(new Date(dayStartMs(day) + delta * DAY_MS));

export const dayNumber = (day: DayKey): number =>
  Math.round((dayStartMs(day) - dayStartMs(EPOCH_DAY)) / DAY_MS) + 1;

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

/** `NOV 18 2026` */
export const formatDayShort = (day: DayKey): string => {
  const [y, m, d] = day.split('-');
  return `${MONTHS[Number(m) - 1] ?? ''} ${Number(d)} ${y ?? ''}`;
};

/** Milliseconds until the next UTC midnight. */
export const msUntilRollover = (now: number = Date.now()): number => {
  const next = dayStartMs(utcDayKey(new Date(now))) + DAY_MS;
  return Math.max(0, next - now);
};

/** `0:13.867` */
export const formatTime = (ms: number): string => {
  const safe = Math.max(0, Math.floor(ms));
  const minutes = Math.floor(safe / 60_000);
  const seconds = Math.floor((safe % 60_000) / 1000);
  const millis = safe % 1000;
  return `${minutes}:${String(seconds).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
};

/** `+0.214` / `-0.214` */
export const formatDelta = (ms: number): string => {
  const sign = ms < 0 ? '-' : '+';
  return `${sign}${(Math.abs(ms) / 1000).toFixed(3)}`;
};
