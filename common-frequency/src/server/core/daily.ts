import { redis } from '@devvit/web/server';
import {
  advanceStreak,
  DAILY_SIZE,
  dayKey,
  dayStart,
  previousDayKey,
} from '../../shared/daily';
import type { StreakRecord } from '../../shared/daily';
import { keys } from './keys';
import { roundGet } from './rounds';

const CANDIDATE_POOL = 200;

type Candidate = {
  id: string;
  createdAt: number;
  count: number;
};

const byPopularity = (a: Candidate, b: Candidate) =>
  b.count - a.count || b.createdAt - a.createdAt;

const parseIds = (raw: string): string[] => {
  const parsed: unknown = JSON.parse(raw);
  return Array.isArray(parsed)
    ? parsed.filter((item): item is string => typeof item === 'string')
    : [];
};

export const ensureDaily = async (
  now: number
): Promise<{ ids: string[]; created: boolean }> => {
  const key = dayKey(now);
  const existing = await redis.hGet(keys.dailies, key);
  if (existing) return { ids: parseIds(existing), created: false };
  const entries = await redis.zRange(keys.rounds, 0, CANDIDATE_POOL - 1, {
    by: 'rank',
    reverse: true,
  });
  const candidates = await Promise.all(
    entries.map(async (entry) => ({
      id: entry.member,
      createdAt: entry.score,
      count: Number(
        (await redis.hGet(keys.stats(entry.member), 'count')) ?? '0'
      ),
    }))
  );
  const start = dayStart(now);
  const older = candidates
    .filter((c) => c.createdAt < start)
    .sort(byPopularity);
  const fresh = candidates
    .filter((c) => c.createdAt >= start)
    .sort(byPopularity);
  const ids = [...older, ...fresh].slice(0, DAILY_SIZE).map((c) => c.id);
  if (ids.length < DAILY_SIZE) return { ids, created: false };
  const added = await redis.hSetNX(keys.dailies, key, JSON.stringify(ids));
  if (added === 0) {
    const winner = await redis.hGet(keys.dailies, key);
    return { ids: winner ? parseIds(winner) : ids, created: false };
  }
  return { ids, created: true };
};

const parseStreak = (raw: string | undefined): StreakRecord | null => {
  if (!raw) return null;
  const parsed: unknown = JSON.parse(raw);
  if (
    typeof parsed === 'object' &&
    parsed !== null &&
    'last' in parsed &&
    'count' in parsed &&
    'best' in parsed &&
    typeof parsed.last === 'string' &&
    typeof parsed.count === 'number' &&
    typeof parsed.best === 'number'
  ) {
    return { last: parsed.last, count: parsed.count, best: parsed.best };
  }
  return null;
};

export const streakFor = async (
  username: string | undefined,
  now: number
): Promise<{ current: number; best: number }> => {
  if (!username) return { current: 0, best: 0 };
  const record = parseStreak(await redis.hGet(keys.streaks, username));
  if (!record) return { current: 0, best: 0 };
  const today = dayKey(now);
  const alive = record.last === today || record.last === previousDayKey(today);
  return { current: alive ? record.count : 0, best: record.best };
};

export const isDailyComplete = async (
  username: string | undefined,
  ids: string[]
): Promise<boolean> => {
  if (!username || ids.length === 0) return false;
  const states = await Promise.all(
    ids.map(async (id) => {
      const round = await roundGet(id);
      if (!round) return true;
      if (round.author === username) return true;
      const [guess, crowd, call] = await Promise.all([
        redis.hGet(keys.guesses(id), username),
        redis.hGet(keys.crowd(id), username),
        redis.hGet(keys.calls(id), username),
      ]);
      return guess !== undefined && (crowd === undefined || call !== undefined);
    })
  );
  return states.every(Boolean);
};

export const recordDailyProgress = async (
  username: string,
  now: number
): Promise<void> => {
  const key = dayKey(now);
  const stored = await redis.hGet(keys.dailies, key);
  if (!stored) return;
  const ids = parseIds(stored);
  if (!(await isDailyComplete(username, ids))) return;
  const added = await redis.hSetNX(keys.dailyDone(key), username, '1');
  if (added === 0) return;
  const record = parseStreak(await redis.hGet(keys.streaks, username));
  await redis.hSet(keys.streaks, {
    [username]: JSON.stringify(advanceStreak(record, key)),
  });
};

export const dailyPostUrl = async (now: number): Promise<string | null> =>
  (await redis.hGet(keys.dailyPosts, dayKey(now))) ?? null;

export const dailyPostId = async (now: number): Promise<string | null> => {
  const url = await dailyPostUrl(now);
  const match = url?.match(/comments\/([a-z0-9]+)/);
  return match?.[1] ? `t3_${match[1]}` : null;
};

export const linkDailyPost = async (
  now: number,
  postId: string,
  permalink: string,
  number: number
): Promise<void> => {
  await redis.hSet(keys.dailyPosts, {
    [dayKey(now)]: `https://reddit.com${permalink}`,
  });
  await redis.set(keys.postKind(postId), `daily:${number}`);
};
