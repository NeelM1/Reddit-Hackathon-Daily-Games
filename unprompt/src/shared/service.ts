/**
 * Game service over a tiny Store interface. The Devvit server backs it with Redis; the local
 * harness, practice puzzles and the logged-out / standalone path back it with memory or localStorage.
 */
import {
  INK_HINT_AFTER,
  MAX_GUESSES,
  WIN_SCORE,
  WORDS_HINT_AFTER,
  type GuessRecord,
  type GuessResponse,
  type HintResponse,
  type HintView,
  type InitResponse,
  type PlayRecord,
  type PuzzleKey,
  type PuzzleView,
  type Stats,
  type StreakInfo,
} from './api';
import { addDays, today as todayKey } from './dates';
import { ghostFor, scoreGuess } from './engine';
import { encodeInk, strokeCount } from './ink';
import { isPractice, puzzleByKey, type PuzzleExtra } from './puzzles';
import { blanks, checkGuess, normalize, wordCount } from './text';
import type { DailyPuzzle } from './types';

export interface Store {
  get(key: string): Promise<string | undefined>;
  set(key: string, value: string): Promise<void>;
  hSet(key: string, field: string, value: string): Promise<void>;
  hGetAll(key: string): Promise<Record<string, string>>;
  hIncrBy(key: string, field: string, by: number): Promise<number>;
}

export const keys = {
  play: (k: PuzzleKey, userId: string) => `unp:play:${k}:${userId}`,
  stats: (k: PuzzleKey) => `unp:stats:${k}`,
  streak: (userId: string) => `unp:user:${userId}:streak`,
  history: (userId: string) => `unp:user:${userId}:history`,
  post: (k: PuzzleKey) => `unp:post:${k}`,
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

/** The streak counts consecutive days solved. It lapses if the last solve was before yesterday. */
export const liveStreak = (s: StreakInfo, now: string = todayKey()): StreakInfo =>
  s.lastDate && s.lastDate >= addDays(now, -1) ? s : { ...s, current: 0 };

export const nextStreak = (prev: StreakInfo, date: string, won: boolean): StreakInfo => {
  if (!won) return { ...prev, current: 0 };
  if (prev.lastDate && date <= prev.lastDate) return prev;
  const current = prev.lastDate === addDays(date, -1) ? prev.current + 1 : 1;
  return { current, best: Math.max(prev.best, current), lastDate: date };
};

export const readStreak = async (store: Store, userId: string | null): Promise<StreakInfo> =>
  userId ? liveStreak(parseJSON<StreakInfo>(await store.get(keys.streak(userId))) ?? EMPTY_STREAK) : EMPTY_STREAK;

export const readPlay = async (store: Store, k: PuzzleKey, userId: string | null) =>
  userId ? parseJSON<PlayRecord>(await store.get(keys.play(k, userId))) : null;

export const readStats = async (store: Store, k: PuzzleKey): Promise<Stats> => {
  const h = await store.hGetAll(keys.stats(k));
  const n = (f: string) => Number(h[f] ?? 0) || 0;
  return { players: n('players'), wins: n('wins'), dist: [n('g1'), n('g2'), n('g3'), n('g4'), n('g5')] };
};

export const readHistory = async (store: Store, userId: string | null): Promise<Record<string, 'won' | 'lost'>> => {
  if (!userId) return {};
  const h = await store.hGetAll(keys.history(userId));
  return Object.fromEntries(Object.entries(h).filter(([, v]) => v === 'won' || v === 'lost')) as Record<string, 'won' | 'lost'>;
};

export const puzzleView = (p: DailyPuzzle & PuzzleExtra, key: PuzzleKey): PuzzleView => ({
  key,
  number: p.id,
  practice: isPractice(key),
  category: p.category,
  tier: p.tier,
  ink: encodeInk(p.strokes),
  strokeCount: strokeCount(p.strokes),
});

export const hintView = (p: DailyPuzzle, play: PlayRecord | null): HintView => {
  const done = play !== null && play.status !== 'playing';
  return {
    wordCount: play && (play.hints.words || done) ? wordCount(p.prompt) : null,
    blanks: play && (play.hints.ink || done) ? blanks(p.prompt) : null,
    strokeCount: play && (play.hints.ink || done) ? strokeCount(p.strokes) : null,
  };
};

const reveal = (p: DailyPuzzle, play: PlayRecord | null) => (play && play.status !== 'playing' ? p.prompt : null);

export const buildInit = async (store: Store, k: PuzzleKey, userId: string | null, username: string | null): Promise<InitResponse> => {
  const p = puzzleByKey(k);
  if (!p) throw new Error(`no puzzle for ${k}`);
  const [play, stats, streak, history] = await Promise.all([
    readPlay(store, k, userId),
    readStats(store, k),
    readStreak(store, userId),
    readHistory(store, userId),
  ]);
  return {
    type: 'init',
    username,
    today: todayKey(),
    puzzle: puzzleView(p, k),
    play,
    hints: hintView(p, play),
    reveal: reveal(p, play),
    stats,
    streak,
    history,
  };
};

export type Outcome<T> = { ok: true; res: T } | { ok: false; status: number; message: string };

const fresh = (k: PuzzleKey): PlayRecord => ({
  key: k,
  guesses: [],
  hints: { words: false, ink: false },
  status: 'playing',
  startedAt: Date.now(),
  finishedAt: null,
  shared: false,
});

export const applyGuess = async (store: Store, k: PuzzleKey, userId: string, rawText: unknown): Promise<Outcome<GuessResponse>> => {
  const p = puzzleByKey(k);
  if (!p) return { ok: false, status: 404, message: 'That sketch isn’t out yet.' };
  const text = typeof rawText === 'string' ? rawText.trim().replace(/\s+/g, ' ') : '';
  const problem = checkGuess(text);
  if (problem) return { ok: false, status: 400, message: problem };

  const play = (await readPlay(store, k, userId)) ?? fresh(k);
  if (play.status !== 'playing') return { ok: false, status: 409, message: 'This sketch is finished.' };
  const norm = normalize(text);
  if (play.guesses.some((g) => g.norm === norm)) return { ok: false, status: 409, message: 'You already tried that one.' };

  const { score, exact } = scoreGuess(p, text);
  const ghost = ghostFor(p, text);
  const guess: GuessRecord = { text, norm, score, exact, ghost: encodeInk(ghost.ink), ghostLabel: ghost.label };
  const firstGuess = play.guesses.length === 0;
  play.guesses.push(guess);
  const won = exact || score >= WIN_SCORE;
  if (won) play.status = 'won';
  else if (play.guesses.length >= MAX_GUESSES) play.status = 'lost';
  if (play.status !== 'playing') play.finishedAt = Date.now();
  await store.set(keys.play(k, userId), JSON.stringify(play));

  const daily = !isPractice(k);
  if (daily && firstGuess) await store.hIncrBy(keys.stats(k), 'players', 1);
  let streakPrev = parseJSON<StreakInfo>(await store.get(keys.streak(userId))) ?? EMPTY_STREAK;
  if (play.status !== 'playing') {
    await store.hSet(keys.history(userId), k, play.status);
    if (daily && won) {
      await store.hIncrBy(keys.stats(k), 'wins', 1);
      await store.hIncrBy(keys.stats(k), `g${play.guesses.length}`, 1);
    }
    // Only today's sketch (or yesterday's, for anyone playing across midnight UTC) moves the streak.
    if (daily && k >= addDays(todayKey(), -1)) {
      streakPrev = nextStreak(streakPrev, k, won);
      await store.set(keys.streak(userId), JSON.stringify(streakPrev));
    }
  }

  return {
    ok: true,
    res: {
      type: 'guess',
      guess,
      play,
      hints: hintView(p, play),
      reveal: reveal(p, play),
      stats: await readStats(store, k),
      streak: liveStreak(streakPrev),
      history: await readHistory(store, userId),
      flair: null,
    },
  };
};

export const applyHint = async (store: Store, k: PuzzleKey, userId: string, which: unknown): Promise<Outcome<HintResponse>> => {
  const p = puzzleByKey(k);
  if (!p) return { ok: false, status: 404, message: 'That sketch isn’t out yet.' };
  const play = await readPlay(store, k, userId);
  if (!play) return { ok: false, status: 400, message: 'Make a guess first.' };
  if (which === 'words') {
    if (play.guesses.length < WORDS_HINT_AFTER) return { ok: false, status: 400, message: `Unlocks after guess ${WORDS_HINT_AFTER}.` };
    play.hints.words = true;
  } else if (which === 'ink') {
    if (play.guesses.length < INK_HINT_AFTER) return { ok: false, status: 400, message: `Unlocks after guess ${INK_HINT_AFTER}.` };
    play.hints.ink = true;
  } else return { ok: false, status: 400, message: 'Unknown hint.' };
  await store.set(keys.play(k, userId), JSON.stringify(play));
  return { ok: true, res: { type: 'hint', play, hints: hintView(p, play) } };
};

export const flairText = (guesses: number, streak: number): string =>
  `Unprompted in ${guesses}/5 | ${streak} day streak`;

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
