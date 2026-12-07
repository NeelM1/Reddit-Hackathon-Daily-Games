/** Day 1 of Seating Chart. Each UTC day after that is the next day number. */
export const EPOCH = '2026-11-28';
const DAY_MS = 86_400_000;

const utcMidnight = (iso: string) => Date.parse(`${iso}T00:00:00Z`);

export const todayKey = (now = Date.now()): string => new Date(now).toISOString().slice(0, 10);

export const dayNumberOf = (iso: string): number => Math.floor((utcMidnight(iso) - utcMidnight(EPOCH)) / DAY_MS) + 1;

export const currentDay = (now = Date.now()): number => Math.max(1, dayNumberOf(todayKey(now)));

export const dateOfDay = (day: number): string => new Date(utcMidnight(EPOCH) + (day - 1) * DAY_MS).toISOString().slice(0, 10);

/** dayIndex = daysSinceEpoch % 30 */
export const venueIndexForDay = (day: number, count = 30): number => (((day - 1) % count) + count) % count;

export const isPlayableDay = (v: unknown, now = Date.now()): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= currentDay(now);

export const prettyDate = (day: number): string =>
  new Date(utcMidnight(EPOCH) + (day - 1) * DAY_MS).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
