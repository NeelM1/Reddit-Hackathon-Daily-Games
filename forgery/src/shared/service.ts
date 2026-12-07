/**
 * Game service over a small Store interface. The Devvit server backs it with Reddit's Redis;
 * the local harness backs it with memory. Users are Reddit user ids (t2_...).
 *
 * Official cases are numbered (#1, #2, ...), one posted a day. Each has three flaws and five marks.
 * Community forgeries are made in the Forger's Workshop from a genuine template plus 1–2 alterations.
 * All judging happens here, so the client never learns where the flaws are until a case is over.
 */
import {
  caseInfo, dailyCase, isKind, judge, renderCase, revealFor, validFlaws, type ArtifactKind, type CaseDef,
} from './artifacts';

export interface Store {
  get(key: string): Promise<string | undefined>;
  set(key: string, value: string): Promise<void>;
  del(key: string): Promise<void>;
  incrBy(key: string, by: number): Promise<number>;
  zAdd(key: string, member: string, score: number): Promise<void>;
  zIncrBy(key: string, member: string, by: number): Promise<number>;
  zScore(key: string, member: string): Promise<number | undefined>;
  /** Members by rank; ascending score unless `rev`. `stop` is inclusive, -1 = last. */
  zRange(key: string, start: number, stop: number, rev?: boolean): Promise<{ member: string; score: number }[]>;
  /** 0 = highest score. */
  zRevRank(key: string, member: string): Promise<number | undefined>;
  zCard(key: string): Promise<number>;
  hSet(key: string, field: string, value: string): Promise<void>;
  hGet(key: string, field: string): Promise<string | undefined>;
  hIncrBy(key: string, field: string, by: number): Promise<number>;
  hGetAll(key: string): Promise<Record<string, string>>;
}

type Reply = [number, unknown];

export const DAILY_MARKS = 5;
export const FORGES_PER_DAY = 3;
export const TITLE_MAX = 48;
export const CATCHES_FOR_LICENCE = 3;

export const keys = {
  latest: 'forgery:latest',
  meta: (num: number) => `forgery:meta:${num}`,
  post: (num: number) => `forgery:post:${num}`,
  play: (num: number, user: string) => `forgery:play:${num}:${user}`,
  dayBoard: (num: number) => `forgery:lb:day:${num}`,
  detectives: 'forgery:lb:detective',
  forgers: 'forgery:lb:forger',
  names: 'forgery:names',
  stats: (num: number) => `forgery:stats:${num}`,
  streak: (user: string) => `forgery:streak:${user}`,
  licensed: (user: string) => `forgery:licensed:${user}`,
  caught: (user: string) => `forgery:caught:${user}`,
  forgery: (id: string) => `forgery:fake:${id}`,
  allFakes: 'forgery:fakes',
  userFakes: (user: string) => `forgery:fakes:${user}`,
  fakePlay: (id: string, user: string) => `forgery:fplay:${id}:${user}`,
  played: (user: string) => `forgery:played:${user}`,
  forgedToday: (day: string, user: string) => `forgery:forged:${day}:${user}`,
  fakePost: (id: string) => `forgery:fakepost:${id}`,
  postedToday: (day: string, user: string) => `forgery:posted:${day}:${user}`,
};

export type CaseMeta = { num: number; created: number };

export type Mark = { x: number; y: number; hit: string | null; cited?: boolean };
export type PlayState = { marks: Mark[]; found: string[]; done: boolean; score: number; started: number; finished?: number };

export type Fake = {
  id: string;
  author: string;
  authorName: string | null;
  kind: ArtifactKind;
  seed: number;
  flaws: string[];
  title: string;
  created: number;
  plays: number;
  fooled: number;
  caught: number;
};

const parse = <T>(raw: string | undefined): T | null => {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
};

const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export const utcDay = (t = Date.now()) => new Date(t).toISOString().slice(0, 10);

export const latestNum = async (store: Store) => Number((await store.get(keys.latest)) ?? 0);
export const readMeta = async (store: Store, num: number) => parse<CaseMeta>(await store.get(keys.meta(num)));
export const readFake = async (store: Store, id: string) => parse<Fake>(await store.get(keys.forgery(id)));

export async function registerCase(store: Store, num: number, created = Date.now()): Promise<CaseMeta> {
  const meta = { num, created };
  await store.set(keys.meta(num), JSON.stringify(meta));
  if (num > (await latestNum(store))) await store.set(keys.latest, String(num));
  return meta;
}

const rememberName = async (store: Store, userId: string, username: string | null) => {
  if (username) await store.hSet(keys.names, userId, username);
};

const emptyPlay = (): PlayState => ({ marks: [], found: [], done: false, score: 0, started: Date.now() });

/** Score: 100 per flaw found, 50 per correct rule citation; a full solve adds 50 per unused mark. */
export const dailyScore = (found: number, marksUsed: number, cited = 0, total = 3, marks = DAILY_MARKS) =>
  found * 100 + cited * 50 + (found === total ? (marks - marksUsed) * 50 : 0);
const citedCount = (p: PlayState) => p.marks.filter((m) => m.cited).length;
const citeOf = (body: Record<string, unknown>) => (typeof body.cite === 'string' ? body.cite.slice(0, 40) : null);

function caseView(c: CaseDef) {
  return {
    info: caseInfo(c),
    svg: { normal: renderCase(c, 'normal', 'n').svg, uv: renderCase(c, 'uv', 'u').svg },
    flawCount: c.flaws.length,
  };
}

/* ───────── daily case ───────── */

async function streakOf(store: Store, user: string) {
  return parse<{ last: number; count: number; best: number }>(await store.get(keys.streak(user))) ?? { last: 0, count: 0, best: 0 };
}

export async function getCase(store: Store, userId: string | null, username: string | null, num: number): Promise<Reply> {
  const meta = await readMeta(store, num);
  if (!meta) return [404, { error: `Case #${num} hasn't been opened yet.` }];
  const c = dailyCase(num);
  const play = userId ? (parse<PlayState>(await store.get(keys.play(num, userId))) ?? emptyPlay()) : emptyPlay();
  if (userId) await rememberName(store, userId, username);
  const stats = await store.hGetAll(keys.stats(num));
  return [
    200,
    {
      num,
      loggedIn: !!userId,
      username,
      marks: DAILY_MARKS,
      ...caseView(c),
      play: publicPlay(play),
      reveal: play.done ? revealPlay(c, play) : null,
      stats: { played: Number(stats.played ?? 0), solved: Number(stats.solved ?? 0) },
      streak: userId ? await streakOf(store, userId) : null,
      licensed: userId ? await isLicensed(store, userId) : false,
    },
  ];
}

const revealPlay = (c: CaseDef, play: PlayState) => revealFor(c).map((r) => ({ ...r, found: play.found.includes(r.id) }));

const publicPlay = (p: PlayState) => ({ marks: p.marks.map((m) => ({ x: m.x, y: m.y, hit: !!m.hit, cited: !!m.cited })), found: p.found.length, cited: citedCount(p), done: p.done, score: p.score });

const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

export async function markDaily(store: Store, userId: string | null, username: string | null, num: number, body: Record<string, unknown>): Promise<Reply> {
  if (!userId) return [401, { error: 'Log in to Reddit to inspect the case.' }];
  if (!(await readMeta(store, num))) return [404, { error: 'No such case.' }];
  const { x, y } = body;
  const c = dailyCase(num);
  const info = caseInfo(c);
  if (!finite(x) || !finite(y) || x < 0 || y < 0 || x > info.w || y > info.h) return [400, { error: 'Bad mark.' }];
  const key = keys.play(num, userId);
  const play = parse<PlayState>(await store.get(key)) ?? emptyPlay();
  if (play.done) return [409, { error: 'This case is closed for you.' }];
  if (play.marks.length === 0) await store.hIncrBy(keys.stats(num), 'played', 1);
  const hit = judge(c, x, y, play.found);
  const cited = !!hit && citeOf(body) === hit;
  play.marks.push({ x: Math.round(x), y: Math.round(y), hit, cited });
  if (hit) play.found.push(hit);
  if (play.found.length === c.flaws.length || play.marks.length >= DAILY_MARKS) {
    play.done = true;
    play.finished = Date.now();
    play.score = dailyScore(play.found.length, play.marks.length, citedCount(play), c.flaws.length);
    await finishDaily(store, userId, username, num, play, c.flaws.length);
  }
  await store.set(key, JSON.stringify(play));
  const out: Record<string, unknown> = { hit: !!hit, cited, play: publicPlay(play) };
  if (hit) out.region = revealFor(c).find((r) => r.id === hit)?.regions[0] ?? null;
  if (play.done) {
    out.reveal = revealPlay(c, play);
    out.streak = await streakOf(store, userId);
    out.licensed = await isLicensed(store, userId);
    out.rank = await dayRank(store, num, userId);
  }
  return [200, out];
}

async function finishDaily(store: Store, userId: string, username: string | null, num: number, play: PlayState, total: number) {
  await rememberName(store, userId, username);
  await store.zAdd(keys.dayBoard(num), userId, play.score);
  await store.zIncrBy(keys.detectives, userId, play.score);
  const solved = play.found.length === total;
  if (solved) {
    await store.hIncrBy(keys.stats(num), 'solved', 1);
    await store.set(keys.licensed(userId), '1');
  }
  await store.hIncrBy(keys.stats(num), `found${play.found.length}`, 1);
  const st = await streakOf(store, userId);
  if (st.last !== num) {
    const count = solved ? (st.last === num - 1 ? st.count + 1 : 1) : 0;
    await store.set(keys.streak(userId), JSON.stringify({ last: num, count, best: Math.max(st.best, count) }));
  }
}

async function dayRank(store: Store, num: number, userId: string) {
  const r = await store.zRevRank(keys.dayBoard(num), userId);
  return r === undefined ? null : { rank: r + 1, of: await store.zCard(keys.dayBoard(num)) };
}

export async function isLicensed(store: Store, userId: string) {
  if (await store.get(keys.licensed(userId))) return true;
  return Number((await store.get(keys.caught(userId))) ?? 0) >= CATCHES_FOR_LICENCE;
}

/* ───────── workshop ───────── */

export async function forge(store: Store, userId: string | null, username: string | null, body: Record<string, unknown>): Promise<Reply> {
  if (!userId) return [401, { error: 'Log in to Reddit to forge.' }];
  if (!(await isLicensed(store, userId))) return [403, { error: `Solve an official case (or catch ${CATCHES_FOR_LICENCE} community fakes) to earn your forger's licence.` }];
  const { kind, seed, flaws, title } = body;
  if (!isKind(kind)) return [400, { error: 'Pick a template.' }];
  if (!Number.isInteger(seed) || (seed as number) < 0 || (seed as number) > 0xffffffff) return [400, { error: 'Bad template.' }];
  const fl = validFlaws(kind, flaws, 1, 2);
  if (!fl) return [400, { error: 'Pick one or two alterations (not two of the same kind).' }];
  const t = typeof title === 'string' ? title.replace(/\s+/g, ' ').trim().slice(0, TITLE_MAX) : '';
  const day = utcDay();
  const dayKey = keys.forgedToday(day, userId);
  const count = Number((await store.get(dayKey)) ?? 0);
  if (count >= FORGES_PER_DAY) return [429, { error: `You've forged ${FORGES_PER_DAY} pieces today. The workshop reopens tomorrow (UTC).` }];
  const fake: Fake = { id: newId(), author: userId, authorName: username, kind, seed: seed as number, flaws: fl, title: t, created: Date.now(), plays: 0, fooled: 0, caught: 0 };
  await store.set(keys.forgery(fake.id), JSON.stringify(fake));
  await store.zAdd(keys.allFakes, fake.id, fake.created);
  await store.zAdd(keys.userFakes(userId), fake.id, fake.created);
  await store.set(dayKey, String(count + 1));
  await rememberName(store, userId, username);
  return [200, { id: fake.id, left: FORGES_PER_DAY - count - 1 }];
}

export async function myFakes(store: Store, userId: string | null): Promise<Reply> {
  if (!userId) return [200, { fakes: [], forgedToday: 0, left: 0 }];
  const out = [];
  for (const m of await store.zRange(keys.userFakes(userId), 0, 29, true)) {
    const f = await readFake(store, m.member);
    if (f) out.push({ id: f.id, kind: f.kind, seed: f.seed, flaws: f.flaws, title: f.title, created: f.created, plays: f.plays, fooled: f.fooled, caught: f.caught, posted: !!(await store.get(keys.fakePost(f.id))) });
  }
  const forged = Number((await store.get(keys.forgedToday(utcDay(), userId))) ?? 0);
  return [200, { fakes: out, forgedToday: forged, left: Math.max(0, FORGES_PER_DAY - forged), licensed: await isLicensed(store, userId) }];
}

/* ───────── community fakes ───────── */

const fakeMarks = (f: Fake) => f.flaws.length + 2;
const fakeCase = (f: Fake): CaseDef => ({ kind: f.kind, seed: f.seed, flaws: f.flaws });

export async function nextFake(store: Store, userId: string | null, skip: string[] = []): Promise<Reply> {
  const recent = await store.zRange(keys.allFakes, 0, 299, true);
  const pool: Fake[] = [];
  for (const m of recent) {
    if (skip.includes(m.member)) continue;
    if (userId && (await store.zScore(keys.played(userId), m.member)) !== undefined) continue;
    const f = await readFake(store, m.member);
    if (!f || f.author === userId) continue;
    pool.push(f);
    if (pool.length >= 40) break;
  }
  if (!pool.length) return [200, { id: null }];
  // Favour fakes that few people have looked at yet.
  pool.sort((a, b) => a.plays - b.plays || b.created - a.created);
  const top = pool.slice(0, Math.min(8, pool.length));
  return [200, { id: top[Math.floor(Math.random() * top.length)]!.id }];
}

export async function getFake(store: Store, userId: string | null, id: string): Promise<Reply> {
  const f = await readFake(store, id);
  if (!f) return [404, { error: 'That forgery has gone missing.' }];
  const c = fakeCase(f);
  const own = f.author === userId;
  const play = userId ? (parse<PlayState>(await store.get(keys.fakePlay(id, userId))) ?? emptyPlay()) : emptyPlay();
  return [
    200,
    {
      id,
      own,
      loggedIn: !!userId,
      forger: f.authorName,
      title: f.title,
      marks: fakeMarks(f),
      ...caseView(c),
      play: publicPlay(play),
      reveal: play.done || own ? revealPlay(c, play) : null,
      stats: { plays: f.plays, fooled: f.fooled, caught: f.caught },
    },
  ];
}

export async function markFake(store: Store, userId: string | null, username: string | null, id: string, body: Record<string, unknown>): Promise<Reply> {
  if (!userId) return [401, { error: 'Log in to Reddit to inspect forgeries.' }];
  const f = await readFake(store, id);
  if (!f) return [404, { error: 'That forgery has gone missing.' }];
  if (f.author === userId) return [403, { error: "You can't inspect your own forgery." }];
  const c = fakeCase(f);
  const info = caseInfo(c);
  const { x, y } = body;
  if (!finite(x) || !finite(y) || x < 0 || y < 0 || x > info.w || y > info.h) return [400, { error: 'Bad mark.' }];
  const key = keys.fakePlay(id, userId);
  const play = parse<PlayState>(await store.get(key)) ?? emptyPlay();
  if (play.done) return [409, { error: "You've already ruled on this one." }];
  if (!play.marks.length) await store.zAdd(keys.played(userId), id, Date.now());
  const hit = judge(c, x, y, play.found);
  const cited = !!hit && citeOf(body) === hit;
  play.marks.push({ x: Math.round(x), y: Math.round(y), hit, cited });
  if (hit) play.found.push(hit);
  const marks = fakeMarks(f);
  const out: Record<string, unknown> = { hit: !!hit, cited };
  if (hit) out.region = revealFor(c).find((r) => r.id === hit)?.regions[0] ?? null;
  if (play.found.length === f.flaws.length || play.marks.length >= marks) {
    play.done = true;
    play.finished = Date.now();
    const caught = play.found.length === f.flaws.length;
    play.score = caught ? 50 * f.flaws.length + citedCount(play) * 25 + (marks - play.marks.length) * 25 : 0;
    await rememberName(store, userId, username);
    // Re-read so concurrent plays don't overwrite each other's counters too badly.
    const fresh = (await readFake(store, id)) ?? f;
    fresh.plays += 1;
    if (caught) {
      fresh.caught += 1;
      await store.zIncrBy(keys.detectives, userId, play.score);
      await store.incrBy(keys.caught(userId), 1);
    } else {
      fresh.fooled += 1;
      await store.zIncrBy(keys.forgers, f.author, 1);
    }
    await store.set(keys.forgery(id), JSON.stringify(fresh));
    out.reveal = revealPlay(c, play);
    out.caught = caught;
    out.stats = { plays: fresh.plays, fooled: fresh.fooled, caught: fresh.caught };
    out.licensed = await isLicensed(store, userId);
  }
  await store.set(key, JSON.stringify(play));
  out.play = publicPlay(play);
  return [200, out];
}

/* ───────── leaderboards ───────── */

export async function boards(store: Store, userId: string | null, num: number): Promise<Reply> {
  const names = async (rows: { member: string; score: number }[]) => {
    const out = [];
    for (const r of rows) out.push({ name: (await store.hGet(keys.names, r.member)) ?? 'anonymous', score: r.score, me: r.member === userId });
    return out;
  };
  const mine = async (key: string) => {
    if (!userId) return null;
    const r = await store.zRevRank(key, userId);
    return r === undefined ? null : { rank: r + 1, score: (await store.zScore(key, userId)) ?? 0 };
  };
  return [
    200,
    {
      num,
      today: await names(await store.zRange(keys.dayBoard(num), 0, 9, true)),
      detectives: await names(await store.zRange(keys.detectives, 0, 9, true)),
      forgers: await names(await store.zRange(keys.forgers, 0, 9, true)),
      me: { today: await mine(keys.dayBoard(num)), detectives: await mine(keys.detectives), forgers: await mine(keys.forgers) },
    },
  ];
}

/** Share line for the comments, e.g. "Forgery #12 · 3/3 flaws in 4 marks · 350 pts". */
export function shareText(num: number, play: PlayState, total = 3) {
  const marks = play.marks.map((m) => (m.cited ? '🟩' : m.hit ? '🟨' : '🟥')).join('');
  return `Forgery #${num} · ${play.found.length}/${total} flaws · ${marks} · ${play.score} pts`;
}

export async function readPlay(store: Store, num: number, userId: string) {
  return parse<PlayState>(await store.get(keys.play(num, userId)));
}
