import { Hono, type Context } from 'hono';
import { context } from '@devvit/web/server';
import { dayNumber, isDayKey, type DayKey } from '../../shared/date';
import { decodeGhost } from '../../shared/ghost';
import { sanitizeLivery } from '../../shared/livery';
import { generateTrack } from '../../shared/track';
import { MAX_GHOST_CHARS } from '../../shared/tuning';
import { validatePartial, validateRun } from '../../shared/validate';
import type {
  ErrorResponse,
  GhostsResponse,
  InitResponse,
  LeaderboardResponse,
  LiveryResponse,
  RunFinishRequest,
  RecapRunsResponse,
  RunAbortResponse,
  RunFinishResponse,
  RunStartResponse,
  ShareResponse,
  TelemetryDelta,
} from '../../shared/api';
import { journeyAppReady, journeyEnd, journeyInteraction, journeyStart } from '../core/journeys';
import { getRecap } from '../core/recap';
import { flairText, postRunComment, runCommentText, setFlair } from '../core/reddit';
import {
  archiveAttempt,
  archivedAttemptCount,
  archivedAttempts,
  attemptsFor,
  bestRunsAsAttempts,
  bumpStreak,
  dayForPost,
  getLivery,
  getRun,
  getStreak,
  ghostSwarm,
  leaderSplits,
  isLocked,
  personalBest,
  postIdForDay,
  postUrl,
  rankOf,
  readStats,
  recordStart,
  rivalRows,
  saveLivery,
  submitRun,
  today,
  topGhosts,
  topRows,
  totalDrifters,
  type RunRecord,
} from '../core/store';

export const api = new Hono();

const fail = (c: Context, message: string, status: 400 | 401 | 403 | 500 = 400) =>
  c.json<ErrorResponse>({ type: 'error', message }, status);

const readBody = async (c: Context): Promise<unknown> => {
  try {
    return await c.req.json();
  } catch {
    return null;
  }
};

const num = (v: unknown, fallback = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

const readDelta = (body: unknown): TelemetryDelta => {
  const d: unknown = body && typeof body === 'object' ? Reflect.get(body, 'delta') : null;
  if (!d || typeof d !== 'object') return { resets: 0, wrecks: 0, driftMeters: 0 };
  return {
    resets: num(Reflect.get(d, 'resets')),
    wrecks: num(Reflect.get(d, 'wrecks')),
    driftMeters: num(Reflect.get(d, 'driftMeters')),
  };
};

/** The day a request refers to must be the day of the post it came from. */
const resolveDay = async (requested: unknown): Promise<DayKey | null> => {
  const postDay = await dayForPost(context.postId);
  if (requested !== undefined && requested !== null && requested !== postDay) return null;
  return postDay;
};

api.get('/init', async (c) => {
  const day = await dayForPost(context.postId);
  const { userId, username } = context;
  const now = today();
  const [locked, livery, pb, streak, stats, top, rivals, ghosts, todayPostId, attempts, leader] = await Promise.all([
    isLocked(day),
    getLivery(userId, context.loid ?? 'guest'),
    personalBest(day, userId),
    getStreak(userId),
    readStats(day),
    topRows(day, 10),
    rivalRows(day, userId),
    c.req.query('lite') ? Promise.resolve([]) : ghostSwarm(day, userId),
    day === now ? Promise.resolve(context.postId ?? null) : postIdForDay(now),
    userId ? attemptsFor(day, userId) : Promise.resolve(0),
    leaderSplits(day),
  ]);
  const recap = locked ? await getRecap(day) : null;
  void journeyAppReady();
  return c.json<InitResponse>({
    type: 'init',
    day,
    dayNumber: dayNumber(day),
    today: now,
    locked,
    loggedIn: Boolean(userId),
    userId: userId ?? null,
    username: username ?? null,
    livery,
    pb,
    streak,
    stats,
    top,
    rivals,
    ghosts,
    recap,
    todayPostUrl: todayPostId ? postUrl(todayPostId) : null,
    attemptsToday: attempts,
    leaderSplitsMs: leader,
  });
});

api.get('/leaderboard', async (c) => {
  const day = await resolveDay(c.req.query('day'));
  if (!day) return fail(c, 'Wrong day for this post');
  const { userId } = context;
  const [total, top, rivals] = await Promise.all([totalDrifters(day), topRows(day, 10), rivalRows(day, userId)]);
  return c.json<LeaderboardResponse>({
    type: 'leaderboard',
    day,
    total,
    top,
    rivals,
    me: rivals.find((r) => r.userId === userId) ?? null,
  });
});

api.get('/ghosts', async (c) => {
  const day = await resolveDay(c.req.query('day'));
  if (!day) return fail(c, 'Wrong day for this post');
  return c.json<GhostsResponse>({ type: 'ghosts', day, ghosts: await ghostSwarm(day, context.userId) });
});

api.post('/run/start', async (c) => {
  const body = await readBody(c);
  const day = await resolveDay(body && typeof body === 'object' ? Reflect.get(body, 'day') : undefined);
  if (!day) return fail(c, 'Wrong day for this post');
  const delta = readDelta(body);
  const [attempts, journeyId] = await Promise.all([
    recordStart(day, context.userId, context.username, delta),
    journeyStart(),
  ]);
  return c.json<RunStartResponse>({ type: 'run-start', journeyId, attemptsToday: attempts });
});

const readFinish = (body: unknown): Omit<RunFinishRequest, 'delta'> | null => {
  if (!body || typeof body !== 'object') return null;
  const ghost: unknown = Reflect.get(body, 'ghost');
  const splits: unknown = Reflect.get(body, 'splitsMs');
  const gears: unknown = Reflect.get(body, 'gearSeconds');
  const journeyId: unknown = Reflect.get(body, 'journeyId');
  if (typeof ghost !== 'string' || ghost.length > MAX_GHOST_CHARS) return null;
  if (!Array.isArray(splits) || splits.length !== 3) return null;
  if (!Array.isArray(gears) || gears.length !== 5) return null;
  const g = gears.map((v) => Math.max(0, Math.min(600, num(v))));
  const sp = splits.map((v) => num(v));
  return {
    day: String(Reflect.get(body, 'day')),
    timeMs: Math.round(num(Reflect.get(body, 'timeMs'), -1)),
    splitsMs: [sp[0] ?? 0, sp[1] ?? 0, sp[2] ?? 0],
    topSpeedMph: Math.max(0, Math.min(200, num(Reflect.get(body, 'topSpeedMph')))),
    gearSeconds: [g[0] ?? 0, g[1] ?? 0, g[2] ?? 0, g[3] ?? 0, g[4] ?? 0],
    ghost,
    journeyId: typeof journeyId === 'string' && journeyId ? journeyId : null,
  };
};

api.post('/run/finish', async (c) => {
  const body = await readBody(c);
  const req = readFinish(body);
  if (!req) return fail(c, 'Malformed run');
  const day = await resolveDay(req.day);
  if (!day) return fail(c, 'Wrong day for this post');
  const { userId, username } = context;

  const frames = decodeGhost(req.ghost);
  const check = frames ? validateRun(generateTrack(day), frames, req.timeMs) : { ok: false as const, reason: 'bad-ghost' };
  if (!check.ok) {
    console.warn(`[run] rejected ${userId ?? 'anon'} ${req.timeMs}ms: ${check.reason}`);
    void journeyEnd(req.journeyId, { complete: false, win: false, score: 0 });
    return c.json<RunFinishResponse>({ type: 'run-finish', accepted: false, reason: check.reason });
  }

  const locked = await isLocked(day);
  // every finished attempt joins the day's recap swarm (best-effort, never blocks the result)
  if (frames) {
    await archiveAttempt(day, userId ?? `anon:${context.loid ?? 'guest'}`, frames, true).catch((e: unknown) =>
      console.warn('[archive] failed', e instanceof Error ? e.message : e)
    );
  }
  const record: RunRecord = {
    u: username ?? 'driver',
    t: req.timeMs,
    sp: check.splitsMs,
    v: Math.round(req.topSpeedMph * 10) / 10,
    g: req.gearSeconds,
    at: Date.now(),
  };

  if (!userId) {
    // logged-out drivers can play; their times just aren't ranked
    const total = await totalDrifters(day);
    void journeyEnd(req.journeyId, { complete: true, win: false, score: req.timeMs });
    return c.json<RunFinishResponse>({
      type: 'run-finish',
      accepted: true,
      ranked: false,
      timeMs: req.timeMs,
      splitsMs: check.splitsMs,
      isPB: false,
      previousPbMs: null,
      pbSplitsMs: null,
      rank: 0,
      total,
      streak: { count: 0, best: 0, lastDay: null },
      streakIncremented: false,
      top: await topRows(day, 10),
      rivals: [],
      leaderSplitsMs: await leaderSplits(day),
    });
  }

  const ranked = !locked;
  const result = await submitRun(day, userId, record, req.ghost, readDelta(body), ranked);
  const streakResult = ranked ? await bumpStreak(userId, day) : { streak: await getStreak(userId), incremented: false };
  const [rank, total, top, rivals, leader] = await Promise.all([
    rankOf(day, userId),
    totalDrifters(day),
    topRows(day, 10),
    rivalRows(day, userId),
    leaderSplits(day),
  ]);
  void journeyEnd(req.journeyId, { complete: true, win: result.isPB, score: req.timeMs });
  if (streakResult.incremented) void journeyInteraction(req.journeyId, 'streak_incremented');

  return c.json<RunFinishResponse>({
    type: 'run-finish',
    accepted: true,
    ranked,
    timeMs: req.timeMs,
    splitsMs: check.splitsMs,
    isPB: result.isPB,
    previousPbMs: result.previous?.t ?? null,
    pbSplitsMs: result.previous?.sp ?? null,
    rank: rank ?? 0,
    total,
    streak: streakResult.streak,
    streakIncremented: streakResult.incremented,
    top,
    rivals,
    leaderSplitsMs: leader,
  });
});

/** An abandoned attempt (restart mid-run). Kept only for the recap replay, never ranked. */
api.post('/run/abort', async (c) => {
  const body = await readBody(c);
  const ghost: unknown = body && typeof body === 'object' ? Reflect.get(body, 'ghost') : null;
  const day = await resolveDay(body && typeof body === 'object' ? Reflect.get(body, 'day') : undefined);
  if (!day || typeof ghost !== 'string' || ghost.length > MAX_GHOST_CHARS) return fail(c, 'Malformed attempt');
  if (await isLocked(day)) return c.json<RunAbortResponse>({ type: 'run-abort', archived: false });
  const frames = decodeGhost(ghost);
  if (!frames || !validatePartial(generateTrack(day), frames)) return c.json<RunAbortResponse>({ type: 'run-abort', archived: false });
  await archiveAttempt(day, context.userId ?? `anon:${context.loid ?? 'guest'}`, frames, false);
  return c.json<RunAbortResponse>({ type: 'run-abort', archived: true });
});

/** Pages through every archived attempt of a finished day for the recap swarm replay. */
api.get('/recap/runs', async (c) => {
  const day = await resolveDay(c.req.query('day'));
  if (!day) return fail(c, 'Wrong day for this post');
  if (!(await isLocked(day))) return fail(c, 'The replay unlocks when the day ends', 403);
  const cursor = Math.max(0, Number.parseInt(c.req.query('cursor') ?? '0', 10) || 0);
  const [page, total, top] = await Promise.all([
    archivedAttempts(day, cursor),
    cursor === 0 ? archivedAttemptCount(day) : Promise.resolve(0),
    cursor === 0 ? topGhosts(day, 5) : Promise.resolve([]),
  ]);
  if (cursor === 0 && total === 0) {
    // day ended before attempts were archived: replay everyone's best run instead
    const runs = await bestRunsAsAttempts(day);
    return c.json<RecapRunsResponse>({ type: 'recap-runs', day, runs, cursor: 0, total: runs.length, top });
  }
  return c.json<RecapRunsResponse>({ type: 'recap-runs', day, runs: page.runs, cursor: page.cursor, total, top });
});

api.post('/livery', async (c) => {
  const { userId } = context;
  if (!userId) return fail(c, 'Log in to save your car', 401);
  const body = await readBody(c);
  const livery = sanitizeLivery(body && typeof body === 'object' ? Reflect.get(body, 'livery') : null);
  if (!livery) return fail(c, 'Invalid livery');
  await saveLivery(userId, livery);
  const journeyId = c.req.header('x-devvit-journey-id') ?? null;
  void journeyInteraction(journeyId, 'livery_customized');
  return c.json<LiveryResponse>({ type: 'livery', livery });
});

api.post('/share', async (c) => {
  const { userId, username } = context;
  if (!userId || !username) return fail(c, 'Log in to post your run', 401);
  const body = await readBody(c);
  const day = await resolveDay(body && typeof body === 'object' ? Reflect.get(body, 'day') : undefined);
  if (!day || !isDayKey(day)) return fail(c, 'Wrong day for this post');
  const run = await getRun(day, userId);
  if (!run) return fail(c, 'Finish a run first');

  const streak = await getStreak(userId);
  const { text, rank } = await runCommentText(day, userId, run, streak);
  const flair = rank > 0 ? flairText(rank, run.t, streak) : null;

  let comment: { posted: boolean; url: string | null; reason: string };
  try {
    comment = await postRunComment(day, userId, text);
  } catch (error) {
    console.error('[share] comment failed', error);
    comment = { posted: false, url: null, reason: 'Reddit rejected the comment. Try again in a minute.' };
  }
  const flairSet = flair ? await setFlair(username, flair) : false;
  const journeyId = c.req.header('x-devvit-journey-id') ?? null;
  void journeyInteraction(journeyId, 'run_shared');

  const message = comment.posted
    ? flairSet
      ? 'Run posted and flair updated!'
      : 'Run posted to the comments!'
    : comment.reason || (flairSet ? 'Flair updated!' : 'Nothing to post');
  return c.json<ShareResponse>({
    type: 'share',
    commentPosted: comment.posted,
    commentUrl: comment.url,
    flair: flairSet ? flair : null,
    message,
  });
});
