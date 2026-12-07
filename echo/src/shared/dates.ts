/** UTC day keys. Day 1 is LAUNCH; the room rotates on days since the Unix epoch, mod 30. */
export type DateKey = string;

export const LAUNCH: DateKey = '2026-10-31';
const DAY_MS = 86_400_000;

const RE = /^\d{4}-\d{2}-\d{2}$/;

export const toKey = (ms: number): DateKey => new Date(ms).toISOString().slice(0, 10);
export const todayKey = (now = Date.now()): DateKey => toKey(now);
export const msOf = (d: DateKey): number => Date.parse(`${d}T00:00:00Z`);
export const addDays = (d: DateKey, n: number): DateKey => toKey(msOf(d) + n * DAY_MS);
export const daysSinceEpoch = (d: DateKey): number => Math.floor(msOf(d) / DAY_MS);

export const dayNumber = (d: DateKey): number => Math.round((msOf(d) - msOf(LAUNCH)) / DAY_MS) + 1;
export const roomIndexFor = (d: DateKey, rooms = 30): number => ((daysSinceEpoch(d) % rooms) + rooms) % rooms;

export const isPlayable = (raw: unknown, now = Date.now()): raw is DateKey =>
  typeof raw === 'string' && RE.test(raw) && !Number.isNaN(msOf(raw)) && toKey(msOf(raw)) === raw && raw >= LAUNCH && raw <= todayKey(now);

/** "NOV 28" */
export const shortDate = (d: DateKey): string => new Date(msOf(d)).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).toUpperCase();

/** Most recent first, at most `n` days, never before launch. */
export const archiveDays = (today: DateKey, n = 30): DateKey[] => {
  const out: DateKey[] = [];
  for (let i = 0; i < n; i++) {
    const d = addDays(today, -i);
    if (d < LAUNCH) break;
    out.push(d);
  }
  return out;
};
