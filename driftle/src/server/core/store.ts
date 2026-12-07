import { context, redis } from '@devvit/web/server';
import { addDays, isDayKey, utcDayKey, type DayKey } from '../../shared/date';
import { baseColor, defaultLivery, parseLivery, type Livery } from '../../shared/livery';
import { decimateGhost, decodeGhost, encodeGhost, type GhostFrames } from '../../shared/ghost';
import { MAX_SWARM } from '../../shared/tuning';
import type {
  DayStats,
  GhostEntry,
  LeaderRow,
  PersonalBest,
  StreakInfo,
  TelemetryDelta,
} from '../../shared/api';
import { DAY_KEY_TTL_SECONDS, K } from './keys';

export type RunRecord = {
  u: string;
  t: number;
  sp: [number, number, number];
  v: number;
  g: [number, number, number, number, number];
  at: number;
};

type StreakRecord = { c: number; b: number; l: DayKey | null };

const toInt = (v: string | undefined): number => {
  const n = v ? Number.parseInt(v, 10) : 0;
  return Number.isFinite(n) ? n : 0;
};

const parseJson = <T>(raw: string | undefined, guard: (v: unknown) => v is T): T | null => {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    return guard(value) ? value : null;
  } catch {
    return null;
  }
};

const isRunRecord = (v: unknown): v is RunRecord =>
  typeof v === 'object' &&
  v !== null &&
  typeof Reflect.get(v, 'u') === 'string' &&
  typeof Reflect.get(v, 't') === 'number' &&
  Array.isArray(Reflect.get(v, 'sp'));

const isStreakRecord = (v: unknown): v is StreakRecord =>
  typeof v === 'object' && v !== null && typeof Reflect.get(v, 'c') === 'number';

/* ───────────────────────────── days & posts ───────────────────────────── */

export const today = (): DayKey => utcDayKey();

/** Which daily track a post shows. Falls back to postData, then to today. */
export const dayForPost = async (postId: string | undefined): Promise<DayKey> => {
  if (postId) {
    const mapped = await redis.hGet(K.postsById, postId);
    if (isDayKey(mapped)) return mapped;
  }
  const fromData: unknown = context.postData ? Reflect.get(context.postData, 'day') : undefined;
  return isDayKey(fromData) ? fromData : today();
};

export const isLocked = async (day: DayKey): Promise<boolean> => {
  if (day < today()) return true;
  return (await redis.get(K.locked(day))) === '1';
};

export type PostId = `t3_${string}`;

export const isPostId = (id: unknown): id is PostId => typeof id === 'string' && id.startsWith('t3_');

export const postIdForDay = async (day: DayKey): Promise<PostId | null> => {
  const id = await redis.hGet(K.postsByDay, day);
  return isPostId(id) ? id : null;
};

export const rememberPost = async (day: DayKey, postId: string): Promise<void> => {
  await redis.hSet(K.postsByDay, { [day]: postId });
  await redis.hSet(K.postsById, { [postId]: day });
};

export const postUrl = (postId: string): string =>
  `https://www.reddit.com/r/${context.subredditName}/comments/${postId.replace(/^t3_/, '')}`;

/* ───────────────────────────── stats ───────────────────────────── */

const touch = async (keys: string[]): Promise<void> => {
  await Promise.all(keys.map((k) => redis.expire(k, DAY_KEY_TTL_SECONDS)));
};

const clampDelta = (delta: TelemetryDelta): TelemetryDelta => ({
  resets: Math.max(0, Math.min(500, Math.floor(delta.resets || 0))),
  wrecks: Math.max(0, Math.min(500, Math.floor(delta.wrecks || 0))),
  driftMeters: Math.max(0, Math.min(25_000, delta.driftMeters || 0)),
});

const applyDelta = async (day: DayKey, raw: TelemetryDelta): Promise<void> => {
  const delta = clampDelta(raw);
  const ops: Promise<number>[] = [];
  if (delta.resets) ops.push(redis.hIncrBy(K.stats(day), 'resets', delta.resets));
  if (delta.wrecks) ops.push(redis.hIncrBy(K.stats(day), 'wrecks', delta.wrecks));
  const dm = Math.round(delta.driftMeters * 10);
  if (dm) ops.push(redis.hIncrBy(K.stats(day), 'driftDm', dm));
  await Promise.all(ops);
};

export const readStats = async (day: DayKey): Promise<DayStats> => {
  const [raw, drifters] = await Promise.all([redis.hGetAll(K.stats(day)), redis.zCard(K.leaderboard(day))]);
  return {
    drives: toInt(raw.drives),
    finishes: toInt(raw.finishes),
    resets: toInt(raw.resets),
    wrecks: toInt(raw.wrecks),
    driftMeters: Math.round(toInt(raw.driftDm) / 10),
    drifters,
  };
};

/** A run began (first throttle). Returns the player's attempts today. */
export const recordStart = async (
  day: DayKey,
  userId: string | undefined,
  username: string | undefined,
  delta: TelemetryDelta
): Promise<number> => {
  const ops: Promise<unknown>[] = [redis.hIncrBy(K.stats(day), 'drives', 1), applyDelta(day, delta)];
  let attempts: Promise<number> = Promise.resolve(0);
  if (userId) {
    attempts = redis.zIncrBy(K.attempts(day), userId, 1);
    if (username) ops.push(redis.hSet(K.names, { [userId]: username }));
  }
  const [count] = await Promise.all([attempts, ...ops]);
  await touch([K.stats(day), K.attempts(day)]);
  return count;
};

export const attemptsFor = async (day: DayKey, userId: string): Promise<number> =>
  (await redis.zScore(K.attempts(day), userId)) ?? 0;

/* ───────────────────────────── liveries ───────────────────────────── */

export const getLivery = async (userId: string | undefined, fallbackSeed: string): Promise<Livery> => {
  if (userId) {
    const stored = parseLivery(await redis.hGet(K.liveries, userId));
    if (stored) return stored;
  }
  return defaultLivery(userId ?? fallbackSeed);
};

export const saveLivery = async (userId: string, livery: Livery): Promise<void> => {
  await redis.hSet(K.liveries, { [userId]: JSON.stringify(livery) });
};

/* ───────────────────────────── streaks ───────────────────────────── */

const toStreakInfo = (r: StreakRecord | null, now: DayKey): StreakInfo => {
  if (!r) return { count: 0, best: 0, lastDay: null };
  // a streak survives until the end of the day after the last finish
  const alive = r.l === now || r.l === addDays(now, -1);
  return { count: alive ? r.c : 0, best: r.b, lastDay: r.l };
};

export const getStreak = async (userId: string | undefined): Promise<StreakInfo> => {
  if (!userId) return { count: 0, best: 0, lastDay: null };
  return toStreakInfo(parseJson(await redis.hGet(K.streaks, userId), isStreakRecord), today());
};

/** Counts a finished run toward the daily streak. Only today's track extends a streak. */
export const bumpStreak = async (
  userId: string,
  day: DayKey
): Promise<{ streak: StreakInfo; incremented: boolean }> => {
  const now = today();
  const prev = parseJson(await redis.hGet(K.streaks, userId), isStreakRecord);
  if (day !== now || prev?.l === now) return { streak: toStreakInfo(prev, now), incremented: false };
  const count = prev && prev.l === addDays(now, -1) ? prev.c + 1 : 1;
  const next: StreakRecord = { c: count, b: Math.max(count, prev?.b ?? 0), l: now };
  await redis.hSet(K.streaks, { [userId]: JSON.stringify(next) });
  return { streak: toStreakInfo(next, now), incremented: true };
};

/* ───────────────────────────── leaderboard ───────────────────────────── */

export const getRun = async (day: DayKey, userId: string): Promise<RunRecord | null> =>
  parseJson(await redis.hGet(K.runs(day), userId), isRunRecord);

export const rankOf = async (day: DayKey, userId: string): Promise<number | null> => {
  const r = await redis.zRank(K.leaderboard(day), userId);
  return r === undefined ? null : r + 1;
};

export const totalDrifters = async (day: DayKey): Promise<number> => redis.zCard(K.leaderboard(day));

export const personalBest = async (day: DayKey, userId: string | undefined): Promise<PersonalBest | null> => {
  if (!userId) return null;
  const [run, rank] = await Promise.all([getRun(day, userId), rankOf(day, userId)]);
  if (!run || rank === null) return null;
  return { timeMs: run.t, splitsMs: run.sp, rank };
};

/** Leaderboard rows for 0-based ranks [start, stop]. */
export const rowsForRanks = async (day: DayKey, start: number, stop: number): Promise<LeaderRow[]> => {
  if (stop < start || stop < 0) return [];
  const members = await redis.zRange(K.leaderboard(day), Math.max(0, start), stop, { by: 'rank' });
  const runs = await Promise.all(members.map((m) => getRun(day, m.member)));
  return members.map((m, i) => ({
    rank: Math.max(0, start) + i + 1,
    userId: m.member,
    username: runs[i]?.u ?? 'driver',
    timeMs: m.score,
    topSpeedMph: runs[i]?.v ?? 0,
  }));
};

export const topRows = (day: DayKey, n = 10): Promise<LeaderRow[]> => rowsForRanks(day, 0, n - 1);

export const leaderSplits = async (day: DayKey): Promise<[number, number, number] | null> => {
  const first = await redis.zRange(K.leaderboard(day), 0, 0, { by: 'rank' });
  const id = first[0]?.member;
  if (!id) return null;
  return (await getRun(day, id))?.sp ?? null;
};

/** The rival directly ahead, you, and the rival directly behind. */
export const rivalRows = async (day: DayKey, userId: string | undefined): Promise<LeaderRow[]> => {
  if (!userId) return [];
  const rank = await rankOf(day, userId);
  if (rank === null) return [];
  return rowsForRanks(day, rank - 2, rank);
};

export type SubmitResult = {
  isPB: boolean;
  previous: RunRecord | null;
  best: RunRecord;
};

export const submitRun = async (
  day: DayKey,
  userId: string,
  record: RunRecord,
  ghost: string,
  delta: TelemetryDelta,
  ranked: boolean
): Promise<SubmitResult> => {
  const previous = await getRun(day, userId);
  const ops: Promise<unknown>[] = [applyDelta(day, delta)];
  if (ranked) ops.push(redis.hIncrBy(K.stats(day), 'finishes', 1));
  const isPB = ranked && (!previous || record.t < previous.t);
  if (isPB) {
    ops.push(
      redis.zAdd(K.leaderboard(day), { member: userId, score: record.t }),
      redis.hSet(K.runs(day), { [userId]: JSON.stringify(record) }),
      redis.hSet(K.ghosts(day), { [userId]: ghost })
    );
  }
  await Promise.all(ops);
  if (isPB) await touch([K.leaderboard(day), K.runs(day), K.ghosts(day), K.stats(day)]);
  return { isPB, previous, best: isPB || !previous ? record : previous };
};

/* ───────────────────────────── ghost swarm ───────────────────────────── */

/**
 * Up to MAX_SWARM ghosts: the top 5, your nearest rivals (±3 ranks), then a random sample
 * of everyone else — plus your own PB ghost so you can always race yourself.
 */
export const ghostSwarm = async (day: DayKey, userId: string | undefined): Promise<GhostEntry[]> => {
  const total = await totalDrifters(day);
  if (total === 0) return [];
  const myRank = userId ? await rankOf(day, userId) : null;

  const picked = new Set<number>();
  for (let r = 0; r < Math.min(5, total); r++) picked.add(r);
  if (myRank !== null) {
    for (let r = myRank - 4; r <= myRank + 2; r++) if (r >= 0 && r < total) picked.add(r);
  }
  let guard = 0;
  while (picked.size < Math.min(MAX_SWARM + (myRank !== null ? 1 : 0), total) && guard++ < 400) {
    picked.add(Math.floor(Math.random() * total));
  }

  // fetch contiguous rank runs with as few range calls as possible
  const ranks = [...picked].sort((a, b) => a - b);
  const groups: Array<[number, number]> = [];
  for (const r of ranks) {
    const g = groups[groups.length - 1];
    if (g && r === g[1] + 1) g[1] = r;
    else groups.push([r, r]);
  }
  const rangeResults = await Promise.all(
    groups.map(([a, b]) => redis.zRange(K.leaderboard(day), a, b, { by: 'rank' }))
  );
  const members: Array<{ userId: string; rank: number; timeMs: number }> = [];
  groups.forEach(([a], gi) => {
    rangeResults[gi]?.forEach((m, i) => members.push({ userId: m.member, rank: a + i + 1, timeMs: m.score }));
  });

  const entries = await Promise.all(
    members.map(async (m): Promise<GhostEntry | null> => {
      const [ghost, run, livery] = await Promise.all([
        redis.hGet(K.ghosts(day), m.userId),
        getRun(day, m.userId),
        getLivery(m.userId, m.userId),
      ]);
      if (!ghost) return null;
      return {
        userId: m.userId,
        username: run?.u ?? 'driver',
        rank: m.rank,
        timeMs: m.timeMs,
        livery,
        ghost,
        self: m.userId === userId,
      };
    })
  );
  return entries.filter((e): e is GhostEntry => e !== null);
};

/* ───────────────────────────── recap helpers ───────────────────────────── */

export const grinderOf = async (day: DayKey): Promise<{ username: string; attempts: number } | null> => {
  const top = await redis.zRange(K.attempts(day), 0, 0, { by: 'rank', reverse: true });
  const first = top[0];
  if (!first) return null;
  const username = (await redis.hGet(K.names, first.member)) ?? 'driver';
  return { username, attempts: first.score };
};

export const fastestTrapOf = async (day: DayKey): Promise<{ username: string; mph: number } | null> => {
  // scan the finishers' run records for the highest trap speed (bounded: hScan pages of 200)
  let cursor = 0;
  let best: { username: string; mph: number } | null = null;
  let pages = 0;
  do {
    const page = await redis.hScan(K.runs(day), cursor, undefined, 200);
    for (const { value } of page.fieldValues) {
      const run = parseJson(value, isRunRecord);
      if (run && (!best || run.v > best.mph)) best = { username: run.u, mph: run.v };
    }
    cursor = page.cursor;
  } while (cursor !== 0 && ++pages < 50);
  return best;
};

/* ───────────────────────────── recap archive ───────────────────────────── */

/** Archive caps keep a viral day inside Redis limits (≈0.5 KB per archived attempt). */
const MAX_REPLAYS_PER_DAY = 40_000;
const MAX_REPLAYS_PER_DRIVER = 2_000;

export type ReplayRecord = { g: string; c: string; f: 0 | 1 };

const isReplayRecord = (v: unknown): v is ReplayRecord =>
  typeof v === 'object' && v !== null && typeof Reflect.get(v, 'g') === 'string' && typeof Reflect.get(v, 'c') === 'string';

/** Stores one attempt (finished or abandoned) at 5 Hz for the day's recap swarm. */
export const archiveAttempt = async (day: DayKey, driverKey: string, frames: GhostFrames, finished: boolean): Promise<void> => {
  const n = await redis.hIncrBy(K.replaySeq(day), driverKey, 1);
  if (n > MAX_REPLAYS_PER_DRIVER) return;
  if ((await redis.hLen(K.replays(day))) >= MAX_REPLAYS_PER_DAY) return;
  const livery = await getLivery(driverKey.startsWith('t2_') ? driverKey : undefined, driverKey);
  const record: ReplayRecord = { g: encodeGhost(decimateGhost(frames, 3)), c: baseColor(livery), f: finished ? 1 : 0 };
  await redis.hSet(K.replays(day), { [`${driverKey}:${n}`]: JSON.stringify(record) });
  await touch([K.replays(day), K.replaySeq(day)]);
};

export const archivedAttemptCount = async (day: DayKey): Promise<number> => redis.hLen(K.replays(day));

/** One page of archived attempts (hScan cursor; 0 = finished). */
export const archivedAttempts = async (
  day: DayKey,
  cursor: number,
  pageSize = 350
): Promise<{ runs: Array<{ ghost: string; color: string; finished: boolean }>; cursor: number }> => {
  const page = await redis.hScan(K.replays(day), cursor, undefined, pageSize);
  const runs: Array<{ ghost: string; color: string; finished: boolean }> = [];
  for (const { value } of page.fieldValues) {
    const r = parseJson(value, isReplayRecord);
    if (r) runs.push({ ghost: r.g, color: r.c, finished: r.f === 1 });
  }
  return { runs, cursor: page.cursor };
};

/** The day's top `n` personal-best ghosts with their liveries (the tagged cars in the recap). */
export const topGhosts = async (day: DayKey, n = 5): Promise<GhostEntry[]> => {
  const rows = await topRows(day, n);
  const entries = await Promise.all(
    rows.map(async (row): Promise<GhostEntry | null> => {
      const [ghost, livery] = await Promise.all([redis.hGet(K.ghosts(day), row.userId), getLivery(row.userId, row.userId)]);
      return ghost ? { userId: row.userId, username: row.username, rank: row.rank, timeMs: row.timeMs, livery, ghost, self: false } : null;
    })
  );
  return entries.filter((e): e is GhostEntry => e !== null);
};

/** Fallback for days that ended before the archive existed: every driver's best-run ghost. */
export const bestRunsAsAttempts = async (day: DayKey): Promise<Array<{ ghost: string; color: string; finished: boolean }>> => {
  const out: Array<{ ghost: string; color: string; finished: boolean }> = [];
  let cursor = 0;
  let pages = 0;
  do {
    const page = await redis.hScan(K.ghosts(day), cursor, undefined, 300);
    for (const { field, value } of page.fieldValues) {
      const frames = decodeGhost(value);
      if (!frames) continue;
      out.push({ ghost: encodeGhost(decimateGhost(frames, 3)), color: baseColor(await getLivery(field, field)), finished: true });
    }
    cursor = page.cursor;
  } while (cursor !== 0 && ++pages < 20);
  return out;
};
