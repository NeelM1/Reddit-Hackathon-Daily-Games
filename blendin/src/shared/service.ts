/**
 * Game service over a small Store interface. The Devvit server backs it with Reddit's Redis;
 * the local harness backs it with memory. Users are Reddit user ids (t2_...).
 *
 * Flow per scene: hide once, then work through ballots of three other players' hides, one
 * minute each. Each hide is ranked by how rarely it was found.
 */
import { PUMP_MS, shotHits, type PoseId } from './figure';
import {
  BALLOT_SIZE, FIND_MS, FLAG_LIMIT, OPEN_MS, checkHide, hiddenness, isNum, isOpen, sceneFor,
  type Hide, type HideStats, type HideView, type SceneMeta, type Shot,
} from './game';
import type { Avatar } from './avatar';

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
  hIncrBy(key: string, field: string, by: number): Promise<number>;
  hSet(key: string, field: string, value: string): Promise<void>;
  hGetAll(key: string): Promise<Record<string, string>>;
}

export const keys = {
  latest: 'blendin:latest',
  meta: (num: number) => `blendin:meta:${num}`,
  post: (num: number) => `blendin:post:${num}`,
  hide: (id: string) => `blendin:hide:${id}`,
  entry: (num: number, userId: string) => `blendin:entry:${num}:${userId}`,
  /** Hide id -> times dealt onto a ballot (low first, so new hides get seen). */
  pool: (num: number) => `blendin:pool:${num}`,
  stats: (id: string) => `blendin:stats2:${id}`,
  /** Hide id -> hiddenness (higher = found less). */
  rank: (num: number) => `blendin:rank:${num}`,
  ballot: (num: number, userId: string) => `blendin:ballot:${num}:${userId}`,
  /** Per user per scene: hide id -> JSON {started, found?: ms|null, done}. */
  tried: (num: number, userId: string) => `blendin:tried:${num}:${userId}`,
  find: (id: string) => `blendin:find:${id}`,
  flags: (id: string) => `blendin:flags:${id}`,
  shared: (num: number, userId: string) => `blendin:shared:${num}:${userId}`,
  avatar: (userId: string) => `blendin:avatar:${userId}`,
};

type Result = [number, unknown];
const rid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

/* ───────── scenes ───────── */

export async function latestNum(s: Store): Promise<number> {
  return Number((await s.get(keys.latest)) ?? 0);
}

export async function readMeta(s: Store, num: number): Promise<SceneMeta | null> {
  const raw = await s.get(keys.meta(num));
  return raw ? (JSON.parse(raw) as SceneMeta) : null;
}

export async function registerScene(s: Store, num: number, created = Date.now(), closes = created + OPEN_MS): Promise<SceneMeta> {
  const meta = { num, created, closes };
  await s.set(keys.meta(num), JSON.stringify(meta));
  if (num > (await latestNum(s))) await s.set(keys.latest, String(num));
  return meta;
}

/** Scenes still open, newest first (looks back a few numbers). */
export async function openScenes(s: Store): Promise<SceneMeta[]> {
  const latest = await latestNum(s);
  const out: SceneMeta[] = [];
  for (let n = latest; n >= Math.max(1, latest - 4); n--) {
    const m = await readMeta(s, n);
    if (m && isOpen(m)) out.push(m);
  }
  return out;
}

async function readHide(s: Store, id: string): Promise<Hide | null> {
  const raw = await s.get(keys.hide(id));
  return raw ? (JSON.parse(raw) as Hide) : null;
}

async function readStats(s: Store, id: string): Promise<HideStats> {
  const h = await s.hGetAll(keys.stats(id));
  const n = (k: string) => Number(h[k] ?? 0);
  return { attempts: n('attempts'), found: n('found'), timeSum: n('timeSum') };
}

const view = (h: Hide): HideView => {
  const { userId: _u, username: _n, ...rest } = h;
  return rest;
};

async function rerank(s: Store, h: Hide) {
  const st = await readStats(s, h.id);
  if (st.attempts) await s.zAdd(keys.rank(h.num), h.id, hiddenness(st));
}

/* ───────── avatars ───────── */

/**
 * The user's avatar body, cached for a day. `fetchAvatar` downloads and processes the
 * Snoovatar (server: reddit.getSnoovatarUrl + fetch); it returns null when there isn't one.
 */
export async function avatarFor(s: Store, userId: string | null, fetchAvatar: () => Promise<Avatar | null>): Promise<Avatar | null> {
  if (!userId) return null;
  const cached = await s.get(keys.avatar(userId));
  if (cached) return cached === 'none' ? null : (JSON.parse(cached) as Avatar);
  let av: Avatar | null = null;
  try {
    av = await fetchAvatar();
  } catch (e) {
    console.error('[avatar] fetch failed', e);
    return null; // don't cache failures: the domain may get approved later
  }
  await s.set(keys.avatar(userId), av ? JSON.stringify(av) : 'none', 24 * 3600);
  return av;
}

/* ───────── state ───────── */

async function ballotView(s: Store, userId: string, num: number) {
  const raw = await s.get(keys.ballot(num, userId));
  const ids: string[] = raw ? JSON.parse(raw) : [];
  const tried = await s.hGetAll(keys.tried(num, userId));
  const cards = [];
  for (const id of ids) {
    const t = tried[id] ? (JSON.parse(tried[id]!) as { found?: number | null; done?: boolean }) : null;
    if (t?.done) {
      const h = await readHide(s, id);
      cards.push({ id, status: t.found != null ? 'found' : 'escaped', found: t.found ?? null, username: h?.username ?? null, hide: h ? view(h) : null });
    } else {
      cards.push({ id, status: t ? 'skipped' : 'new' });
    }
  }
  return cards;
}

export async function state(s: Store, userId: string | null, username: string | null, num: number): Promise<Result> {
  const meta = (await readMeta(s, num)) ?? (num === 1 ? await registerScene(s, 1) : null);
  if (!meta) return [404, { error: `Scene #${num} doesn't exist yet.` }];
  let entry = null;
  let found = 0, tries = 0;
  if (userId) {
    const id = await s.get(keys.entry(num, userId));
    const h = id ? await readHide(s, id) : null;
    if (h) {
      const st = await readStats(s, h.id);
      const rank = await s.zRevRank(keys.rank(num), h.id);
      entry = { hide: view(h), stats: st, rank: st.attempts && rank !== undefined ? rank + 1 : null, of: await s.zCard(keys.rank(num)) };
    }
    for (const v of Object.values(await s.hGetAll(keys.tried(num, userId)))) {
      const t = JSON.parse(v) as { found?: number | null; done?: boolean };
      if (t.done) { tries++; if (t.found != null) found++; }
    }
  }
  return [200, {
    loggedIn: !!userId, username, num, scene: sceneFor(num),
    open: isOpen(meta), created: meta.created, closes: meta.closes,
    entry, players: await s.zCard(keys.pool(num)),
    finds: { tries, found },
  }];
}

/* ───────── hide ───────── */

export async function submit(s: Store, userId: string | null, username: string | null, num: number, b: Record<string, unknown>): Promise<Result> {
  if (!userId) return [401, { error: 'Log in to Reddit to hide in this scene.' }];
  const meta = await readMeta(s, num);
  if (!meta) return [404, { error: 'No such scene.' }];
  if (!isOpen(meta)) return [409, { error: 'This scene has closed. Hide in the newest one!' }];
  if (await s.get(keys.entry(num, userId))) return [409, { error: "You're already hiding in this scene." }];
  const bad = checkHide(b);
  if (bad) return [400, { error: bad }];
  const hide: Hide = {
    id: rid(), num, userId, username, kind: 'mannequin',
    pose: (b.pose as PoseId) ?? 'upright', x: b.x as number, y: b.y as number, size: b.size as number, rot: b.rot as number, flip: b.flip as boolean,
    paint: b.paint as string, metal: b.metal as number, rough: b.rough as number, created: Date.now(),
  };
  if (b.kind === 'snoo') {
    hide.kind = 'snoo';
    hide.yaw = b.yaw as number;
  }
  if (b.kind === 'avatar') {
    // The silhouette comes from the server's own copy of the avatar, never from the client.
    const cached = await s.get(keys.avatar(userId));
    if (!cached || cached === 'none') return [409, { error: 'Your avatar expired. Reload and try again.' }];
    const av = JSON.parse(cached) as Avatar;
    hide.kind = 'avatar';
    hide.aspect = av.aspect;
    hide.mask = av.mask;
    hide.pose = 'upright';
  }
  await s.set(keys.hide(hide.id), JSON.stringify(hide));
  await s.set(keys.entry(num, userId), hide.id);
  await s.zAdd(keys.pool(num), hide.id, 0);
  return [200, { ok: true, id: hide.id }];
}

/* ───────── ballots and finds ───────── */

/**
 * The user's current three hides. A new three is dealt once every card on the current one has
 * been tried (or `fresh` is asked for after that). Least-dealt hides first; never your own.
 */
export async function ballot(s: Store, userId: string | null, num: number, fresh = false): Promise<Result> {
  const meta = await readMeta(s, num);
  if (!meta) return [404, { error: 'No such scene.' }];
  const open = isOpen(meta);
  if (userId && open && !(await s.get(keys.entry(num, userId)))) return [403, { error: 'Hide first, then you can hunt the others.' }];
  const deal = async (exclude: Set<string>) => {
    const cands = (await s.zRange(keys.pool(num), 0, 80)).map((m) => m.member).filter((id) => !exclude.has(id));
    const band = cands.slice(0, Math.max(BALLOT_SIZE * 3, 9));
    for (let i = band.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [band[i], band[j]] = [band[j]!, band[i]!];
    }
    return band.slice(0, BALLOT_SIZE);
  };
  if (!userId) {
    // Guests get a fresh practice three every time.
    const ids = await deal(new Set());
    return [200, { cards: ids.map((id) => ({ id, status: 'new' })), record: false }];
  }
  let cards = await ballotView(s, userId, num);
  const allDone = cards.length > 0 && cards.every((c) => c.status !== 'new');
  if (!cards.length || (allDone && fresh)) {
    const own = await s.get(keys.entry(num, userId));
    const tried = Object.keys(await s.hGetAll(keys.tried(num, userId)));
    const ids = await deal(new Set([...(own ? [own] : []), ...tried]));
    if (!ids.length) return [200, { cards, empty: true, record: open, more: false }];
    await s.set(keys.ballot(num, userId), JSON.stringify(ids));
    if (open) for (const id of ids) await s.zIncrBy(keys.pool(num), id, 1);
    cards = await ballotView(s, userId, num);
  }
  const own = await s.get(keys.entry(num, userId));
  const triedCount = Object.keys(await s.hGetAll(keys.tried(num, userId))).length;
  const remaining = (await s.zCard(keys.pool(num))) - (own ? 1 : 0) - triedCount;
  return [200, { cards, record: open, more: remaining > 0 }];
}

type Find = { id: string; userId: string | null; num: number; hideId: string; created: number; record: boolean; done: boolean };

/** Starts the one-minute attempt on a hide from your ballot. One attempt per hide. */
export async function startFind(s: Store, userId: string | null, num: number, b: Record<string, unknown>): Promise<Result> {
  const meta = await readMeta(s, num);
  if (!meta) return [404, { error: 'No such scene.' }];
  if (typeof b.id !== 'string') return [400, { error: 'Pick a hide.' }];
  const h = await readHide(s, b.id);
  if (!h || h.num !== num) return [404, { error: 'That hide is gone.' }];
  let record = false;
  if (userId) {
    const ids: string[] = JSON.parse((await s.get(keys.ballot(num, userId))) ?? '[]');
    if (!ids.includes(h.id)) return [403, { error: "That hide isn't on your list." }];
    const tried = await s.hGetAll(keys.tried(num, userId));
    if (tried[h.id]) return [409, { error: 'You already had your go at that one.' }];
    record = isOpen(meta) && h.userId !== userId;
  }
  const find: Find = { id: rid(), userId, num, hideId: h.id, created: Date.now(), record, done: false };
  await s.set(keys.find(find.id), JSON.stringify(find), 3600);
  if (userId) await setTried(s, num, userId, h.id, { started: find.created, done: false });
  return [200, { findId: find.id, hide: view(h), limit: FIND_MS, record }];
}

async function setTried(s: Store, num: number, userId: string, id: string, v: object) {
  await s.hSet(keys.tried(num, userId), id, JSON.stringify(v));
}

const cleanShots = (raw: unknown): Shot[] | null => {
  if (!Array.isArray(raw) || raw.length > 150) return null;
  const out: Shot[] = [];
  for (const v of raw) {
    const { x, y, t } = (v ?? {}) as Record<string, unknown>;
    if (![x, y, t].every((n) => typeof n === 'number' && Number.isFinite(n))) return null;
    out.push({ x: x as number, y: y as number, t: t as number });
  }
  for (let i = 1; i < out.length; i++) if (out[i]!.t - out[i - 1]!.t < PUMP_MS - 80) return null;
  if (out.some((sh) => sh.t < 0 || sh.t > FIND_MS + 1500)) return null;
  return out;
};

/** Scores an attempt from the shots fired. The server re-checks every pellet. */
export async function finishFind(s: Store, userId: string | null, b: Record<string, unknown>): Promise<Result> {
  const raw = typeof b.findId === 'string' ? await s.get(keys.find(b.findId)) : undefined;
  if (!raw) return [404, { error: 'That attempt expired.' }];
  const find = JSON.parse(raw) as Find;
  if (find.userId !== userId) return [403, { error: 'Not your attempt.' }];
  if (find.done) return [409, { error: 'Already scored.' }];
  const shots = cleanShots(b.shots);
  if (!shots) return [400, { error: 'Those shots look wrong.' }];
  const h = await readHide(s, find.hideId);
  if (!h) return [404, { error: 'That hide is gone.' }];
  let found: number | null = null;
  shots.forEach((sh, i) => {
    if (found === null && shotHits(h, sh.x, sh.y, i)) found = sh.t;
  });
  find.done = true;
  await s.set(keys.find(find.id), JSON.stringify(find), 3600);
  if (userId) await setTried(s, find.num, userId, h.id, { started: find.created, found, done: true });
  if (find.record) {
    await s.hIncrBy(keys.stats(h.id), 'attempts', 1);
    if (found !== null) {
      await s.hIncrBy(keys.stats(h.id), 'found', 1);
      await s.hIncrBy(keys.stats(h.id), 'timeSum', Math.round(Math.min(found, FIND_MS)));
    }
    await rerank(s, h);
  }
  const st = await readStats(s, h.id);
  return [200, { found, username: h.username, record: find.record, stats: st }];
}

export async function flag(s: Store, userId: string | null, b: Record<string, unknown>): Promise<Result> {
  if (!userId) return [401, { error: 'Log in to report.' }];
  if (typeof b.id !== 'string') return [400, { error: 'Nothing to report.' }];
  const h = await readHide(s, b.id);
  if (!h) return [404, { error: 'That hide is gone.' }];
  await s.zAdd(keys.flags(h.id), userId, Date.now());
  if ((await s.zCard(keys.flags(h.id))) >= FLAG_LIMIT) {
    await s.zRem(keys.pool(h.num), h.id);
    await s.zRem(keys.rank(h.num), h.id);
  }
  return [200, { ok: true }];
}

/* ───────── leaderboard ───────── */

export async function top(s: Store, num: number, limit = 10): Promise<Result> {
  if (!isNum(num)) return [400, { error: 'Bad scene.' }];
  const out = [];
  for (const { member, score } of await s.zRange(keys.rank(num), 0, limit - 1, true)) {
    const h = await readHide(s, member);
    if (!h) continue;
    out.push({ hide: view(h), username: h.username, stats: await readStats(s, h.id), score });
  }
  return [200, { num, ranked: out }];
}

export const checkShareImage = (img: unknown): string | null =>
  typeof img !== 'string' || !/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(img) ? 'Bad image.' : img.length > 4_500_000 ? 'Image too big.' : null;
