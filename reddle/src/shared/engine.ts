/**
 * Game rules + persistence, written against a tiny key/value store so the same code runs on the
 * Devvit server (Redis), in the local dev mock (Map), and in the browser for logged-out players
 * (localStorage).
 */
import { bestForDay, dayNumber, guessError, startForDay, TARGET, type DayKey } from './ladder';
import type { Community, GameState, PlayerStats, StateResponse } from './api';

export interface KV {
  get(key: string): Promise<string | undefined>;
  set(key: string, value: string): Promise<void>;
  hIncrBy(key: string, field: string, by: number): Promise<number>;
  hGetAll(key: string): Promise<Record<string, string>>;
}

const K = {
  game: (day: DayKey, user: string) => `reddle:game:${day}:${user}`,
  stats: (user: string) => `reddle:stats:${user}`,
  community: (day: DayKey) => `reddle:community:${day}`,
};

const EMPTY_STATS = (): PlayerStats => ({ wins: 0, extra: 0, cur: 0, best: 0, last: null, dist: [0, 0, 0, 0, 0, 0, 0] });

const parse = <T>(raw: string | undefined, fallback: T): T => {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
};

export const loadGame = async (kv: KV, day: DayKey, user: string): Promise<GameState> =>
  parse(await kv.get(K.game(day, user)), { guesses: [], done: false });

export const loadStats = async (kv: KV, user: string): Promise<PlayerStats> =>
  ({ ...EMPTY_STATS(), ...parse<Partial<PlayerStats>>(await kv.get(K.stats(user)), {}) });

export const loadCommunity = async (kv: KV, day: DayKey): Promise<Community> => {
  const h = await kv.hGetAll(K.community(day));
  const n = (f: string) => Number(h[f] ?? 0) || 0;
  return {
    players: n('players'),
    solved: n('solved'),
    extraSum: n('extraSum'),
    dist: [0, 1, 2, 3, 4, 5, 6].map((i) => n(`d${i}`)),
  };
};

export const buildState = async (kv: KV, day: DayKey, user: string, loggedIn: boolean): Promise<StateResponse> => {
  const [game, stats, community] = await Promise.all([loadGame(kv, day, user), loadStats(kv, user), loadCommunity(kv, day)]);
  return {
    type: 'state',
    day,
    number: dayNumber(day),
    start: startForDay(day),
    best: bestForDay(day),
    game,
    stats,
    community,
    loggedIn,
  };
};

export type GuessResult = { ok: true; state: StateResponse } | { ok: false; message: string };

export const applyGuess = async (
  kv: KV,
  day: DayKey,
  user: string,
  loggedIn: boolean,
  raw: string
): Promise<GuessResult> => {
  const word = raw.trim().toUpperCase();
  const game = await loadGame(kv, day, user);
  if (game.done) return { ok: false, message: 'Already solved. Come back tomorrow!' };
  const prev = game.guesses.at(-1) ?? startForDay(day);
  const err = guessError(prev, word);
  if (err) return { ok: false, message: err };

  if (game.guesses.length === 0) await kv.hIncrBy(K.community(day), 'players', 1);
  game.guesses.push(word);
  if (word === TARGET) {
    game.done = true;
    const extra = Math.max(0, game.guesses.length - bestForDay(day));
    const bucket = Math.min(6, extra);
    const stats = await loadStats(kv, user);
    const num = dayNumber(day);
    stats.wins++;
    stats.extra += extra;
    stats.dist[bucket] = (stats.dist[bucket] ?? 0) + 1;
    stats.cur = stats.last === num - 1 ? stats.cur + 1 : 1;
    stats.best = Math.max(stats.best, stats.cur);
    stats.last = num;
    await kv.set(K.stats(user), JSON.stringify(stats));
    await kv.hIncrBy(K.community(day), 'solved', 1);
    await kv.hIncrBy(K.community(day), 'extraSum', extra);
    await kv.hIncrBy(K.community(day), `d${bucket}`, 1);
  }
  await kv.set(K.game(day, user), JSON.stringify(game));
  return { ok: true, state: await buildState(kv, day, user, loggedIn) };
};

/** In-memory KV (local dev mock). */
export const memoryKV = (): KV => {
  const s = new Map<string, string>();
  const h = new Map<string, Record<string, string>>();
  return {
    get: async (k) => s.get(k),
    set: async (k, v) => void s.set(k, v),
    hIncrBy: async (k, f, by) => {
      const rec = h.get(k) ?? {};
      const v = (Number(rec[f] ?? 0) || 0) + by;
      rec[f] = String(v);
      h.set(k, rec);
      return v;
    },
    hGetAll: async (k) => ({ ...(h.get(k) ?? {}) }),
  };
};
