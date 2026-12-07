import { context, redis } from '@devvit/web/server';
import { addDays, isDayKey, utcDayKey, type DayKey } from '../../shared/date';
import type { DayStats, GhostEntry, LeaderRow, PersonalBest, StreakInfo } from '../../shared/api';
import { validateSpec, type HoleSpec } from '../../shared/course';

/**
 * Redis schema (per subreddit installation).
 *
 * A "board" is one post's leaderboard: a day (YYYY-MM-DD) for daily holes, h-<id> for player holes.
 *
 * Per-board keys (daily boards expire 45 days after last write, player-hole boards after 400):
 *   d:{day}:lb        ZSET  userId → score (strokes·10⁷ + ms). Ascending = rank.
 *   d:{day}:runs      HASH  userId → RunRecord JSON (username, strokes, ms, shots)
 *   d:{day}:attempts  ZSET  userId → rounds started
 *   d:{day}:stats     HASH  rounds | finishes | aces | splashes | strokeSum
 *   d:{day}:shared    HASH  userId → commentId
 *
 * Global keys:
 *   streaks           HASH  userId → StreakRecord JSON
 *   posts:byDay       HASH  day → postId
 *   posts:byId        HASH  postId → board
 *   hole:{id}         STRING HoleRecord JSON (spec, author, post)
 *   builds:{day}      ZSET  userId → player holes posted that day
 */
const K = {
  lb: (d: string) => `d:${d}:lb`,
  runs: (d: string) => `d:${d}:runs`,
  attempts: (d: string) => `d:${d}:attempts`,
  stats: (d: string) => `d:${d}:stats`,
  shared: (d: string) => `d:${d}:shared`,
  streaks: 'streaks',
  postsByDay: 'posts:byDay',
  postsById: 'posts:byId',
  hole: (id: string) => `hole:${id}`,
  builds: (d: DayKey) => `builds:${d}`,
} as const;

const TTL = 60 * 60 * 24 * 45;
const HOLE_TTL = 60 * 60 * 24 * 400;
const MAX_SWARM = 24;

export type RunRecord = { u: string; s: number; t: number; shots: string; at: number };
type StreakRecord = { c: number; b: number; l: DayKey | null };

const toInt = (v: string | undefined): number => {
  const n = v ? Number.parseInt(v, 10) : 0;
  return Number.isFinite(n) ? n : 0;
};

const parse = <T>(raw: string | undefined, guard: (v: unknown) => v is T): T | null => {
  if (!raw) return null;
  try {
    const v: unknown = JSON.parse(raw);
    return guard(v) ? v : null;
  } catch {
    return null;
  }
};

const isRun = (v: unknown): v is RunRecord =>
  typeof v === 'object' && v !== null && typeof Reflect.get(v, 'u') === 'string' && typeof Reflect.get(v, 's') === 'number' && typeof Reflect.get(v, 'shots') === 'string';

const isStreak = (v: unknown): v is StreakRecord => typeof v === 'object' && v !== null && typeof Reflect.get(v, 'c') === 'number';

const touch = (keys: string[]) => Promise.all(keys.map((k) => redis.expire(k, k.startsWith('d:h-') ? HOLE_TTL : TTL)));

/* ───────────── days & posts ───────────── */

export const today = (): DayKey => utcDayKey();

export const dayForPost = async (postId: string | undefined): Promise<DayKey> => {
  if (postId) {
    const mapped = await redis.hGet(K.postsById, postId);
    if (isDayKey(mapped)) return mapped;
  }
  const fromData: unknown = context.postData ? Reflect.get(context.postData, 'day') : undefined;
  return isDayKey(fromData) ? fromData : today();
};

/** A day's board freezes when the next day starts; older holes stay playable for fun. Player holes never close. */
export const isLocked = (board: string): boolean => isDayKey(board) && board < today();

export const isHoleBoard = (board: string): boolean => board.startsWith('h-');

/** The board a post belongs to: its mapped key, else its postData, else today. */
export const boardForPost = async (postId: string | undefined): Promise<string> => {
  if (postId) {
    const mapped = await redis.hGet(K.postsById, postId);
    if (mapped && (isDayKey(mapped) || isHoleBoard(mapped))) return mapped;
  }
  const hole: unknown = context.postData ? Reflect.get(context.postData, 'hole') : undefined;
  if (typeof hole === 'string' && /^[a-z0-9]{4,16}$/.test(hole)) return `h-${hole}`;
  return dayForPost(undefined);
};

export type PostId = `t3_${string}`;
const isPostId = (id: unknown): id is PostId => typeof id === 'string' && id.startsWith('t3_');

export const postIdForDay = async (day: string): Promise<PostId | null> => {
  const id = await redis.hGet(K.postsByDay, day);
  return isPostId(id) ? id : null;
};

export const rememberPost = async (day: DayKey, postId: string): Promise<void> => {
  await redis.hSet(K.postsByDay, { [day]: postId });
  await redis.hSet(K.postsById, { [postId]: day });
};

/* ───────────── player holes ───────────── */

export type HoleRecord = { id: string; spec: HoleSpec; u: string; uid: string; at: number; postId: string | null };

export const newHoleId = (): string => (Date.now().toString(36).slice(-5) + Math.random().toString(36).slice(2, 7)).toLowerCase();

export const getHole = async (id: string): Promise<HoleRecord | null> => {
  const raw = await redis.get(K.hole(id));
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<HoleRecord>;
    const checked = validateSpec(v.spec);
    if (!checked.ok || typeof v.u !== 'string' || typeof v.uid !== 'string') return null;
    return { id, spec: checked.spec, u: v.u, uid: v.uid, at: typeof v.at === 'number' ? v.at : 0, postId: typeof v.postId === 'string' ? v.postId : null };
  } catch {
    return null;
  }
};

export const saveHole = async (rec: HoleRecord): Promise<void> => {
  await redis.set(K.hole(rec.id), JSON.stringify(rec));
  await redis.expire(K.hole(rec.id), HOLE_TTL);
  if (rec.postId) await redis.hSet(K.postsById, { [rec.postId]: `h-${rec.id}` });
};

export const buildsUsed = async (userId: string): Promise<number> => (await redis.zScore(K.builds(today()), userId)) ?? 0;

export const noteBuild = async (userId: string): Promise<number> => {
  const n = await redis.zIncrBy(K.builds(today()), userId, 1);
  await redis.expire(K.builds(today()), 60 * 60 * 48);
  return n;
};

export const postUrl = (postId: string): string => `https://www.reddit.com/r/${context.subredditName}/comments/${postId.replace(/^t3_/, '')}`;

/* ───────────── stats ───────────── */

export const readStats = async (day: string): Promise<DayStats> => {
  const [raw, golfers] = await Promise.all([redis.hGetAll(K.stats(day)), redis.zCard(K.lb(day))]);
  const finishes = toInt(raw.finishes);
  const bestSum = toInt(raw.bestSum);
  return {
    rounds: toInt(raw.rounds),
    finishes,
    golfers,
    aces: toInt(raw.aces),
    splashes: toInt(raw.splashes),
    average: golfers > 0 ? Math.round((bestSum / golfers) * 10) / 10 : 0,
  };
};

export const recordStart = async (day: string, userId: string | undefined): Promise<number> => {
  const ops: Promise<unknown>[] = [redis.hIncrBy(K.stats(day), 'rounds', 1)];
  let attempts: Promise<number> = Promise.resolve(0);
  if (userId) attempts = redis.zIncrBy(K.attempts(day), userId, 1);
  const [n] = await Promise.all([attempts, ...ops]);
  await touch([K.stats(day), K.attempts(day)]);
  return n;
};

export const attemptsFor = async (day: string, userId: string): Promise<number> => (await redis.zScore(K.attempts(day), userId)) ?? 0;

/* ───────────── streaks ───────────── */

const toStreakInfo = (r: StreakRecord | null, now: DayKey): StreakInfo => {
  if (!r) return { count: 0, best: 0, lastDay: null };
  const alive = r.l === now || r.l === addDays(now, -1);
  return { count: alive ? r.c : 0, best: r.b, lastDay: r.l };
};

export const getStreak = async (userId: string | undefined): Promise<StreakInfo> => {
  if (!userId) return { count: 0, best: 0, lastDay: null };
  return toStreakInfo(parse(await redis.hGet(K.streaks, userId), isStreak), today());
};

/** Holing out on today's hole extends the streak (once per day). */
export const bumpStreak = async (userId: string, day: string): Promise<{ streak: StreakInfo; incremented: boolean }> => {
  const now = today();
  const prev = parse(await redis.hGet(K.streaks, userId), isStreak);
  if (day !== now || prev?.l === now) return { streak: toStreakInfo(prev, now), incremented: false };
  const count = prev && prev.l === addDays(now, -1) ? prev.c + 1 : 1;
  const next: StreakRecord = { c: count, b: Math.max(count, prev?.b ?? 0), l: now };
  await redis.hSet(K.streaks, { [userId]: JSON.stringify(next) });
  return { streak: toStreakInfo(next, now), incremented: true };
};

/* ───────────── leaderboard ───────────── */

export const getRun = async (day: string, userId: string): Promise<RunRecord | null> => parse(await redis.hGet(K.runs(day), userId), isRun);

export const rankOf = async (day: string, userId: string): Promise<number | null> => {
  const r = await redis.zRank(K.lb(day), userId);
  return r === undefined ? null : r + 1;
};

export const totalGolfers = (day: string): Promise<number> => redis.zCard(K.lb(day));

export const personalBest = async (day: string, userId: string | undefined): Promise<PersonalBest | null> => {
  if (!userId) return null;
  const [run, rank] = await Promise.all([getRun(day, userId), rankOf(day, userId)]);
  if (!run || rank === null) return null;
  return { strokes: run.s, timeMs: run.t, rank };
};

export const rowsForRanks = async (day: string, start: number, stop: number): Promise<LeaderRow[]> => {
  if (stop < start || stop < 0) return [];
  const members = await redis.zRange(K.lb(day), Math.max(0, start), stop, { by: 'rank' });
  const runs = await Promise.all(members.map((m) => getRun(day, m.member)));
  return members.map((m, i) => ({
    rank: Math.max(0, start) + i + 1,
    userId: m.member,
    username: runs[i]?.u ?? 'golfer',
    strokes: runs[i]?.s ?? Math.floor(m.score / 10_000_000),
    timeMs: runs[i]?.t ?? m.score % 10_000_000,
  }));
};

export const topRows = (day: string, n = 10) => rowsForRanks(day, 0, n - 1);

export const rivalRows = async (day: string, userId: string | undefined): Promise<LeaderRow[]> => {
  if (!userId) return [];
  const rank = await rankOf(day, userId);
  if (rank === null) return [];
  return rowsForRanks(day, rank - 2, rank);
};

export const isShared = async (day: string, userId: string | undefined): Promise<boolean> =>
  userId ? Boolean(await redis.hGet(K.shared(day), userId)) : false;

export const markShared = (day: string, userId: string, commentId: string) => redis.hSet(K.shared(day), { [userId]: commentId });

export type SubmitResult = { isPB: boolean; previous: RunRecord | null };

export const submitRun = async (
  day: string,
  userId: string,
  record: RunRecord,
  score: number,
  meta: { sunk: boolean; splashes: number; ace: boolean },
  ranked: boolean
): Promise<SubmitResult> => {
  const previous = await getRun(day, userId);
  const ops: Promise<unknown>[] = [];
  if (meta.splashes) ops.push(redis.hIncrBy(K.stats(day), 'splashes', meta.splashes));
  if (ranked && meta.sunk) ops.push(redis.hIncrBy(K.stats(day), 'finishes', 1));
  if (ranked && meta.ace) ops.push(redis.hIncrBy(K.stats(day), 'aces', 1));
  const prevScore = previous ? previous.s * 10_000_000 + Math.min(9_999_999, previous.t) : Infinity;
  const isPB = ranked && meta.sunk && score < prevScore;
  if (isPB) {
    ops.push(
      redis.zAdd(K.lb(day), { member: userId, score }),
      redis.hSet(K.runs(day), { [userId]: JSON.stringify(record) }),
      // running total of everyone's best strokes, for the day's average
      redis.hIncrBy(K.stats(day), 'bestSum', record.s - (previous?.s ?? 0))
    );
  }
  await Promise.all(ops);
  await touch([K.lb(day), K.runs(day), K.stats(day)]);
  return { isPB, previous };
};

/* ───────────── ghost swarm ───────────── */

/** The top 5, your neighbours on the board, a random sample of the rest, and your own best. */
export const ghostSwarm = async (day: string, userId: string | undefined): Promise<GhostEntry[]> => {
  const total = await totalGolfers(day);
  if (total === 0) return [];
  const myRank = userId ? await rankOf(day, userId) : null;
  const picked = new Set<number>();
  for (let r = 0; r < Math.min(5, total); r++) picked.add(r);
  if (myRank !== null) for (let r = myRank - 4; r <= myRank + 2; r++) if (r >= 0 && r < total) picked.add(r);
  let guard = 0;
  while (picked.size < Math.min(MAX_SWARM, total) && guard++ < 400) picked.add(Math.floor(Math.random() * total));

  const ranks = [...picked].sort((a, b) => a - b);
  const groups: Array<[number, number]> = [];
  for (const r of ranks) {
    const g = groups[groups.length - 1];
    if (g && r === g[1] + 1) g[1] = r;
    else groups.push([r, r]);
  }
  const results = await Promise.all(groups.map(([a, b]) => redis.zRange(K.lb(day), a, b, { by: 'rank' })));
  const members: Array<{ userId: string; rank: number }> = [];
  groups.forEach(([a], gi) => results[gi]?.forEach((m, i) => members.push({ userId: m.member, rank: a + i + 1 })));
  const runs = await Promise.all(members.map((m) => getRun(day, m.userId)));
  const out: GhostEntry[] = [];
  members.forEach((m, i) => {
    const run = runs[i];
    if (run) out.push({ userId: m.userId, username: run.u, rank: m.rank, strokes: run.s, timeMs: run.t, shots: run.shots, self: m.userId === userId });
  });
  return out;
};
