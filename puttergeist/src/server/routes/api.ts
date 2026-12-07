import { Hono, type Context } from 'hono';
import { context, reddit } from '@devvit/web/server';
import { dayNumber, utcDayKey, type DayKey } from '../../shared/date';
import { buildCourse, builderPar, generateCourse, validateSpec, type Course } from '../../shared/course';
import { scoreOf, simulateRound, ticksToMs } from '../../shared/sim/physics';
import { decodeShots, encodeShots } from '../../shared/sim/track';
import {
  BUILDS_PER_DAY,
  type ErrorResponse,
  type InitResponse,
  type LeaderboardResponse,
  type PlayerHole,
  type PublishHoleResponse,
  type RoundFinishResponse,
  type RoundStartResponse,
  type ShareResponse,
} from '../../shared/api';
import { flairText, postRunComment, runCommentText, setFlair } from '../core/reddit';
import { createHolePost } from '../core/posts';
import {
  attemptsFor,
  boardForPost,
  buildsUsed,
  bumpStreak,
  getHole,
  getRun,
  getStreak,
  ghostSwarm,
  isLocked,
  isShared,
  newHoleId,
  noteBuild,
  personalBest,
  postIdForDay,
  postUrl,
  rankOf,
  readStats,
  recordStart,
  rivalRows,
  saveHole,
  submitRun,
  today,
  topRows,
  totalGolfers,
  type HoleRecord,
  type RunRecord,
} from '../core/store';

export const api = new Hono();

const fail = (c: Context, message: string, status: 400 | 401 | 403 | 429 | 500 = 400) => c.json<ErrorResponse>({ type: 'error', message }, status);

const readBody = async (c: Context): Promise<Record<string, unknown>> => {
  try {
    const v: unknown = await c.req.json();
    return v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
};

/* ───────────── boards ───────────── */

type Board = {
  key: string;
  course: Course;
  /** the hole's day: the daily date, or the day a player hole was posted */
  day: DayKey;
  hole: HoleRecord | null;
  locked: boolean;
};

const courses = new Map<string, Course>();
const cached = (key: string, make: () => Course): Course => {
  let c = courses.get(key);
  if (!c) {
    c = make();
    courses.set(key, c);
    if (courses.size > 16) courses.delete(courses.keys().next().value ?? key);
  }
  return c;
};

const loadBoard = async (): Promise<Board | null> => {
  const key = await boardForPost(context.postId);
  if (key.startsWith('h-')) {
    const hole = await getHole(key.slice(2));
    if (!hole) return null;
    return { key, course: cached(key, () => buildCourse(hole.spec, key)), day: utcDayKey(new Date(hole.at || Date.now())), hole, locked: false };
  }
  return { key, course: cached(key, () => generateCourse(key)), day: key, hole: null, locked: isLocked(key) };
};

/** The board a request names must be the board of the post it came from. */
const resolveBoard = async (requested: unknown): Promise<Board | null> => {
  const board = await loadBoard();
  if (!board) return null;
  if (requested !== undefined && requested !== null && requested !== board.key) return null;
  return board;
};

const toPlayerHole = (h: HoleRecord): PlayerHole => ({ id: h.id, spec: h.spec, author: h.u, createdAt: h.at });

const snoovatarOf = async (username: string | undefined): Promise<string | null> => {
  if (!username) return null;
  try {
    return (await reddit.getSnoovatarUrl(username)) ?? null;
  } catch {
    return null;
  }
};

/* ───────────── routes ───────────── */

api.get('/init', async (c) => {
  const board = await loadBoard();
  if (!board) return fail(c, 'This hole could not be found', 400);
  const key = board.key;
  const { userId, username } = context;
  const now = today();
  const lite = Boolean(c.req.query('lite'));
  const [best, streak, stats, top, rivals, total, ghosts, todayPostId, attempts, shared, snoovatar, builds] = await Promise.all([
    personalBest(key, userId),
    getStreak(userId),
    readStats(key),
    topRows(key, 10),
    rivalRows(key, userId),
    totalGolfers(key),
    lite ? Promise.resolve([]) : ghostSwarm(key, userId),
    !board.hole && key === now ? Promise.resolve(context.postId ?? null) : postIdForDay(now),
    userId ? attemptsFor(key, userId) : Promise.resolve(0),
    isShared(key, userId),
    lite ? Promise.resolve(null) : snoovatarOf(username),
    userId && !lite ? buildsUsed(userId) : Promise.resolve(0),
  ]);
  return c.json<InitResponse>({
    type: 'init',
    board: key,
    hole: board.hole ? toPlayerHole(board.hole) : null,
    buildsLeft: userId ? Math.max(0, BUILDS_PER_DAY - builds) : 0,
    day: board.day,
    dayNumber: dayNumber(board.day),
    today: now,
    locked: board.locked,
    loggedIn: Boolean(userId),
    userId: userId ?? null,
    username: username ?? null,
    snoovatar,
    best,
    streak,
    stats,
    top,
    rivals,
    total,
    ghosts,
    todayPostUrl: todayPostId ? postUrl(todayPostId) : null,
    attemptsToday: attempts,
    shared,
  });
});

api.get('/leaderboard', async (c) => {
  const board = await resolveBoard(c.req.query('board'));
  if (!board) return fail(c, 'Wrong hole for this post');
  const [total, top, rivals] = await Promise.all([totalGolfers(board.key), topRows(board.key, 10), rivalRows(board.key, context.userId)]);
  return c.json<LeaderboardResponse>({ type: 'leaderboard', board: board.key, total, top, rivals });
});

api.post('/round/start', async (c) => {
  const body = await readBody(c);
  const board = await resolveBoard(body.board);
  if (!board) return fail(c, 'Wrong hole for this post');
  const attempts = await recordStart(board.key, context.userId);
  return c.json<RoundStartResponse>({ type: 'round-start', attemptsToday: attempts });
});

api.post('/round/finish', async (c) => {
  const body = await readBody(c);
  const board = await resolveBoard(body.board);
  if (!board) return fail(c, 'Wrong hole for this post');
  const key = board.key;
  const shots = decodeShots(body.shots);
  if (!shots || shots.length === 0) return c.json<RoundFinishResponse>({ type: 'round-finish', accepted: false, reason: 'bad-shots' });

  // the score is whatever the shots actually do on this hole
  const result = simulateRound(board.course, shots);
  if (!result.ok) {
    console.warn(`[round] rejected ${context.userId ?? 'anon'}: ${result.reason}`);
    return c.json<RoundFinishResponse>({ type: 'round-finish', accepted: false, reason: result.reason });
  }
  const timeMs = ticksToMs(result.endTick);
  const { userId, username } = context;
  const splashes = result.outcomes.filter((o) => o.splash).length;

  if (!userId) {
    const [total, top, stats] = await Promise.all([totalGolfers(key), topRows(key, 10), readStats(key)]);
    return c.json<RoundFinishResponse>({
      type: 'round-finish',
      accepted: true,
      ranked: false,
      strokes: result.strokes,
      timeMs,
      sunk: result.sunk,
      isPB: false,
      previous: null,
      rank: 0,
      total,
      streak: { count: 0, best: 0, lastDay: null },
      streakIncremented: false,
      top,
      rivals: [],
      stats,
    });
  }

  const record: RunRecord = { u: username ?? 'golfer', s: result.strokes, t: timeMs, shots: encodeShots(shots), at: Date.now() };
  const ranked = !board.locked;
  const sub = await submitRun(key, userId, record, scoreOf(result.strokes, result.endTick), { sunk: result.sunk, splashes, ace: result.sunk && result.strokes === 1 }, ranked);
  // only the daily hole feeds the streak
  const streakResult = ranked && result.sunk && !board.hole ? await bumpStreak(userId, key) : { streak: await getStreak(userId), incremented: false };
  const [rank, total, top, rivals, stats] = await Promise.all([rankOf(key, userId), totalGolfers(key), topRows(key, 10), rivalRows(key, userId), readStats(key)]);
  return c.json<RoundFinishResponse>({
    type: 'round-finish',
    accepted: true,
    ranked,
    strokes: result.strokes,
    timeMs,
    sunk: result.sunk,
    isPB: sub.isPB,
    previous: sub.previous ? { strokes: sub.previous.s, timeMs: sub.previous.t } : null,
    rank: rank ?? 0,
    total,
    streak: streakResult.streak,
    streakIncremented: streakResult.incremented,
    top,
    rivals,
    stats,
  });
});

api.post('/share', async (c) => {
  const { userId, username } = context;
  if (!userId || !username) return fail(c, 'Log in to post your round', 401);
  const body = await readBody(c);
  const board = await resolveBoard(body.board);
  if (!board) return fail(c, 'Wrong hole for this post');
  const run = await getRun(board.key, userId);
  if (!run) return fail(c, 'Hole out first');
  const streak = await getStreak(userId);
  const heading = board.hole ? `u/${board.hole.u}'s hole` : `Puttergeist #${dayNumber(board.day)}`;
  const { text, rank } = await runCommentText(board.key, heading, board.course, userId, run, board.hole ? { count: 0, best: 0, lastDay: null } : streak);
  // flair celebrates the daily hole only
  const flair = rank > 0 && !board.hole ? flairText(rank, run.s, board.course.par, streak) : null;
  let comment: { posted: boolean; url: string | null; reason: string };
  try {
    comment = await postRunComment(board.key, userId, text);
  } catch (error) {
    console.error('[share] comment failed', error);
    comment = { posted: false, url: null, reason: 'Reddit rejected the comment. Try again in a minute.' };
  }
  const flairSet = flair ? await setFlair(username, flair) : false;
  const message = comment.posted ? (flairSet ? 'Posted, and your flair is updated!' : 'Posted to the comments!') : comment.reason || (flairSet ? 'Flair updated!' : 'Nothing to post');
  return c.json<ShareResponse>({ type: 'share', commentPosted: comment.posted, commentUrl: comment.url, flair: flairSet ? flair : null, message });
});

/**
 * Post a player-built hole. The builder must have holed it out: their shot list is replayed on the
 * hole and must drop, so every posted hole is proven finishable. That round becomes the first score.
 */
api.post('/holes/publish', async (c) => {
  const { userId, username } = context;
  if (!userId || !username) return fail(c, 'Log in to post a hole', 401);
  const body = await readBody(c);
  const checked = validateSpec(body.spec);
  if (!checked.ok) return fail(c, checked.reason);
  const spec = checked.spec;
  if (spec.par !== builderPar(spec)) return fail(c, 'Par does not match the hole');
  const shots = decodeShots(body.shots);
  if (!shots || shots.length === 0) return fail(c, 'Hole it out once before posting');
  const proof = simulateRound(buildCourse(spec, 'draft'), shots);
  if (!proof.ok || !proof.sunk) return fail(c, 'Your test round did not drop. Hole it out once before posting.');

  const used = await buildsUsed(userId);
  if (used >= BUILDS_PER_DAY) return fail(c, `That's ${BUILDS_PER_DAY} holes today. Come back tomorrow to post more.`, 429);

  const id = newHoleId();
  const key = `h-${id}`;
  let posted: { postId: string; asUser: boolean };
  try {
    posted = await createHolePost(id, spec, username);
  } catch (error) {
    console.error('[hole] post failed', error);
    return fail(c, 'Reddit would not take the post right now. Try again in a minute.', 500);
  }
  const record: HoleRecord = { id, spec, u: username, uid: userId, at: Date.now(), postId: posted.postId };
  await saveHole(record);
  const n = await noteBuild(userId);

  // the builder's proving round opens the board (re-simulated on the real board course)
  const course = buildCourse(spec, key);
  const first = simulateRound(course, shots);
  if (first.ok && first.sunk) {
    const run: RunRecord = { u: username, s: first.strokes, t: ticksToMs(first.endTick), shots: encodeShots(shots), at: Date.now() };
    await submitRun(key, userId, run, scoreOf(first.strokes, first.endTick), { sunk: true, splashes: first.outcomes.filter((o) => o.splash).length, ace: first.strokes === 1 }, true);
  }
  console.log(`[hole] ${username} posted ${key} "${spec.name}" → ${posted.postId} (${posted.asUser ? 'as user' : 'as app'})`);
  return c.json<PublishHoleResponse>({
    type: 'hole-published',
    id,
    postId: posted.postId,
    url: postUrl(posted.postId),
    asUser: posted.asUser,
    buildsLeft: Math.max(0, BUILDS_PER_DAY - n),
  });
});
