import { pointsEmoji } from './scoring';

export const DAILY_SIZE = 5;

const DAY_MS = 86_400_000;

const EPOCH = Date.UTC(2026, 6, 15);

export const dayKey = (now: number): string =>
  new Date(now).toISOString().slice(0, 10);

export const dayStart = (now: number): number =>
  Math.floor(now / DAY_MS) * DAY_MS;

export const previousDayKey = (key: string): string =>
  dayKey(Date.parse(`${key}T00:00:00Z`) - DAY_MS);

export const dailyNumber = (now: number): number =>
  Math.floor((dayStart(now) - EPOCH) / DAY_MS) + 1;

export type StreakRecord = {
  last: string;
  count: number;
  best: number;
};

export const advanceStreak = (
  record: StreakRecord | null,
  today: string
): StreakRecord => {
  if (!record) return { last: today, count: 1, best: 1 };
  if (record.last === today) return record;
  const count = record.last === previousDayKey(today) ? record.count + 1 : 1;
  return { last: today, count, best: Math.max(record.best, count) };
};

export const shareText = (
  number: number,
  points: (number | null)[],
  streak: number
): string => {
  const scored = points.filter((value): value is number => value !== null);
  const total = scored.reduce((sum, value) => sum + value, 0);
  const max = scored.length * 4;
  const grid = points.map(pointsEmoji).join('');
  const streakLine = streak > 1 ? `\n🔥 ${streak}-day streak` : '';
  return `📻 Common Frequency Daily #${number}\n${grid} ${total}/${max}${streakLine}`;
};
