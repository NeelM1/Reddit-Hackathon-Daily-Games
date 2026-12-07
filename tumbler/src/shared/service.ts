/**
 * Game service over a tiny Store interface. The Devvit server backs it with Redis; the local
 * harness and the logged-out fallback back it with memory / localStorage.
 */
import type { CrackResponse, InitResponse, PlayRecord, PlayStatus, ShelfEntry, Stats, StreakInfo } from './api';
import { comboFor, isCracked, lockedPins, MAX_TRIES, parseGuess, readAttempt, type Combo } from './combo';
import { addDays, today as todayKey, vaultNumber, type DayKey } from './dates';
import { vaultForNumber } from './vaults';

export interface Store {
  get(key: string): Promise<string | undefined>;
  set(key: string, value: string): Promise<void>;
  hSet(key: string, field: string, value: string): Promise<void>;
  hGetAll(key: string): Promise<Record<string, string>>;
  hIncrBy(key: string, field: string, by: number): Promise<number>;
}

export const keys = {
  play: (date: DayKey, userId: string) => `tumbler:play:${date}:${userId}`,
  stats: (date: DayKey) => `tumbler:stats:${date}`,
  streak: (userId: string) => `tumbler:user:${userId}:streak`,
  shelf: (userId: string) => `user:${userId}:artifacts`,
  history: (userId: string) => `tumbler:user:${userId}:history`,
  post: (date: DayKey) => `tumbler:post:${date}`,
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

/** Streak as it stands today: it lapses if the last crack was before yesterday. */
export const liveStreak = (s: StreakInfo, now: DayKey = todayKey()): StreakInfo =>
  s.lastDate && s.lastDate >= addDays(now, -1) ? s : { ...s, current: 0 };

export const nextStreak = (prev: StreakInfo, date: DayKey, cracked: boolean): StreakInfo => {
  if (prev.lastDate && date < prev.lastDate) return prev; // an older vault: history, not streak
  if (!cracked) return { current: 0, best: prev.best, lastDate: date };
  const current = prev.lastDate === addDays(date, -1) ? prev.current + 1 : prev.lastDate === date ? prev.current : 1;
  return { current, best: Math.max(prev.best, current), lastDate: date };
};

export const readStreak = async (store: Store, userId: string | null): Promise<StreakInfo> =>
  userId ? liveStreak(parseJSON<StreakInfo>(await store.get(keys.streak(userId))) ?? EMPTY_STREAK) : EMPTY_STREAK;

export const readPlay = async (store: Store, date: DayKey, userId: string | null) =>
  userId ? parseJSON<PlayRecord>(await store.get(keys.play(date, userId))) : null;

export const readStats = async (store: Store, date: DayKey): Promise<Stats> => {
  const h = await store.hGetAll(keys.stats(date));
  const n = (f: string) => Number(h[f] ?? 0) || 0;
  return { players: n('players'), dist: [1, 2, 3, 4, 5].map((t) => n(`t${t}`)), failed: n('x') };
};

export const readShelf = async (store: Store, userId: string | null): Promise<ShelfEntry[]> => {
  if (!userId) return [];
  const h = await store.hGetAll(keys.shelf(userId));
  return Object.values(h)
    .map((v) => parseJSON<ShelfEntry>(v))
    .filter((e): e is ShelfEntry => e !== null)
    .sort((a, b) => a.date.localeCompare(b.date));
};

export const readHistory = async (store: Store, userId: string | null): Promise<Record<DayKey, PlayStatus>> =>
  userId ? ((await store.hGetAll(keys.history(userId))) as Record<DayKey, PlayStatus>) : {};

/* ───────── derived numbers for the cards ───────── */

export const finishedCount = (s: Stats) => s.dist.reduce((a, b) => a + b, 0) + s.failed;
export const crackedCount = (s: Stats) => s.dist.reduce((a, b) => a + b, 0);

/** Whole-percent crack rate among finished players, or null if nobody has finished. */
export const crackRate = (s: Stats): number | null => {
  const f = finishedCount(s);
  return f ? Math.round((100 * crackedCount(s)) / f) : null;
};

/** Share of other finished players you did strictly better than (fewer tries, or they failed). */
export const percentile = (s: Stats, play: PlayRecord | null): number | null => {
  if (!play || play.status === 'playing') return null;
  const others = finishedCount(s) - 1;
  if (others <= 0) return null;
  if (play.status === 'locked') return 0;
  const tries = play.attempts.length;
  const worse = s.dist.slice(tries).reduce((a, b) => a + b, 0) + s.failed;
  return Math.round((100 * worse) / others);
};

/* ───────── init / crack ───────── */

export const buildInit = async (
  store: Store,
  date: DayKey,
  userId: string | null,
  username: string | null,
): Promise<InitResponse> => {
  const [play, stats, streak, shelf, history] = await Promise.all([
    readPlay(store, date, userId),
    readStats(store, date),
    readStreak(store, userId),
    readShelf(store, userId),
    readHistory(store, userId),
  ]);
  const number = vaultNumber(date);
  return {
    type: 'init',
    username,
    date,
    today: todayKey(),
    number,
    vaultId: vaultForNumber(number).id,
    play,
    combo: play && play.status !== 'playing' ? comboFor(date) : null,
    stats,
    streak,
    shelf,
    history,
  };
};

export type CrackOutcome = { ok: true; res: CrackResponse } | { ok: false; status: number; message: string };

export const applyCrack = async (store: Store, date: DayKey, userId: string, rawGuess: unknown): Promise<CrackOutcome> => {
  const parsed = parseGuess(rawGuess);
  if (!parsed) return { ok: false, status: 400, message: 'Set all three pins first.' };
  const play: PlayRecord = (await readPlay(store, date, userId)) ?? {
    date,
    attempts: [],
    status: 'playing',
    finishedAt: null,
    shared: false,
  };
  if (play.status !== 'playing') return { ok: false, status: 409, message: 'This vault is already finished.' };

  // Locked pins stay locked: ignore anything the client sent for them.
  const locks = lockedPins(play.attempts);
  const guess = parsed.map((v, i) => locks[i] ?? v) as unknown as Combo;
  const combo = comboFor(date);
  const attempt = readAttempt(guess, combo);
  if (play.attempts.length === 0) await store.hIncrBy(keys.stats(date), 'players', 1);
  play.attempts.push(attempt);

  const cracked = isCracked(attempt);
  if (cracked) play.status = 'cracked';
  else if (play.attempts.length >= MAX_TRIES) play.status = 'locked';
  const finished = play.status !== 'playing';

  if (finished) {
    play.finishedAt = Date.now();
    await store.hIncrBy(keys.stats(date), cracked ? `t${play.attempts.length}` : 'x', 1);
  }
  if (cracked) {
    const entry: ShelfEntry = { date, vaultId: vaultForNumber(vaultNumber(date)).id, tries: play.attempts.length };
    await store.hSet(keys.shelf(userId), date, JSON.stringify(entry));
  }
  await store.hSet(keys.history(userId), date, play.status);
  await store.set(keys.play(date, userId), JSON.stringify(play));

  // Only the daily vault moves the streak; the archive is for fun. Yesterday's vault still counts
  // so a crack that lands just after midnight UTC isn't lost.
  const prev = parseJSON<StreakInfo>(await store.get(keys.streak(userId))) ?? EMPTY_STREAK;
  let streak = prev;
  if (finished && date >= addDays(todayKey(), -1)) {
    streak = nextStreak(prev, date, cracked);
    await store.set(keys.streak(userId), JSON.stringify(streak));
  }

  return {
    ok: true,
    res: {
      type: 'crack',
      attempt,
      play,
      combo: finished ? combo : null,
      stats: await readStats(store, date),
      streak: liveStreak(streak),
      shelf: await readShelf(store, userId),
      flair: null,
    },
  };
};

export const flairText = (tries: number, streak: number): string =>
  tries <= 3 ? `💎 Master Thief • 🔥 ${streak}` : `🔓 Safe Cracker • 🔥 ${streak}`;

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
