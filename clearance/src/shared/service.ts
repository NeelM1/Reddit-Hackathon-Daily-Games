/**
 * Game service over a tiny Store interface: the Devvit server backs it with Redis,
 * the local harness with memory. All grading happens here, against the canonical shift.
 */
import type { DecideResponse, FinalSummary, LeaderboardEntry, PlayRecord, RevealItem, ShiftResponse, StreakInfo, TrayAction, TrayResult, TrayStatus } from './api';
import { addSlots, shiftNumber, currentSlot, type SlotKey } from './dates';
import { generateShift, publicTray, type CanonTray, type PlacedItem } from './generator';
import { STATUS_EMOJI, STATUS_POINTS } from './rules';
import type { RuleId } from './types';
import { TRAYS_PER_SHIFT } from './types';

export interface Store {
  get(key: string): Promise<string | undefined>;
  set(key: string, value: string): Promise<void>;
  zAdd(key: string, member: string, score: number): Promise<void>;
  /** Rank in descending score order (0 = best). */
  zRevRank(key: string, member: string): Promise<number | undefined>;
  /** Top n by descending score. */
  zTop(key: string, n: number): Promise<{ member: string; score: number }[]>;
  zCard(key: string): Promise<number>;
}

export const keys = {
  play: (date: SlotKey, userId: string) => `scanline:play:${date}:${userId}`,
  streak: (userId: string) => `scanline:streak:${userId}`,
  leaderboard: (date: SlotKey) => `scanline:lb:${date}`,
  post: (date: SlotKey) => `scanline:post:${date}`,
};

const parse = <T>(raw: string | undefined): T | null => {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
};

const EMPTY_STREAK: StreakInfo = { current: 0, best: 0, lastDate: null };

export const liveStreak = (s: StreakInfo, today: SlotKey = currentSlot()): StreakInfo => (s.lastDate && s.lastDate >= addSlots(today, -1) ? s : { ...s, current: 0 });

export const nextStreak = (prev: StreakInfo, date: SlotKey): StreakInfo => {
  if (prev.lastDate && date <= prev.lastDate) return prev;
  const current = prev.lastDate === addSlots(date, -1) ? prev.current + 1 : 1;
  return { current, best: Math.max(prev.best, current), lastDate: date };
};

export const readStreak = async (store: Store, userId: string | null): Promise<StreakInfo> =>
  userId ? liveStreak(parse<StreakInfo>(await store.get(keys.streak(userId))) ?? EMPTY_STREAK) : EMPTY_STREAK;

export const readPlay = async (store: Store, date: SlotKey, userId: string | null): Promise<PlayRecord | null> =>
  userId ? parse<PlayRecord>(await store.get(keys.play(date, userId))) : null;

export const leaderboard = async (store: Store, date: SlotKey, n = 10): Promise<LeaderboardEntry[]> =>
  (await store.zTop(keys.leaderboard(date), n)).map((e, i) => ({ rank: i + 1, username: e.member, score: e.score }));

export const buildShift = async (store: Store, date: SlotKey, userId: string | null, username: string | null): Promise<ShiftResponse> => {
  const shift = generateShift(date);
  const [progress, streak, lb, players] = await Promise.all([readPlay(store, date, userId), readStreak(store, userId), leaderboard(store, date), store.zCard(keys.leaderboard(date))]);
  return { type: 'shift', date, number: shift.number, username, trays: shift.trays.map(publicTray), progress, streak, leaderboard: lb, players };
};

/* ───────── grading ───────── */

const ALLOWED_WHY: Record<RuleId, string> = {
  1: 'allowed: 100 ml or less, or empty',
  2: 'allowed: no metal blade over 6 cm',
  3: 'allowed: small, non-pressurized or purged',
  4: 'allowed: battery installed / under 8 cells, or tool ≤ 17 cm',
};

const reveal = (p: PlacedItem): RevealItem => ({
  uid: p.uid,
  name: p.def.name,
  reason: p.def.reason ?? (p.def.decoy ? `${p.def.name}: ${ALLOWED_WHY[p.def.decoy]}` : `${p.def.name}: allowed`),
});

const list = (xs: RevealItem[]): string => xs.map((x) => x.name).join(', ');

export const gradeTray = (tray: CanonTray, action: TrayAction, confiscated: readonly string[]): TrayResult => {
  const contra = tray.items.filter((p) => p.def.rule !== null);
  const tagged = new Set(confiscated);
  const contraband = contra.map(reveal);
  let status: TrayStatus;
  let explanation: string;
  let missed: RevealItem[] = [];
  let falseC: RevealItem[] = [];
  if (action === 'clear') {
    missed = contraband;
    if (contra.length) {
      status = 'breach';
      explanation = `Security breach: you cleared a tray carrying ${list(contraband)}.`;
    } else {
      status = 'perfect';
      explanation = 'Clean tray, cleared without delay.';
    }
  } else {
    missed = contra.filter((p) => !tagged.has(p.uid)).map(reveal);
    falseC = tray.items.filter((p) => p.def.rule === null && tagged.has(p.uid)).map(reveal);
    if (missed.length) {
      status = 'breach';
      explanation = `Security breach: ${list(missed)} went through the search.`;
    } else if (!contra.length) {
      status = 'warning';
      explanation = falseC.length ? `False alarm: the tray was clean and you confiscated ${list(falseC)}.` : 'False alarm: this tray was clean.';
    } else if (falseC.length) {
      status = 'warning';
      explanation = `Caught the contraband, but ${list(falseC)} ${falseC.length > 1 ? 'were' : 'was'} allowed.`;
    } else {
      status = 'perfect';
      explanation = `Clean catch: ${list(contraband)}.`;
    }
  }
  return {
    index: tray.index,
    action,
    status,
    explanation,
    confiscated: tray.items.filter((p) => tagged.has(p.uid)).map((p) => p.uid),
    contraband,
    missedItems: missed,
    falseConfiscations: falseC,
  };
};

export const scoreOf = (results: readonly TrayResult[]): number => results.reduce((s, r) => s + STATUS_POINTS[r.status], 0);

export type DecideOutcome = { ok: true; res: DecideResponse } | { ok: false; status: number; message: string };

const sanitizeIds = (raw: unknown, tray: CanonTray): string[] | null => {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw) || raw.length > 20) return null;
  const valid = new Set(tray.items.map((p) => p.uid));
  const out = new Set<string>();
  for (const v of raw as unknown[]) {
    if (typeof v !== 'string' || !valid.has(v)) return null;
    out.add(v);
  }
  return [...out];
};

/**
 * Grade one tray. Logged-in players must go in order and cannot re-decide; guests (userId null)
 * are graded statelessly.
 */
export const applyDecision = async (
  store: Store,
  date: SlotKey,
  userId: string | null,
  username: string | null,
  rawIndex: unknown,
  rawAction: unknown,
  rawIds: unknown,
): Promise<DecideOutcome> => {
  const shift = generateShift(date);
  if (typeof rawIndex !== 'number' || !Number.isInteger(rawIndex) || rawIndex < 0 || rawIndex >= TRAYS_PER_SHIFT) return { ok: false, status: 400, message: 'Unknown tray.' };
  if (rawAction !== 'clear' && rawAction !== 'search') return { ok: false, status: 400, message: 'Unknown action.' };
  const tray = shift.trays[rawIndex]!;
  const ids = rawAction === 'clear' ? [] : sanitizeIds(rawIds, tray);
  if (!ids) return { ok: false, status: 400, message: 'Those items are not in this tray.' };

  const prev: PlayRecord = (await readPlay(store, date, userId)) ?? { date, results: [], score: null, completedAt: null, rank: null, shared: false };
  if (userId) {
    if (prev.results.some((r) => r.index === rawIndex)) return { ok: false, status: 409, message: 'You already screened this tray.' };
    if (rawIndex !== prev.results.length) return { ok: false, status: 409, message: 'Screen the trays in order.' };
  }
  const result = gradeTray(tray, rawAction, ids);
  const record: PlayRecord = { ...prev, results: [...prev.results, result] };
  let final: FinalSummary | null = null;
  if (userId && username && record.results.length === TRAYS_PER_SHIFT) {
    const score = scoreOf(record.results);
    record.score = score;
    record.completedAt = Date.now();
    await store.zAdd(keys.leaderboard(date), username, score);
    const r = await store.zRevRank(keys.leaderboard(date), username);
    const rank = r === undefined ? null : r + 1;
    const raw = parse<StreakInfo>(await store.get(keys.streak(userId))) ?? EMPTY_STREAK;
    const ns = nextStreak(raw, date);
    await store.set(keys.streak(userId), JSON.stringify(ns));
    const streak = liveStreak(ns);
    record.rank = rank;
    final = { score, streak, rank, leaderboard: await leaderboard(store, date), players: await store.zCard(keys.leaderboard(date)) };
  }
  if (userId) await store.set(keys.play(date, userId), JSON.stringify(record));
  return {
    ok: true,
    res: {
      type: 'decide',
      status: result.status,
      explanation: result.explanation,
      missedItems: result.missedItems,
      falseConfiscations: result.falseConfiscations,
      result,
      record: userId ? record : null,
      final,
    },
  };
};

/** Spoiler-free shift report for the comment thread. */
export const shareText = (date: SlotKey, results: readonly TrayResult[], streak: number): string => {
  const row = [...results].sort((a, b) => a.index - b.index).map((r) => STATUS_EMOJI[r.status]).join('');
  return `Clearance #${shiftNumber(date)} — Score: ${scoreOf(results)}/100 | ${row} | 🔥 Streak: ${streak}`;
};

/** In-memory Store for the local harness and tests. */
export const memoryStore = (): Store => {
  const kv = new Map<string, string>();
  const z = new Map<string, Map<string, number>>();
  const sorted = (key: string) => [...(z.get(key) ?? new Map<string, number>())].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  return {
    get: async (k) => kv.get(k),
    set: async (k, v) => void kv.set(k, v),
    zAdd: async (k, m, s) => {
      if (!z.has(k)) z.set(k, new Map());
      z.get(k)!.set(m, s);
    },
    zRevRank: async (k, m) => {
      const i = sorted(k).findIndex(([mm]) => mm === m);
      return i < 0 ? undefined : i;
    },
    zTop: async (k, n) => sorted(k).slice(0, n).map(([member, score]) => ({ member, score })),
    zCard: async (k) => z.get(k)?.size ?? 0,
  };
};
