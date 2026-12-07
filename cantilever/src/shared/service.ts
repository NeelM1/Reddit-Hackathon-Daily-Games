/**
 * Game service over a tiny Store: Redis on Devvit, memory in the local harness.
 * Heights are re-measured here from the submitted block positions, never taken from the client.
 */
import type { ArchiveEntry, DayResponse, LockResponse, MyDay, RecordInfo, StreakInfo } from './api';
import { BLUEPRINTS, blueprintLabel, type Blueprint } from './blueprints';
import { addDays, archiveDays, blueprintIndex, dayNumber, todayKey, type DayKey } from './dates';
import { isMaterialId, isShapeId, towerHeight, type PlacedBlock } from './shapes';

export interface Store {
  get(key: string): Promise<string | undefined>;
  set(key: string, value: string): Promise<void>;
  zAdd(key: string, member: string, score: number): Promise<void>;
  zScore(key: string, member: string): Promise<number | undefined>;
  /** Rank in descending score order (0 = best). */
  zRevRank(key: string, member: string): Promise<number | undefined>;
  zTop(key: string, n: number): Promise<{ member: string; score: number }[]>;
  zCard(key: string): Promise<number>;
}

export const keys = {
  me: (date: DayKey, userId: string) => `cantilever:me:${date}:${userId}`,
  streak: (userId: string) => `cantilever:streak:${userId}`,
  board: (date: DayKey) => `cantilever:board:${date}`,
  record: (date: DayKey) => `day:${date}:record_silhouette`,
  post: (date: DayKey) => `cantilever:post:${date}`,
};

const parse = <T>(raw: string | undefined): T | null => {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
};

const EMPTY_ME: MyDay = { best: null, attempts: 0, shared: false, blocks: null };
const EMPTY_STREAK: StreakInfo = { current: 0, best: 0, lastDate: null };

export const blueprintFor = (date: DayKey): Blueprint => BLUEPRINTS[blueprintIndex(date)]!;

const seededRecord = (bp: Blueprint): RecordInfo => ({ height: bp.record?.height ?? 0, username: null, blocks: bp.record?.blocks ?? [] });

export const readRecord = async (store: Store, date: DayKey): Promise<RecordInfo> =>
  parse<RecordInfo>(await store.get(keys.record(date))) ?? seededRecord(blueprintFor(date));

export const readMe = async (store: Store, date: DayKey, userId: string | null): Promise<MyDay> =>
  userId ? { ...EMPTY_ME, ...(parse<MyDay>(await store.get(keys.me(date, userId))) ?? {}) } : EMPTY_ME;

export const liveStreak = (s: StreakInfo, today: DayKey = todayKey()): StreakInfo => (s.lastDate && s.lastDate >= addDays(today, -1) ? s : { ...s, current: 0 });

export const nextStreak = (prev: StreakInfo, date: DayKey): StreakInfo => {
  if (prev.lastDate && date <= prev.lastDate) return prev;
  const current = prev.lastDate === addDays(date, -1) ? prev.current + 1 : 1;
  return { current, best: Math.max(prev.best, current), lastDate: date };
};

export const readStreak = async (store: Store, userId: string | null): Promise<StreakInfo> =>
  userId ? liveStreak(parse<StreakInfo>(await store.get(keys.streak(userId))) ?? EMPTY_STREAK) : EMPTY_STREAK;

export const buildDay = async (store: Store, date: DayKey, userId: string | null, username: string | null): Promise<DayResponse> => {
  const [me, record, players, streak, rank] = await Promise.all([
    readMe(store, date, userId),
    readRecord(store, date),
    store.zCard(keys.board(date)),
    readStreak(store, userId),
    username ? store.zRevRank(keys.board(date), username) : Promise.resolve(undefined),
  ]);
  return { type: 'day', date, today: todayKey(), day: dayNumber(date), bp: blueprintIndex(date), username, me, record, players, rank: rank ?? null, par: blueprintFor(date).par, streak };
};

export const recordAttempt = async (store: Store, date: DayKey, userId: string | null): Promise<number> => {
  if (!userId) return 0;
  const me = await readMe(store, date, userId);
  const next = { ...me, attempts: me.attempts + 1 };
  await store.set(keys.me(date, userId), JSON.stringify(next));
  return next.attempts;
};

/* ───────── validation ───────── */

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Blocks must follow the day's queue in order and sit somewhere sane. Returns cleaned blocks. */
export const validateBlocks = (bp: Blueprint, raw: unknown): PlacedBlock[] | null => {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > bp.queue.length) return null;
  const out: PlacedBlock[] = [];
  for (let i = 0; i < raw.length; i++) {
    const b = raw[i] as Partial<PlacedBlock> | null;
    const q = bp.queue[i]!;
    if (!b || !isShapeId(b.s) || !isMaterialId(b.m) || b.s !== q.s || b.m !== q.m) return null;
    if (!finite(b.x) || !finite(b.y) || !finite(b.a)) return null;
    if (Math.abs(b.x) > 13 || b.y > 1.2 || b.y < -60) return null;
    out.push({ s: b.s, m: b.m, x: Math.round(b.x * 1000) / 1000, y: Math.round(b.y * 1000) / 1000, a: Math.round(b.a * 10000) / 10000 });
  }
  return out;
};

export const measure = (blocks: PlacedBlock[]): number => Math.round(towerHeight(blocks) * 10) / 10;

/* ───────── lock-in ───────── */

export const flairFor = (height: number, par: number, isRecordHolder: boolean): { text: string; tier: 'record' | 'architect' | 'apprentice' } =>
  isRecordHolder
    ? { text: `🏆 Daily Record ${height.toFixed(1)}m`, tier: 'record' }
    : height >= par
      ? { text: `🏗️ Architect ${height.toFixed(1)}m`, tier: 'architect' }
      : { text: `🧱 Apprentice ${height.toFixed(1)}m`, tier: 'apprentice' };

export const percentileOf = (rank: number, players: number): number | null => (players <= 1 ? null : Math.round((100 * (players - 1 - rank)) / (players - 1)));

export type LockResult = { ok: true; res: LockResponse; flair: string | null } | { ok: false; status: number; message: string };

export const lockIn = async (store: Store, date: DayKey, userId: string | null, username: string | null, rawBlocks: unknown): Promise<LockResult> => {
  const bp = blueprintFor(date);
  const blocks = validateBlocks(bp, rawBlocks);
  if (!blocks) return { ok: false, status: 400, message: "That tower doesn't match today's blueprint." };
  const height = measure(blocks);
  const isToday = date === todayKey();

  const [me, record0, streak0] = await Promise.all([readMe(store, date, userId), readRecord(store, date), readStreak(store, userId)]);
  const attempts = me.attempts + 1;

  if (!userId || !username) {
    const players = await store.zCard(keys.board(date));
    const top = await store.zTop(keys.board(date), players);
    const below = top.filter((t) => t.score < height).length;
    const isRecord = height > record0.height;
    return {
      ok: true,
      flair: null,
      res: {
        type: 'lock',
        height,
        best: height,
        isBest: true,
        isRecord,
        rank: null,
        players,
        percentile: players ? Math.round((100 * below) / players) : null,
        record: record0,
        streak: streak0,
        flair: null,
        attempts: 1,
        saved: false,
      },
    };
  }

  const isBest = me.best === null || height > me.best;
  const best = isBest ? height : me.best!;
  const next: MyDay = { ...me, attempts, best, blocks: isBest ? blocks : me.blocks };
  await store.set(keys.me(date, userId), JSON.stringify(next));
  if (isBest) await store.zAdd(keys.board(date), username, best);

  let record = record0;
  let isRecord = false;
  if (isBest && height > record0.height) {
    record = { height, username, blocks };
    await store.set(keys.record(date), JSON.stringify(record));
    isRecord = true;
  }
  const holder = record.username === username;

  let streak = streak0;
  if (isToday) {
    streak = nextStreak(streak0, date);
    if (streak !== streak0) await store.set(keys.streak(userId), JSON.stringify(streak));
  }

  const [rank, players] = await Promise.all([store.zRevRank(keys.board(date), username), store.zCard(keys.board(date))]);
  const flair = isToday ? flairFor(best, bp.par, holder).text : null;
  return {
    ok: true,
    flair,
    res: {
      type: 'lock',
      height,
      best,
      isBest,
      isRecord,
      rank: rank ?? null,
      players,
      percentile: rank === undefined ? null : percentileOf(rank, players),
      record,
      streak,
      flair,
      attempts,
      saved: true,
    },
  };
};

export const readArchive = async (store: Store, userId: string | null): Promise<ArchiveEntry[]> =>
  Promise.all(
    archiveDays().map(async (date) => ({
      date,
      day: dayNumber(date),
      bp: blueprintIndex(date),
      best: userId ? (await readMe(store, date, userId)).best : null,
    })),
  );

/* ───────── share ───────── */

const bar = (h: number, max: number): string => {
  const n = Math.max(1, Math.min(10, Math.round((h / Math.max(max, 0.1)) * 10)));
  return '🟫'.repeat(n) + '⬜'.repeat(10 - n);
};

export const shareText = (date: DayKey, me: MyDay, record: RecordInfo, streak: StreakInfo): string => {
  const bp = blueprintFor(date);
  const best = me.best ?? 0;
  const top = Math.max(record.height, best, bp.par);
  const lines = [
    `**Cantilever Day ${dayNumber(date)} // ${bp.name}**`,
    '',
    `Locked in at **${best.toFixed(1)}m** (par ${bp.par.toFixed(1)}m)`,
    '',
    `\`me    \` ${bar(best, top)} ${best.toFixed(1)}m  `,
    `\`record\` ${bar(record.height, top)} ${record.height.toFixed(1)}m`,
    '',
    `${me.attempts} attempt${me.attempts === 1 ? '' : 's'}${streak.current > 1 ? `, ${streak.current}-day streak` : ''}. ${best >= record.height ? 'Holding the daily record.' : `${(record.height - best).toFixed(1)}m short of the record.`}`,
  ];
  return lines.join('\n');
};

export const postTitle = (date: DayKey): string => `Cantilever Day ${dayNumber(date)}: ${blueprintFor(date).name}. Stack 7 blocks, survive 3 seconds.`;

export const textFallback = (date: DayKey): string => {
  const bp = blueprintFor(date);
  return [
    `**Cantilever Day ${dayNumber(date)}: ${blueprintLabel(bp)}**`,
    '',
    `${bp.brief} Every player gets the same foundation and the same seven blocks: ${bp.queue.map((q) => `${q.m} ${q.s}`).join(', ')}.`,
    '',
    `Drop them one at a time, then survive a 3-second shake test. Your tower's peak height is your score. Par today is ${bp.par.toFixed(1)}m.`,
    '',
    'Open this post on new Reddit or in the Reddit app to play.',
  ].join('\n');
};
