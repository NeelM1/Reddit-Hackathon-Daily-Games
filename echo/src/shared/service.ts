/**
 * Game service over a small Store interface: Devvit Redis on the server, memory in the local harness.
 * Scoring happens here against the canonical room target.
 */
import type { ArchiveEntry, DayResponse, P, PlayRecord, StreakInfo, SubmitResponse } from './api';
import { addDays, archiveDays, dayNumber, roomIndexFor, todayKey, type DateKey } from './dates';
import { isFloor, ROOM } from './geometry';
import { ROOMS, type Room } from './rooms';
import { fmtOffset, MAX_PINGS, scoreOf } from './scoring';
import { seedPings } from './seed';

export interface Store {
  get(key: string): Promise<string | undefined>;
  set(key: string, value: string): Promise<void>;
  zAdd(key: string, member: string, score: number): Promise<void>;
  /** Ascending rank (0 = lowest score). */
  zRank(key: string, member: string): Promise<number | undefined>;
  zCard(key: string): Promise<number>;
  /** All members, ascending by score. */
  zAll(key: string): Promise<{ member: string; score: number }[]>;
  zRemRangeByRank(key: string, start: number, stop: number): Promise<void>;
}

export const HEAT_CAP = 50;

export const keys = {
  play: (d: DateKey, u: string) => `echo:play:${d}:${u}`,
  streak: (u: string) => `echo:streak:${u}`,
  scores: (d: DateKey) => `echo:scores:${d}`,
  /** Sorted set standing in for a capped list: member = JSON ping set, score = time. */
  heat: (d: DateKey) => `day:${d}:pings`,
  post: (d: DateKey) => `echo:post:${d}`,
  subscribed: (u: string) => `echo:sub:${u}`,
};

export const roomFor = (d: DateKey): Room => ROOMS[roomIndexFor(d, ROOMS.length)]!;

const parse = <T>(raw: string | undefined): T | null => {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
};

const EMPTY: StreakInfo = { current: 0, best: 0, lastDate: null };

export const liveStreak = (s: StreakInfo, today = todayKey()): StreakInfo => (s.lastDate && s.lastDate >= addDays(today, -1) ? s : { ...s, current: 0 });

export const nextStreak = (prev: StreakInfo, date: DateKey): StreakInfo => {
  if (prev.lastDate && date <= prev.lastDate) return prev;
  const current = prev.lastDate === addDays(date, -1) ? prev.current + 1 : 1;
  return { current, best: Math.max(prev.best, current), lastDate: date };
};

export const readStreak = async (s: Store, u: string | null) => (u ? liveStreak(parse<StreakInfo>(await s.get(keys.streak(u))) ?? EMPTY) : EMPTY);
export const readPlay = async (s: Store, d: DateKey, u: string | null) => (u ? parse<PlayRecord>(await s.get(keys.play(d, u))) : null);

/** Ping sets of the last 50 players, seeding 8 starter sets if nobody has played yet. */
export const readHeat = async (s: Store, d: DateKey): Promise<P[][]> => {
  let all = await s.zAll(keys.heat(d));
  if (!all.length) {
    const seeds = seedPings(roomFor(d), d);
    for (let i = 0; i < seeds.length; i++) await s.zAdd(keys.heat(d), JSON.stringify({ u: `seed${i}`, p: seeds[i] }), i + 1);
    all = await s.zAll(keys.heat(d));
  }
  return all.map((e) => parse<{ p: P[] }>(e.member)?.p ?? []).filter((p) => p.length > 0);
};

const percentileOf = async (s: Store, d: DateKey, u: string): Promise<number | null> => {
  const n = await s.zCard(keys.scores(d));
  const rank = await s.zRank(keys.scores(d), u);
  if (rank === undefined) return null;
  return n <= 1 ? 100 : Math.round((rank / (n - 1)) * 100);
};

export const buildDay = async (s: Store, d: DateKey, u: string | null, username: string | null): Promise<DayResponse> => {
  const today = todayKey();
  const [record, streak, players, subscribed] = await Promise.all([readPlay(s, d, u), readStreak(s, u), s.zCard(keys.scores(d)), u ? s.get(keys.subscribed(u)) : Promise.resolve(undefined)]);
  const days = archiveDays(today);
  const archive: ArchiveEntry[] = await Promise.all(
    days.map(async (date) => ({ date, day: dayNumber(date), roomIndex: roomIndexFor(date, ROOMS.length), score: (await readPlay(s, date, u))?.score ?? null })),
  );
  return {
    type: 'day',
    date: d,
    today,
    day: dayNumber(d),
    roomIndex: roomIndexFor(d, ROOMS.length),
    username,
    record,
    streak,
    players,
    heat: record ? await readHeat(s, d) : null,
    percentile: record && u ? await percentileOf(s, d, u) : null,
    subscribed: subscribed === '1',
    archive,
  };
};

const cleanPoint = (raw: unknown): P | null => {
  if (!raw || typeof raw !== 'object') return null;
  const x = Reflect.get(raw, 'x');
  const y = Reflect.get(raw, 'y');
  if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) return null;
  if (x < 0 || y < 0 || x > ROOM || y > ROOM) return null;
  return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
};

export type SubmitOutcome = { ok: true; res: SubmitResponse; first: boolean } | { ok: false; status: number; message: string };

export const flairFor = (score: number, streak: number): string => (score >= 900 ? `🎯 Echolocation Master • 🔥 ${streak}` : `📡 Sonar Scout • 🔥 ${streak}`);

export const submit = async (s: Store, d: DateKey, u: string | null, rawPings: unknown, rawPin: unknown): Promise<SubmitOutcome> => {
  const room = roomFor(d);
  if (!Array.isArray(rawPings) || rawPings.length < 1 || rawPings.length > MAX_PINGS) return { ok: false, status: 400, message: 'Fire 1–5 pings first.' };
  const pings: P[] = [];
  for (const r of rawPings as unknown[]) {
    const p = cleanPoint(r);
    if (!p || !isFloor(room, p.x, p.y, 0)) return { ok: false, status: 400, message: 'A ping came from inside a wall.' };
    pings.push(p);
  }
  const pin = cleanPoint(rawPin);
  if (!pin) return { ok: false, status: 400, message: 'Drop the pin inside the room.' };

  if (u) {
    const prev = await readPlay(s, d, u);
    if (prev) {
      const streak = await readStreak(s, u);
      return { ok: true, first: false, res: { type: 'submit', record: prev, streak, players: await s.zCard(keys.scores(d)), percentile: await percentileOf(s, d, u), heat: await readHeat(s, d), flair: null } };
    }
  }

  const offset = Math.hypot(pin.x - room.target.x, pin.y - room.target.y);
  const sc = scoreOf(offset, pings.length);
  const record: PlayRecord = {
    date: d,
    pings,
    pin,
    offset: Math.round(offset * 10) / 10,
    score: sc.total,
    accuracyPts: sc.accuracyPts,
    efficiencyPts: sc.efficiencyPts,
    badge: sc.badge,
    completedAt: Date.now(),
    shared: false,
  };

  let streak = await readStreak(s, u);
  const heat = await readHeat(s, d);
  if (!u) return { ok: true, first: true, res: { type: 'submit', record, streak, players: await s.zCard(keys.scores(d)), percentile: null, heat: [...heat, pings], flair: null } };

  await s.set(keys.play(d, u), JSON.stringify(record));
  await s.zAdd(keys.scores(d), u, record.score);
  await s.zAdd(keys.heat(d), JSON.stringify({ u, p: pings }), Date.now());
  await s.zRemRangeByRank(keys.heat(d), 0, -(HEAT_CAP + 1));
  if (d === todayKey()) {
    const raw = parse<StreakInfo>(await s.get(keys.streak(u))) ?? EMPTY;
    const ns = nextStreak(raw, d);
    await s.set(keys.streak(u), JSON.stringify(ns));
    streak = liveStreak(ns);
  }
  return {
    ok: true,
    first: true,
    res: {
      type: 'submit',
      record,
      streak,
      players: await s.zCard(keys.scores(d)),
      percentile: await percentileOf(s, d, u),
      heat: await readHeat(s, d),
      flair: flairFor(record.score, streak.current),
    },
  };
};

export const shareText = (r: PlayRecord, streak: number): string => {
  const room = roomFor(r.date);
  const pings = '◉'.repeat(r.pings.length) + '○'.repeat(MAX_PINGS - r.pings.length);
  return [
    `**Echo · Day ${dayNumber(r.date)} // ${room.name}**`,
    '',
    `\`${pings}\` **${r.score} / 1000** · ${r.badge} · ${r.pings.length}/${MAX_PINGS} pings · ${fmtOffset(r.offset)} off${streak > 0 ? ` · 🔥 ${streak}` : ''}`,
  ].join('\n');
};

/** In-memory Store for the local harness and tests. */
export const memoryStore = (): Store => {
  const kv = new Map<string, string>();
  const z = new Map<string, Map<string, number>>();
  const asc = (k: string) => [...(z.get(k) ?? new Map<string, number>())].sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]));
  return {
    get: async (k) => kv.get(k),
    set: async (k, v) => void kv.set(k, v),
    zAdd: async (k, m, sc) => {
      if (!z.has(k)) z.set(k, new Map());
      z.get(k)!.set(m, sc);
    },
    zRank: async (k, m) => {
      const i = asc(k).findIndex(([mm]) => mm === m);
      return i < 0 ? undefined : i;
    },
    zCard: async (k) => z.get(k)?.size ?? 0,
    zAll: async (k) => asc(k).map(([member, score]) => ({ member, score })),
    zRemRangeByRank: async (k, start, stop) => {
      const list = asc(k);
      const n = list.length;
      const a = start < 0 ? n + start : start;
      const b = stop < 0 ? n + stop : stop;
      for (let i = Math.max(0, a); i <= Math.min(n - 1, b); i++) z.get(k)!.delete(list[i]![0]);
    },
  };
};
