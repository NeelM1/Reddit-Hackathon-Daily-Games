/**
 * Game service over a small Store interface. The Devvit server backs it with Reddit's
 * Redis; the local harness backs it with memory. Users are Reddit user ids (t2_...).
 *
 * Each post is one numbered Blotch (#1, #2, ...) with its own squiggles, entries, ballots
 * and ranking. A Blotch is open for OPEN_MS after it's posted, then its results are final.
 * Keys use the plain number, so Blotch #1's data from the date-based version still reads.
 */
import {
  BOARD, INK_LIMIT, OPEN_MS, TITLE_MAX, inkUsed, isOpen, points, score, type BlotchMeta, type Placement, type Stroke,
} from './game';

export interface Store {
  get(key: string): Promise<string | undefined>;
  set(key: string, value: string, ttlSeconds?: number): Promise<void>;
  del(key: string): Promise<void>;
  zAdd(key: string, member: string, score: number): Promise<void>;
  zIncrBy(key: string, member: string, by: number): Promise<number>;
  zScore(key: string, member: string): Promise<number | undefined>;
  zRem(key: string, member: string): Promise<void>;
  /** Members by rank; ascending score unless `rev`. `stop` is inclusive, -1 = last. */
  zRange(key: string, start: number, stop: number, rev?: boolean): Promise<{ member: string; score: number }[]>;
  /** 0 = highest score. */
  zRevRank(key: string, member: string): Promise<number | undefined>;
  zCard(key: string): Promise<number>;
  hSet(key: string, field: string, value: string): Promise<void>;
  hGetAll(key: string): Promise<Record<string, string>>;
}

export type Drawing = {
  id: string;
  /** Blotch number. Drawings from the date-based version have `day` instead (day 1 = #1). */
  num?: number;
  day?: number;
  /** Set on the short-lived "extra game" drawings; those aren't part of any numbered Blotch. */
  n?: number;
  userId: string;
  username: string | null;
  title: string;
  placements: Placement[];
  strokes: Stroke[];
  created: number;
};

export type PublicDrawing = { id: string; num: number; title: string; placements: Placement[]; strokes: Stroke[]; username?: string | null };

type Reply = [number, unknown];

const BALLOT_SIZE = 3;
const HIDE_AT_FLAGS = 3;
const BALLOT_TTL = 60 * 60 * 24;

export const keys = {
  /** Highest Blotch number posted so far. */
  latest: 'blotch:latest',
  meta: (num: number) => `blotch:meta:${num}`,
  post: (num: number) => `blotch:post:${num}`,
  drawing: (id: string) => `blotch:drawing:${id}`,
  /** id -> times shown on a ballot (also the vote pool). */
  pool: (num: number) => `blotch:pool:${num}`,
  wins: (num: number) => `blotch:wins:${num}`,
  /** id -> smoothed pick rate, for ranking. */
  rank: (num: number) => `blotch:rank:${num}`,
  flags: (id: string) => `blotch:flags:${id}`,
  entry: (num: number, user: string) => `blotch:entry:${num}:${user}`,
  /** id -> Blotch number. */
  mine: (user: string) => `blotch:mine:${user}`,
  seen: (num: number, user: string) => `blotch:seen:${num}:${user}`,
  ballot: (id: string) => `blotch:ballot:${id}`,
  votes: (num: number, user: string) => `blotch:votes:${num}:${user}`,
  /** Highest Blotch number whose result the user has dismissed. */
  resultSeen: (user: string) => `blotch:resultseen:${user}`,
  shared: (num: number, user: string) => `blotch:shared:${num}:${user}`,
};

const parse = <T>(raw: string | undefined): T | null => {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
};

const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

/** The Blotch a drawing belongs to, or null for leftovers that aren't part of one. */
export const numOf = (d: Drawing): number | null => (d.n ? null : (d.num ?? d.day ?? null));

export const toPublic = (d: Drawing, withName = false): PublicDrawing => ({
  id: d.id,
  num: numOf(d) ?? 0,
  title: d.title,
  placements: d.placements,
  strokes: d.strokes,
  ...(withName ? { username: d.username } : {}),
});

export const readDrawing = async (store: Store, id: string) => parse<Drawing>(await store.get(keys.drawing(id)));
export const readMeta = async (store: Store, num: number) => parse<BlotchMeta>(await store.get(keys.meta(num)));
export const latestNum = async (store: Store) => Number((await store.get(keys.latest)) ?? 0);

/** Records a new Blotch number (the caller makes its post). */
export async function registerBlotch(store: Store, num: number, created = Date.now(), closes = created + OPEN_MS): Promise<BlotchMeta> {
  const meta: BlotchMeta = { num, created, closes };
  await store.set(keys.meta(num), JSON.stringify(meta));
  if (num > (await latestNum(store))) await store.set(keys.latest, String(num));
  return meta;
}

/** All Blotches still open, newest first. */
export async function openBlotches(store: Store, now = Date.now()): Promise<BlotchMeta[]> {
  const out: BlotchMeta[] = [];
  for (let num = await latestNum(store); num >= 1; num--) {
    const m = await readMeta(store, num);
    if (!m) continue;
    if (isOpen(m, now)) out.push(m);
    else if (out.length || num < (await latestNum(store)) - 10) break;
  }
  return out;
}

/** Newest Blotch whose voting has ended. */
export async function lastClosed(store: Store, now = Date.now()): Promise<number | null> {
  for (let num = await latestNum(store); num >= 1; num--) {
    const m = await readMeta(store, num);
    if (m && !isOpen(m, now)) return num;
  }
  return null;
}

const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

function checkDrawing(placements: unknown, strokes: unknown): string | null {
  if (!Array.isArray(placements) || placements.length !== 3) return 'placements';
  for (const p of placements as Placement[]) {
    if (!p || !finite(p.x) || !finite(p.y) || !finite(p.rot)) return 'placements';
    if (p.x < 0 || p.y < 0 || p.x > BOARD || p.y > BOARD) return 'placements';
  }
  if (!Array.isArray(strokes) || strokes.length > 2000) return 'strokes';
  let pts = 0;
  for (const s of strokes as unknown[]) {
    if (!Array.isArray(s) || s.length < 2 || s.length % 2) return 'strokes';
    if (!s.every((n) => Number.isInteger(n) && n >= 0 && n <= BOARD)) return 'strokes';
    pts += s.length;
  }
  if (pts > 60000) return 'strokes';
  if (inkUsed(strokes as Stroke[]) > INK_LIMIT * 1.01) return 'ink';
  return null;
}

/* ───────── state ───────── */

export type Result = { num: number; rank: number; of: number; wins: number; shown: number; points: number; drawing: PublicDrawing };

async function resultFor(store: Store, d: Drawing): Promise<Result | null> {
  const num = numOf(d);
  if (num === null) return null;
  const r = await store.zRevRank(keys.rank(num), d.id);
  if (r === undefined) return null;
  const [of, wins, shown] = await Promise.all([store.zCard(keys.rank(num)), store.zScore(keys.wins(num), d.id), store.zScore(keys.pool(num), d.id)]);
  return { num, rank: r + 1, of, wins: wins ?? 0, shown: shown ?? 0, points: points(wins ?? 0, shown ?? 0), drawing: toPublic(d) };
}

export async function state(store: Store, userId: string | null, username: string | null, num: number) {
  const meta = await readMeta(store, num);
  const open = isOpen(meta);
  const players = await store.zCard(keys.pool(num));
  const base = { num, open, closes: meta?.closes ?? null, players };
  if (!userId) return [200, { ...base, loggedIn: false, username: null, entry: null, votes: 0, shared: false, result: null }] as Reply;
  const entryId = await store.get(keys.entry(num, userId));
  const entry = entryId ? await readDrawing(store, entryId) : null;
  // Newest finished entry whose result the user hasn't dismissed yet.
  let result: Result | null = null;
  const seen = Number((await store.get(keys.resultSeen(userId))) ?? 0);
  for (const m of await store.zRange(keys.mine(userId), 0, 9, true)) {
    if (m.score <= seen || isOpen(await readMeta(store, m.score))) continue;
    const d = await readDrawing(store, m.member);
    result = d ? await resultFor(store, d) : null;
    if (result) break;
  }
  const [votes, shared] = await Promise.all([store.get(keys.votes(num, userId)), store.get(keys.shared(num, userId))]);
  return [200, { ...base, loggedIn: true, username, entry: entry ? toPublic(entry) : null, votes: Number(votes ?? 0), shared: !!shared, result }] as Reply;
}

export async function markResultSeen(store: Store, userId: string | null, num: unknown): Promise<Reply> {
  if (!userId) return [401, { error: 'Log in first.' }];
  if (!Number.isInteger(num)) return [400, { error: 'Bad number' }];
  const prev = Number((await store.get(keys.resultSeen(userId))) ?? 0);
  await store.set(keys.resultSeen(userId), String(Math.max(prev, num as number)));
  return [200, { ok: true }];
}

/* ───────── submit ───────── */

export async function submit(store: Store, userId: string | null, username: string | null, num: number, body: Record<string, unknown>): Promise<Reply> {
  if (!userId) return [401, { error: 'Log in to Reddit to enter your picture.' }];
  if (!isOpen(await readMeta(store, num)) || body.num !== num) return [409, { error: `Blotch #${num} has closed. Head to the newest Blotch post.` }];
  if (await store.get(keys.entry(num, userId))) return [409, { error: `You already entered Blotch #${num}.` }];
  const bad = checkDrawing(body.placements, body.strokes);
  if (bad) return [400, { error: `That drawing didn't look right (${bad}).` }];
  const title = String(body.title ?? '').replace(/\s+/g, ' ').trim().slice(0, TITLE_MAX);
  const d: Drawing = {
    id: newId(),
    num,
    userId,
    username,
    title,
    created: Date.now(),
    placements: (body.placements as Placement[]).map((p) => ({ x: +p.x.toFixed(1), y: +p.y.toFixed(1), rot: +p.rot.toFixed(4) })),
    strokes: body.strokes as Stroke[],
  };
  await store.set(keys.drawing(d.id), JSON.stringify(d));
  await store.set(keys.entry(num, userId), d.id);
  await store.zAdd(keys.pool(num), d.id, 0);
  await store.zAdd(keys.wins(num), d.id, 0);
  await store.zAdd(keys.rank(num), d.id, score(0, 0));
  await store.zAdd(keys.mine(userId), d.id, num);
  return [200, { drawing: toPublic(d) }];
}

/* ───────── ballots ───────── */

export async function ballot(store: Store, userId: string | null, num: number): Promise<Reply> {
  if (!userId) return [401, { error: 'Log in to Reddit to vote.' }];
  const [own, seenMap, total, meta] = await Promise.all([store.get(keys.entry(num, userId)), store.hGetAll(keys.seen(num, userId)), store.zCard(keys.pool(num)), readMeta(store, num)]);
  const others = total - (own ? 1 : 0);
  const empty: Reply = [200, { ballotId: null, seen: Object.keys(seenMap).length, total: others, closed: !isOpen(meta) }];
  if (!isOpen(meta)) return empty;
  // Least-shown first, so every drawing gets its fair share of ballots.
  const lowest = (await store.zRange(keys.pool(num), 0, 299)).map((m) => m.member).filter((id) => id !== own);
  const fresh = lowest.filter((id) => !seenMap[id]);
  if (others < BALLOT_SIZE || fresh.length === 0) return empty;
  const pick = fresh.slice(0, 9).sort(() => Math.random() - 0.5).slice(0, BALLOT_SIZE);
  if (pick.length < BALLOT_SIZE) {
    const rest = lowest.filter((id) => !pick.includes(id) && seenMap[id] !== 'flag').sort(() => Math.random() - 0.5);
    pick.push(...rest.slice(0, BALLOT_SIZE - pick.length));
  }
  if (pick.length < BALLOT_SIZE) return empty;
  const drawings = (await Promise.all(pick.map((id) => readDrawing(store, id)))).filter((d): d is Drawing => !!d);
  if (drawings.length < BALLOT_SIZE) return empty;
  drawings.sort(() => Math.random() - 0.5);
  const ballotId = newId();
  await store.set(keys.ballot(ballotId), JSON.stringify({ userId, num, ids: drawings.map((d) => d.id) }), BALLOT_TTL);
  return [200, { ballotId, drawings: drawings.map((d) => toPublic(d)) }];
}

export async function vote(store: Store, userId: string | null, body: Record<string, unknown>): Promise<Reply> {
  if (!userId) return [401, { error: 'Log in to Reddit to vote.' }];
  const ballotId = String(body.ballotId ?? '');
  const b = parse<{ userId: string; num: number; ids: string[] }>(await store.get(keys.ballot(ballotId)));
  if (!b || typeof b.num !== 'number' || b.userId !== userId) return [400, { error: 'That ballot expired. Here is a fresh one.' }];
  if (typeof body.winnerId !== 'string' || !b.ids.includes(body.winnerId)) return [400, { error: 'Bad pick' }];
  await store.del(keys.ballot(ballotId));
  const num = b.num;
  if (isOpen(await readMeta(store, num))) {
    for (const id of b.ids) {
      if ((await store.zScore(keys.pool(num), id)) === undefined) continue; // hidden since
      const shown = await store.zIncrBy(keys.pool(num), id, 1);
      const wins = id === body.winnerId ? await store.zIncrBy(keys.wins(num), id, 1) : ((await store.zScore(keys.wins(num), id)) ?? 0);
      await store.zAdd(keys.rank(num), id, score(wins, shown));
    }
  }
  for (const id of b.ids) await store.hSet(keys.seen(num, userId), id, '1');
  const votes = Number((await store.get(keys.votes(num, userId))) ?? 0) + 1;
  await store.set(keys.votes(num, userId), String(votes));
  return [200, { ok: true, votes }];
}

export async function flag(store: Store, userId: string | null, body: Record<string, unknown>): Promise<Reply> {
  if (!userId) return [401, { error: 'Log in to report.' }];
  const id = String(body.drawingId ?? '');
  const d = await readDrawing(store, id);
  const num = d ? numOf(d) : null;
  if (!d || num === null) return [404, { error: 'Not found' }];
  const reason = ['rude', 'hate', 'personal', 'spam'].includes(String(body.reason)) ? String(body.reason) : 'other';
  await store.hSet(keys.flags(id), userId, reason);
  await store.hSet(keys.seen(num, userId), id, 'flag');
  const count = Object.keys(await store.hGetAll(keys.flags(id))).length;
  if (count >= HIDE_AT_FLAGS) {
    await store.zRem(keys.pool(num), id);
    await store.zRem(keys.rank(num), id);
  }
  return [200, { ok: true }];
}

/* ───────── results, galleries ───────── */

export async function top(store: Store, num: number, n = 50): Promise<Reply> {
  const meta = Number.isInteger(num) && num >= 1 ? await readMeta(store, num) : null;
  if (!meta || isOpen(meta)) return [400, { error: "That Blotch isn't over yet." }];
  const ranked = await store.zRange(keys.rank(num), 0, n - 1, true);
  const out = [];
  for (const [i, m] of ranked.entries()) {
    const d = await readDrawing(store, m.member);
    if (!d) continue;
    const [wins, shown] = await Promise.all([store.zScore(keys.wins(num), d.id), store.zScore(keys.pool(num), d.id)]);
    out.push({ ...toPublic(d, true), rank: i + 1, wins: wins ?? 0, points: points(wins ?? 0, shown ?? 0) });
  }
  return [200, { num, drawings: out }];
}

export async function mine(store: Store, userId: string | null): Promise<Reply> {
  if (!userId) return [401, { error: 'Log in to see your gallery.' }];
  const list = await store.zRange(keys.mine(userId), 0, 59, true);
  const out = [];
  for (const m of list) {
    const d = await readDrawing(store, m.member);
    if (!d || numOf(d) === null) continue;
    const closed = !isOpen(await readMeta(store, numOf(d)!));
    const r = closed ? await resultFor(store, d) : null;
    out.push({ ...toPublic(d), result: r ? { rank: r.rank, of: r.of, wins: r.wins, shown: r.shown, points: r.points } : null });
  }
  return [200, { drawings: out }];
}

/** Validates the share image the client rendered: a PNG data URL of the expected size. */
export function checkShareImage(image: unknown): string | null {
  if (typeof image !== 'string' || !image.startsWith('data:image/png;base64,')) return 'Bad image';
  if (image.length > 4_000_000) return 'Image too big';
  const head = Buffer.from(image.slice(22, 22 + 44), 'base64');
  if (head.length < 24 || head.toString('latin1', 12, 16) !== 'IHDR') return 'Bad image';
  const w = head.readUInt32BE(16), h = head.readUInt32BE(20);
  return w === 1080 && h === 1230 ? null : 'Bad image size';
}

export const shareTitle = (d: Drawing | PublicDrawing) => `"${d.title || 'Untitled'}"`;
