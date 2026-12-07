import { Hono } from 'hono';
import { serve } from '@hono/node-server';
import { context, createServer, getServerPort, reddit, redis } from '@devvit/web/server';
import type { TaskResponse } from '@devvit/web/server';
import type { TriggerResponse, UiResponse } from '@devvit/web/shared';
import { applyGuess, buildState, loadGame, type KV } from '../shared/engine';
import { bestForDay, dayNumber, isPlayableDay, startForDay, TARGET, utcDayKey, type DayKey } from '../shared/ladder';
import { shareMarkdown } from '../shared/share';
import type { ErrorResponse, GuessRequest, ShareRequest, ShareResponse } from '../shared/api';

const kv: KV = {
  get: (k) => redis.get(k),
  set: async (k, v) => void (await redis.set(k, v)),
  hIncrBy: (k, f, by) => redis.hIncrBy(k, f, by),
  hGetAll: (k) => redis.hGetAll(k),
};

const err = (message: string): ErrorResponse => ({ type: 'error', message });
const who = () => ({ user: context.userId ?? '', loggedIn: Boolean(context.userId) });

/* ───────── posts ───────── */
const postKey = (day: DayKey) => `reddle:post:${day}`;

const textFallback = (day: DayKey): string =>
  [
    `**Reddle #${dayNumber(day)}: ${startForDay(day)} → ${TARGET}**`,
    '',
    `Climb from **${startForDay(day)}** to **${TARGET}** in as few steps as possible. The shortest ladder takes ${bestForDay(day)} guesses.`,
    '',
    'How to play:',
    '',
    '- Each word must be one step from the last: change one letter, add one letter, or remove one letter.',
    '- Every guess has to be a real English word (3 to 7 letters).',
    '- Letters already where they sit in REDDIT turn orange.',
    '',
    'A new starting word drops every day at 00:00 UTC. Open this post in the Reddit app or on new Reddit to play.',
  ].join('\n');

const createDailyPost = async (day: DayKey): Promise<string> => {
  const existing = await redis.get(postKey(day));
  if (existing) return existing;
  const subredditName = context.subredditName;
  if (!subredditName) throw new Error('subredditName missing from context');
  const post = await reddit.submitCustomPost({
    subredditName,
    title: `Reddle #${dayNumber(day)}: ${startForDay(day)} → ${TARGET}`,
    entry: 'default',
    postData: { day },
    textFallback: { text: textFallback(day) },
  });
  await redis.set(postKey(day), post.id);
  return post.id;
};

const postUrl = (postId: string) =>
  `https://www.reddit.com/r/${context.subredditName}/comments/${postId.replace(/^t3_/, '')}`;

/** The day a request is about: explicit body/query day, else the post's day, else today. */
const pickDay = (raw: unknown): DayKey | null => {
  if (isPlayableDay(raw)) return raw;
  const fromPost: unknown = context.postData ? Reflect.get(context.postData, 'day') : undefined;
  if (raw === undefined || raw === null || raw === '') return isPlayableDay(fromPost) ? fromPost : utcDayKey();
  return null;
};

/* ───────── public API (called by the webview) ───────── */
const api = new Hono();

api.get('/state', async (c) => {
  const day = pickDay(c.req.query('day'));
  if (!day) return c.json(err('That puzzle is not available.'), 400);
  const { user, loggedIn } = who();
  return c.json(await buildState(kv, day, user || 'anon', loggedIn));
});

api.post('/guess', async (c) => {
  const { user, loggedIn } = who();
  if (!loggedIn) return c.json(err('Log in to save your progress.'), 401);
  const body = await c.req.json<Partial<GuessRequest>>().catch(() => ({}) as Partial<GuessRequest>);
  const day = pickDay(body.day);
  if (!day || typeof body.word !== 'string') return c.json(err('Bad request'), 400);
  const res = await applyGuess(kv, day, user, loggedIn, body.word);
  return res.ok ? c.json(res.state) : c.json(err(res.message), 422);
});

api.post('/share', async (c) => {
  const { user, loggedIn } = who();
  if (!loggedIn) return c.json(err('Log in to post your result.'), 401);
  const body = await c.req.json<Partial<ShareRequest>>().catch(() => ({}) as Partial<ShareRequest>);
  const day = pickDay(body.day);
  if (!day) return c.json(err('Bad request'), 400);
  const game = await loadGame(kv, day, user);
  if (!game.done) return c.json(err('Finish the ladder first!'), 400);
  const sharedKey = `reddle:shared:${day}`;
  if (await redis.hGet(sharedKey, user)) {
    return c.json<ShareResponse>({ type: 'share', posted: false, message: 'You already posted today’s result.' });
  }
  const postId = context.postId ?? (await redis.get(postKey(day)));
  if (!postId) return c.json(err('No post to comment on.'), 400);
  const comment = await reddit.submitComment({
    id: postId as `t3_${string}`,
    text: shareMarkdown(dayNumber(day), startForDay(day), bestForDay(day), game.guesses),
    runAs: 'USER',
  });
  await redis.hSetNX(sharedKey, user, comment.id);
  return c.json<ShareResponse>({ type: 'share', posted: true, message: 'Result posted as a comment!' });
});

/* ───────── internal (scheduler, menu, triggers) ───────── */
const internal = new Hono();

internal.post('/scheduler/daily-post', async (c) => {
  try {
    await createDailyPost(utcDayKey());
  } catch (e) {
    console.error('[daily-post] failed', e);
  }
  return c.json<TaskResponse>({ status: 'ok' }, 200);
});

internal.post('/menu/post-today', async (c) => {
  try {
    const id = await createDailyPost(utcDayKey());
    return c.json<UiResponse>({ navigateTo: postUrl(id) }, 200);
  } catch (e) {
    console.error('[menu] post-today failed', e);
    return c.json<UiResponse>({ showToast: 'Could not create the Reddle post' }, 200);
  }
});

internal.post('/triggers/on-app-install', async (c) => {
  try {
    await createDailyPost(utcDayKey());
  } catch (e) {
    console.error('[install] failed', e);
  }
  return c.json<TriggerResponse>({}, 200);
});

const app = new Hono();
app.route('/api', api);
app.route('/internal', internal);
app.onError((e, c) => {
  console.error('[server] unhandled', e);
  return c.json(err('Something went wrong.'), 500);
});

serve({ fetch: app.fetch, createServer, port: getServerPort() });
