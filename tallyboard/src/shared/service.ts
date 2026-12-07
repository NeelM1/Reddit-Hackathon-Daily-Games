/**
 * Game service over a tiny Store interface. The Devvit server backs it with Redis; the local
 * harness and the logged-out fallback back it with memory / localStorage.
 */
import type { DeclareResponse, InitResponse, PlayRecord, Stats, StreakInfo } from './api';
import { addDays, today as todayKey, type DayKey } from './dates';
import { parseMoves, pointsFor, puzzleFor, replay } from './puzzle';

export interface Store {
  get(key: string): Promise<string | undefined>;
  set(key: string, value: string): Promise<void>;
  hSet(key: string, field: string, value: string): Promise<void>;
  hGetAll(key: string): Promise<Record<string, string>>;
  hIncrBy(key: string, field: string, by: number): Promise<number>;
}

export const keys = {
  play: (date: DayKey, userId: string) => `tally:play:${date}:${userId}`,
  stats: (date: DayKey) => `tally:stats:${date}`,
  streak: (userId: string) => `tally:user:${userId}:streak`,
  history: (userId: string) => `tally:user:${userId}:history`,
  post: (date: DayKey) => `tally:post:${date}`,
};

const parseJSON = <T>(raw: string | undefined): T | null => {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
};

const EMPTY_STREAK: StreakInfo = { current: 0, best: 0, lastDate: null };
const BUCKETS = [10, 7, 5, 0] as const;

/** A streak counts days you turned up and declared. It lapses if the last one was before yesterday. */
export const liveStreak = (s: StreakInfo, now: DayKey = todayKey()): StreakInfo =>
  s.lastDate && s.lastDate >= addDays(now, -1) ? s : { ...s, current: 0 };

export const nextStreak = (prev: StreakInfo, date: DayKey): StreakInfo => {
  if (prev.lastDate && date <= prev.lastDate) return prev;
  const current = prev.lastDate === addDays(date, -1) ? prev.current + 1 : 1;
  return { current, best: Math.max(prev.best, current), lastDate: date };
};

export const readStreak = async (store: Store, userId: string | null): Promise<StreakInfo> =>
  userId ? liveStreak(parseJSON<StreakInfo>(await store.get(keys.streak(userId))) ?? EMPTY_STREAK) : EMPTY_STREAK;

export const readPlay = async (store: Store, date: DayKey, userId: string | null) =>
  userId ? parseJSON<PlayRecord>(await store.get(keys.play(date, userId))) : null;

export const readStats = async (store: Store, date: DayKey): Promise<Stats> => {
  const h = await store.hGetAll(keys.stats(date));
  const n = (f: string) => Number(h[f] ?? 0) || 0;
  return { players: n('players'), dist: [n('p10'), n('p7'), n('p5'), n('p0')] };
};

export const readHistory = async (store: Store, userId: string | null): Promise<Record<DayKey, number>> => {
  if (!userId) return {};
  const h = await store.hGetAll(keys.history(userId));
  return Object.fromEntries(Object.entries(h).map(([d, p]) => [d, Number(p) || 0]));
};

/* ───────── derived numbers for the cards ───────── */

export const finishedCount = (s: Stats) => s.dist.reduce((a, b) => a + b, 0);

/** Whole-percent share of players who hit it exactly, or null if nobody has declared. */
export const exactRate = (s: Stats): number | null => {
  const f = finishedCount(s);
  return f ? Math.round((100 * s.dist[0]) / f) : null;
};

/** Share of other players you scored strictly more than. */
export const percentile = (s: Stats, play: PlayRecord | null): number | null => {
  if (!play) return null;
  const others = finishedCount(s) - 1;
  if (others <= 0) return null;
  const idx = BUCKETS.indexOf(play.points as (typeof BUCKETS)[number]);
  const worse = s.dist.slice(idx + 1).reduce((a, b) => a + b, 0);
  return Math.round((100 * worse) / others);
};

export const seasonPoints = (history: Record<DayKey, number>) => Object.values(history).reduce((a, b) => a + b, 0);

/* ───────── init / declare ───────── */

export const buildInit = async (store: Store, date: DayKey, userId: string | null, username: string | null): Promise<InitResponse> => {
  const [play, stats, streak, history] = await Promise.all([
    readPlay(store, date, userId),
    readStats(store, date),
    readStreak(store, userId),
    readHistory(store, userId),
  ]);
  const p = puzzleFor(date);
  return {
    type: 'init',
    username,
    date,
    today: todayKey(),
    number: p.number,
    tier: p.tier,
    tiles: p.tiles,
    target: p.target,
    play,
    solution: play ? p.solution : null,
    stats,
    streak,
    history,
  };
};

export type DeclareOutcome = { ok: true; res: DeclareResponse } | { ok: false; status: number; message: string };

export const applyDeclare = async (
  store: Store,
  date: DayKey,
  userId: string,
  rawMoves: unknown,
  rawPick: unknown,
  rawMs: unknown,
): Promise<DeclareOutcome> => {
  if (await readPlay(store, date, userId)) return { ok: false, status: 409, message: 'You already declared on this board.' };
  const moves = parseMoves(rawMoves);
  if (!moves) return { ok: false, status: 400, message: 'That working doesn’t read right.' };
  const p = puzzleFor(date);
  const run = replay(p.tiles, moves);
  if (!run.ok) return { ok: false, status: 400, message: run.reason };
  const pick = Number(rawPick);
  const declared = Number.isInteger(pick) ? run.slots[pick] : null;
  if (declared == null) return { ok: false, status: 400, message: 'Pick a tile to declare.' };

  const distance = Math.abs(declared - p.target);
  const points = pointsFor(distance);
  const ms = Math.max(0, Math.min(24 * 3600_000, Math.round(Number(rawMs) || 0)));
  const play: PlayRecord = { date, moves, steps: run.steps, declared, distance, points, ms, finishedAt: Date.now(), shared: false };

  await store.set(keys.play(date, userId), JSON.stringify(play));
  await store.hIncrBy(keys.stats(date), 'players', 1);
  await store.hIncrBy(keys.stats(date), `p${points}`, 1);
  await store.hSet(keys.history(userId), date, String(points));

  // Only today's board (or yesterday's, for anyone playing across midnight UTC) moves the streak.
  const prev = parseJSON<StreakInfo>(await store.get(keys.streak(userId))) ?? EMPTY_STREAK;
  let streak = prev;
  if (date >= addDays(todayKey(), -1)) {
    streak = nextStreak(prev, date);
    await store.set(keys.streak(userId), JSON.stringify(streak));
  }

  return {
    ok: true,
    res: {
      type: 'declare',
      play,
      solution: p.solution,
      stats: await readStats(store, date),
      streak: liveStreak(streak),
      history: await readHistory(store, userId),
      flair: null,
    },
  };
};

export const flairText = (points: number, streak: number): string =>
  points === 10 ? `Dead on | ${streak} day streak` : `On the board | ${streak} day streak`;

/** In-memory Store for the local harness and tests. */
export const memoryStore = (): Store => {
  const kv = new Map<string, string>();
  const h = new Map<string, Map<string, string>>();
  const hash = (k: string) => {
    let m = h.get(k);
    if (!m) h.set(k, (m = new Map()));
    return m;
  };
  return {
    get: async (k) => kv.get(k),
    set: async (k, v) => void kv.set(k, v),
    hSet: async (k, f, v) => void hash(k).set(f, v),
    hGetAll: async (k) => Object.fromEntries(hash(k)),
    hIncrBy: async (k, f, by) => {
      const n = (Number(hash(k).get(f) ?? 0) || 0) + by;
      hash(k).set(f, String(n));
      return n;
    },
  };
};
