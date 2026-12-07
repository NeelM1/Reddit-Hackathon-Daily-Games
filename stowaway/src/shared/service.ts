/**
 * Game service: init / pack / share-gating logic over a tiny Store interface.
 * The Devvit server backs it with Redis; the local dev harness backs it with memory.
 */
import type { InitResponse, LeaderboardEntry, PackResponse, PlayRecord, StreakInfo } from './api';
import { verifyPack } from './engine/constraints';
import { addSlots, puzzleNumber, currentSlot, type SlotKey } from './engine/dates';
import { generatePuzzle, publicPuzzle, type GeneratedPuzzle } from './engine/generator';
import { isRotation, type Placement } from './engine/geometry';

export interface Store {
  get(key: string): Promise<string | undefined>;
  set(key: string, value: string): Promise<void>;
  zAdd(key: string, member: string, score: number): Promise<void>;
  zRank(key: string, member: string): Promise<number | undefined>;
  zTop(key: string, n: number): Promise<{ member: string; score: number }[]>;
  zCard(key: string): Promise<number>;
}

export const keys = {
  streak: (userId: string) => `stowaway:user:${userId}:streak`,
  play: (date: SlotKey, userId: string) => `stowaway:play:${date}:${userId}`,
  leaderboard: (date: SlotKey) => `stowaway:lb:${date}`,
  post: (date: SlotKey) => `stowaway:post:${date}`,
};

const MAX_ELAPSED = 24 * 3600 * 1000;

/** Small in-process cache: generation is deterministic but not free. */
const cache = new Map<SlotKey, GeneratedPuzzle>();
export const puzzleFor = (date: SlotKey): GeneratedPuzzle => {
  let p = cache.get(date);
  if (!p) {
    p = generatePuzzle(date);
    cache.set(date, p);
    if (cache.size > 16) cache.delete(cache.keys().next().value!);
  }
  return p;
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

/** Streak as it stands today: it lapses if the last solve was before yesterday. */
export const liveStreak = (s: StreakInfo, today: SlotKey = currentSlot()): StreakInfo =>
  s.lastDate && s.lastDate >= addSlots(today, -1) ? s : { ...s, current: 0 };

export const nextStreak = (prev: StreakInfo, date: SlotKey, passed: boolean): StreakInfo => {
  if (prev.lastDate && date < prev.lastDate) return prev; // packing an older post: history, not streak
  if (!passed) return { current: 0, best: prev.best, lastDate: date };
  const current = prev.lastDate === addSlots(date, -1) ? prev.current + 1 : prev.lastDate === date ? prev.current : 1;
  return { current, best: Math.max(prev.best, current), lastDate: date };
};

export const readStreak = async (store: Store, userId: string | null): Promise<StreakInfo> =>
  userId ? liveStreak(parseJSON<StreakInfo>(await store.get(keys.streak(userId))) ?? EMPTY_STREAK) : EMPTY_STREAK;

export const readPlay = async (store: Store, date: SlotKey, userId: string | null) =>
  userId ? parseJSON<PlayRecord>(await store.get(keys.play(date, userId))) : null;

export const leaderboard = async (store: Store, date: SlotKey, n = 10): Promise<LeaderboardEntry[]> =>
  (await store.zTop(keys.leaderboard(date), n)).map((e, i) => ({ rank: i + 1, username: e.member, elapsedMs: e.score }));

export const buildInit = async (
  store: Store,
  date: SlotKey,
  userId: string | null,
  username: string | null,
): Promise<InitResponse> => {
  const puzzle = puzzleFor(date);
  const [userState, streak, lb, players] = await Promise.all([
    readPlay(store, date, userId),
    readStreak(store, userId),
    leaderboard(store, date),
    store.zCard(keys.leaderboard(date)),
  ]);
  return {
    type: 'init',
    username,
    date,
    puzzleNumber: puzzleNumber(date),
    puzzle: publicPuzzle(puzzle),
    userState,
    solution: userState ? puzzle.solution : null,
    streak,
    leaderboard: lb,
    players,
  };
};

/** Validate untrusted placements against the day's items. Returns null if malformed. */
export const sanitizePlacements = (raw: unknown, puzzle: GeneratedPuzzle): Placement[] | null => {
  if (!Array.isArray(raw) || raw.length > puzzle.items.length) return null;
  const ids = new Set(puzzle.items.map((i) => i.id));
  const seen = new Set<string>();
  const out: Placement[] = [];
  for (const p of raw as unknown[]) {
    if (typeof p !== 'object' || p === null) return null;
    const itemId: unknown = Reflect.get(p, 'itemId');
    const row: unknown = Reflect.get(p, 'row');
    const col: unknown = Reflect.get(p, 'col');
    const rot: unknown = Reflect.get(p, 'rot');
    if (typeof itemId !== 'string' || !ids.has(itemId) || seen.has(itemId)) return null;
    if (!Number.isInteger(row) || !Number.isInteger(col) || !isRotation(rot)) return null;
    seen.add(itemId);
    out.push({ itemId, row: row as number, col: col as number, rot });
  }
  return out;
};

export type PackOutcome = { ok: true; res: PackResponse } | { ok: false; status: number; message: string };

export const applyPack = async (
  store: Store,
  date: SlotKey,
  userId: string,
  username: string,
  rawPlacements: unknown,
  rawElapsed: unknown,
): Promise<PackOutcome> => {
  const puzzle = puzzleFor(date);
  if (await store.get(keys.play(date, userId))) {
    return { ok: false, status: 409, message: 'You already packed this case.' };
  }
  const placements = sanitizePlacements(rawPlacements, puzzle);
  if (!placements) return { ok: false, status: 400, message: 'That pack does not look right.' };
  const elapsedMs =
    typeof rawElapsed === 'number' && Number.isFinite(rawElapsed) ? Math.min(MAX_ELAPSED, Math.max(1000, Math.round(rawElapsed))) : MAX_ELAPSED;

  const { passed, results } = verifyPack(puzzle.items, puzzle.constraints, placements);
  let rank: number | null = null;
  if (passed) {
    await store.zAdd(keys.leaderboard(date), username, elapsedMs);
    const r = await store.zRank(keys.leaderboard(date), username);
    rank = r === undefined ? null : r + 1;
  }
  const prev = parseJSON<StreakInfo>(await store.get(keys.streak(userId))) ?? EMPTY_STREAK;
  const streak = nextStreak(prev, date, passed);
  await store.set(keys.streak(userId), JSON.stringify(streak));

  const record: PlayRecord = { date, placements, passed, results, elapsedMs, packedAt: Date.now(), rank, shared: false };
  await store.set(keys.play(date, userId), JSON.stringify(record));

  return {
    ok: true,
    res: {
      type: 'pack',
      passed,
      results,
      solution: puzzle.solution,
      streak: liveStreak(streak),
      rank,
      record,
      leaderboard: await leaderboard(store, date),
    },
  };
};

/** In-memory Store for the local harness and tests. */
export const memoryStore = (): Store => {
  const kv = new Map<string, string>();
  const z = new Map<string, Map<string, number>>();
  const sorted = (key: string) => [...(z.get(key) ?? new Map<string, number>())].sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]));
  return {
    get: async (k) => kv.get(k),
    set: async (k, v) => void kv.set(k, v),
    zAdd: async (k, m, s) => {
      if (!z.has(k)) z.set(k, new Map());
      z.get(k)!.set(m, s);
    },
    zRank: async (k, m) => {
      const i = sorted(k).findIndex(([mm]) => mm === m);
      return i < 0 ? undefined : i;
    },
    zTop: async (k, n) => sorted(k).slice(0, n).map(([member, score]) => ({ member, score })),
    zCard: async (k) => z.get(k)?.size ?? 0,
  };
};
