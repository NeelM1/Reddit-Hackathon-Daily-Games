import { badgeFor, type ArchiveEntry, type InitResponse, type SolveRecord, type SolveResponse, type Streak } from './api';
import { currentDay, venueIndexForDay } from './dates';
import { isSolved, swapDistance } from './puzzle';
import { geometryOf } from './rules';
import { VENUE_COUNT, venueAt } from './venues';

export interface Store {
  get(key: string): Promise<string | undefined>;
  set(key: string, value: string): Promise<void>;
  zAdd(key: string, member: string, score: number): Promise<void>;
  zRank(key: string, member: string): Promise<number | undefined>;
  zCard(key: string): Promise<number>;
}

export const keys = {
  streak: (userId: string) => `sc2:user:${userId}:streak`,
  sub: (userId: string) => `sc2:user:${userId}:sub`,
  play: (day: number, userId: string) => `sc2:play:${day}:${userId}`,
  board: (day: number) => `sc2:board:${day}`,
  post: (day: number) => `sc2:post:${day}`,
};

const MAX_MS = 9_000_000;
const EMPTY: Streak = { current: 0, best: 0, lastDay: null };

const parse = <T>(raw: string | undefined): T | null => {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
};

export const venueForDay = (day: number) => venueAt(venueIndexForDay(day, VENUE_COUNT));

export const liveStreak = (s: Streak, today = currentDay()): Streak =>
  s.lastDay !== null && s.lastDay >= today - 1 ? s : { ...s, current: 0 };

export const nextStreak = (prev: Streak, day: number): Streak => {
  if (prev.lastDay !== null && day <= prev.lastDay) return prev;
  const current = prev.lastDay === day - 1 ? prev.current + 1 : 1;
  return { current, best: Math.max(prev.best, current), lastDay: day };
};

export const readStreak = async (store: Store, userId: string | null): Promise<Streak> =>
  userId ? liveStreak(parse<Streak>(await store.get(keys.streak(userId))) ?? EMPTY) : EMPTY;

export const readPlay = async (store: Store, day: number, userId: string | null) =>
  userId ? parse<SolveRecord>(await store.get(keys.play(day, userId))) : null;

const score = (swaps: number, ms: number) => swaps * 10_000_000 + Math.min(MAX_MS, ms);

/** Share of today's solvers you beat or tied (0-100). */
const percentileOf = async (store: Store, day: number, member: string): Promise<number> => {
  const n = await store.zCard(keys.board(day));
  const r = await store.zRank(keys.board(day), member);
  if (n <= 1 || r === undefined) return 100;
  return Math.round(((n - 1 - r) / (n - 1)) * 100);
};

export const buildInit = async (
  store: Store,
  day: number,
  userId: string | null,
  username: string | null,
  subreddit = 'seatingchartgame',
): Promise<InitResponse> => {
  const today = currentDay();
  const [record, streak, solves, sub] = await Promise.all([
    readPlay(store, day, userId),
    readStreak(store, userId),
    store.zCard(keys.board(day)),
    userId ? store.get(keys.sub(userId)) : Promise.resolve(undefined),
  ]);
  const archive: ArchiveEntry[] = [];
  for (let d = today; d >= Math.max(1, today - 29); d--) {
    const rec = d === day ? record : await readPlay(store, d, userId);
    const vi = venueIndexForDay(d, VENUE_COUNT);
    archive.push({ day: d, venueIndex: vi, title: venueAt(vi).title, solved: rec?.result ?? null });
  }
  return {
    type: 'init',
    username,
    today,
    day,
    venueIndex: venueIndexForDay(day, VENUE_COUNT),
    solves,
    record,
    percentile: record && userId ? await percentileOf(store, day, userId) : null,
    streak,
    archive,
    subscribed: sub === '1',
    subreddit,
  };
};

export const sanitizeFinal = (raw: unknown, n: number): number[] | null => {
  if (!Array.isArray(raw) || raw.length !== n) return null;
  const seen = new Set<number>();
  for (const x of raw as unknown[]) {
    if (typeof x !== 'number' || !Number.isInteger(x) || x < 0 || x >= n || seen.has(x)) return null;
    seen.add(x);
  }
  return raw as number[];
};

export type SolveOutcome = { ok: true; res: SolveResponse } | { ok: false; status: number; message: string };

export const applySolve = async (
  store: Store,
  day: number,
  userId: string,
  body: { final?: unknown; swaps?: unknown; ms?: unknown },
  flairText: (record: SolveRecord, streak: Streak) => Promise<string | null>,
): Promise<SolveOutcome> => {
  const venue = venueForDay(day);
  const existing = await readPlay(store, day, userId);
  if (existing) {
    return {
      ok: true,
      res: {
        type: 'solve',
        record: existing,
        percentile: await percentileOf(store, day, userId),
        solves: await store.zCard(keys.board(day)),
        streak: await readStreak(store, userId),
        flair: null,
      },
    };
  }
  const final = sanitizeFinal(body.final, venue.layout.seats.length);
  if (!final) return { ok: false, status: 400, message: 'That seating chart looks off.' };
  if (!isSolved(venue, geometryOf(venue.layout), final)) return { ok: false, status: 400, message: 'Somebody is still unhappy.' };
  const minSwaps = swapDistance(venue.start, final);
  const swaps = typeof body.swaps === 'number' && Number.isInteger(body.swaps) ? Math.max(minSwaps, Math.min(999, body.swaps)) : 999;
  const ms = typeof body.ms === 'number' && Number.isFinite(body.ms) ? Math.max(1000, Math.min(MAX_MS, Math.round(body.ms))) : MAX_MS;

  const record: SolveRecord = { day, swaps, ms, result: badgeFor(swaps, venue.par), at: Date.now(), shared: false };
  await store.set(keys.play(day, userId), JSON.stringify(record));
  await store.zAdd(keys.board(day), userId, score(swaps, ms));

  let streak = await readStreak(store, userId);
  let flair: string | null = null;
  if (day === currentDay()) {
    const prev = parse<Streak>(await store.get(keys.streak(userId))) ?? EMPTY;
    streak = nextStreak(prev, day);
    await store.set(keys.streak(userId), JSON.stringify(streak));
    flair = await flairText(record, streak);
  }
  return {
    ok: true,
    res: {
      type: 'solve',
      record,
      percentile: await percentileOf(store, day, userId),
      solves: await store.zCard(keys.board(day)),
      streak,
      flair,
    },
  };
};

export const flairFor = (record: SolveRecord, streak: Streak): string =>
  record.result === 'peacekeeper' ? `🕊️ Peacekeeper • 🔥 ${streak.current}` : `🎩 Master Host • 🔥 ${streak.current}`;

export const memoryStore = (): Store => {
  const kv = new Map<string, string>();
  const z = new Map<string, Map<string, number>>();
  const sorted = (k: string) => [...(z.get(k) ?? new Map<string, number>())].sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]));
  return {
    get: async (k) => kv.get(k),
    set: async (k, v) => void kv.set(k, v),
    zAdd: async (k, m, s) => {
      if (!z.has(k)) z.set(k, new Map());
      z.get(k)!.set(m, s);
    },
    zRank: async (k, m) => {
      const i = sorted(k).findIndex(([x]) => x === m);
      return i < 0 ? undefined : i;
    },
    zCard: async (k) => z.get(k)?.size ?? 0,
  };
};

export const percentileForShare = percentileOf;
