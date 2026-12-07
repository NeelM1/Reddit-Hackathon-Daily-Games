/** UTC day keys ('YYYY-MM-DD'). Day 1 of Cantilever is EPOCH; blueprints cycle every 30 days. */
export type DayKey = string;

export const EPOCH: DayKey = '2026-10-30';
export const BLUEPRINT_COUNT = 30;
/** How far back the archive reaches. */
export const ARCHIVE_DAYS = 30;

const MS_DAY = 86_400_000;
const RE = /^\d{4}-\d{2}-\d{2}$/;

export const toKey = (d: Date): DayKey => d.toISOString().slice(0, 10);
export const todayKey = (now: number = Date.now()): DayKey => toKey(new Date(now));
const ms = (k: DayKey): number => Date.parse(`${k}T00:00:00Z`);
export const addDays = (k: DayKey, n: number): DayKey => toKey(new Date(ms(k) + n * MS_DAY));
export const dayNumber = (k: DayKey): number => Math.round((ms(k) - ms(EPOCH)) / MS_DAY) + 1;
export const blueprintIndex = (k: DayKey): number => (((dayNumber(k) - 1) % BLUEPRINT_COUNT) + BLUEPRINT_COUNT) % BLUEPRINT_COUNT;

export const isDayKey = (v: unknown): v is DayKey => typeof v === 'string' && RE.test(v) && !Number.isNaN(ms(v));

/** A day that can be played right now: launched, not in the future, inside the archive window. */
export const isPlayable = (v: unknown, today: DayKey = todayKey()): v is DayKey =>
  isDayKey(v) && v >= EPOCH && v <= today && v >= addDays(today, -(ARCHIVE_DAYS - 1));

export const archiveDays = (today: DayKey = todayKey()): DayKey[] => {
  const out: DayKey[] = [];
  for (let i = 0; i < ARCHIVE_DAYS; i++) {
    const d = addDays(today, -i);
    if (d < EPOCH) break;
    out.push(d);
  }
  return out;
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const shortDate = (k: DayKey): string => {
  const d = new Date(ms(k));
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
};
