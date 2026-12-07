import express, { type NextFunction, type Request, type Response } from 'express';
import { context, createServer, getServerPort, reddit, redis } from '@devvit/web/server';
import type { TriggerResponse, UiResponse } from '@devvit/web/shared';
import type { ErrorResponse, SimpleResponse, SubmitRequest } from '../shared/api';
import { addDays, dayNumber, isPlayable, todayKey, type DateKey } from '../shared/dates';
import { MAX_PINGS } from '../shared/scoring';
import { buildDay, keys, readPlay, readStreak, roomFor, shareText, submit, type Store } from '../shared/service';

const store: Store = {
  get: (k) => redis.get(k),
  set: async (k, v) => void (await redis.set(k, v)),
  zAdd: async (k, member, score) => void (await redis.zAdd(k, { member, score })),
  zRank: (k, m) => redis.zRank(k, m),
  zCard: (k) => redis.zCard(k),
  zAll: (k) => redis.zRange(k, 0, -1, { by: 'rank' }),
  zRemRangeByRank: async (k, a, b) => void (await redis.zRemRangeByRank(k, a, b)),
};

const err = (message: string): ErrorResponse => ({ type: 'error', message });

/** Explicit ?date, else the post's day, else today. */
const pickDate = (raw: unknown): DateKey | null => {
  if (isPlayable(raw)) return raw;
  if (raw !== undefined && raw !== null && raw !== '') return null;
  const fromPost: unknown = context.postData ? Reflect.get(context.postData, 'date') : undefined;
  return isPlayable(fromPost) ? fromPost : todayKey();
};

const who = async () => {
  const userId = context.userId ?? null;
  const username = userId ? ((await reddit.getCurrentUsername()) ?? null) : null;
  return { userId, username };
};

/* ───────── daily posts ───────── */

const textFallback = (d: DateKey): string => {
  const room = roomFor(d);
  return [
    `**ECHO · Day ${dayNumber(d)} // ${room.name}**`,
    '',
    `A pitch-black 6×6 m room with a figure hidden somewhere inside. Walk it in first person and fire up to ${MAX_PINGS} LiDAR pings: each one sprays thousands of dots that land only where the pulse hits walls, pillars, floor and ceiling, and the hidden figure lights up amber if a ping reaches it in line of sight. Then drop one pin where you think it is.`,
    '',
    'Score: up to 750 for accuracy (a direct hit is within 18 cm) plus 50 for every ping you did not need.',
    '',
    'A new room every day at 00:00 UTC. Open this post on new Reddit or in the app to play.',
  ].join('\n');
};

const createDayPost = async (d: DateKey): Promise<string> => {
  const existing = await redis.get(keys.post(d));
  if (existing) return existing;
  const subredditName = context.subredditName;
  if (!subredditName) throw new Error('subredditName missing from context');
  const room = roomFor(d);
  const post = await reddit.submitCustomPost({
    subredditName,
    title: `ECHO · Day ${dayNumber(d)} // ${room.name}: 5 pings to find what's hiding in the dark`,
    entry: 'default',
    postData: { date: d },
    textFallback: { text: textFallback(d) },
  });
  await redis.set(keys.post(d), post.id);
  return post.id;
};

const postUrl = (postId: string) => `https://www.reddit.com/r/${context.subredditName}/comments/${postId.replace(/^t3_/, '')}`;

/* ───────── app ───────── */

const app = express();
app.use(express.json({ limit: '16kb' }));

const wrap =
  (fn: (req: Request, res: Response) => Promise<void>) =>
  (req: Request, res: Response, next: NextFunction) => {
    fn(req, res).catch(next);
  };

app.get(
  '/api/day',
  wrap(async (req, res) => {
    const d = pickDate(req.query.date);
    if (!d) {
      res.status(400).json(err('That day is not available.'));
      return;
    }
    const { userId, username } = await who();
    res.json(await buildDay(store, d, userId, username));
  }),
);

app.post(
  '/api/submit',
  wrap(async (req, res) => {
    const body = (req.body ?? {}) as Partial<SubmitRequest>;
    const d = pickDate(body.date);
    if (!d) {
      res.status(400).json(err('That day is not available.'));
      return;
    }
    const { userId, username } = await who();
    const out = await submit(store, d, userId, body.pings, body.pin);
    if (!out.ok) {
      res.status(out.status).json(err(out.message));
      return;
    }
    if (out.first && username && out.res.flair && context.subredditName) {
      try {
        await reddit.setUserFlair({ subredditName: context.subredditName, username, text: out.res.flair, backgroundColor: '#0A0D10', textColor: 'light' });
      } catch (e) {
        console.error('[flair] failed', e);
        out.res.flair = null;
      }
    }
    res.json(out.res);
  }),
);

app.post(
  '/api/share',
  wrap(async (req, res) => {
    const { userId } = await who();
    if (!userId) {
      res.status(401).json(err('Log in to post your result.'));
      return;
    }
    const d = pickDate((req.body ?? {}).date);
    if (!d) {
      res.status(400).json(err('Bad request.'));
      return;
    }
    const record = await readPlay(store, d, userId);
    if (!record) {
      res.status(400).json(err('Finish the room first.'));
      return;
    }
    if (record.shared) {
      res.json({ type: 'ok', ok: false, message: 'Already posted to the thread.' } satisfies SimpleResponse);
      return;
    }
    const postId = (d === pickDate(undefined) ? context.postId : undefined) ?? (await redis.get(keys.post(d))) ?? context.postId;
    if (!postId) {
      res.status(400).json(err('No post to comment on.'));
      return;
    }
    const streak = await readStreak(store, userId);
    try {
      await reddit.submitComment({ id: postId as `t3_${string}`, text: shareText(record, streak.current), runAs: 'USER' });
    } catch (e) {
      console.error('[share] failed', e);
      res.status(503).json(err('Could not post the comment right now. Try again later.'));
      return;
    }
    await store.set(keys.play(d, userId), JSON.stringify({ ...record, shared: true }));
    res.json({ type: 'ok', ok: true, message: 'Posted to the comments.' } satisfies SimpleResponse);
  }),
);

app.post(
  '/api/subscribe',
  wrap(async (_req, res) => {
    const { userId } = await who();
    if (!userId) {
      res.status(401).json(err('Log in to subscribe.'));
      return;
    }
    try {
      await reddit.subscribeToCurrentSubreddit();
    } catch (e) {
      console.error('[subscribe] failed', e);
      res.status(503).json(err('Subscribing from the app needs Reddit approval first. Use the Join button on the subreddit for now.'));
      return;
    }
    await redis.set(keys.subscribed(userId), '1');
    res.json({ type: 'ok', ok: true, message: `Subscribed to r/${context.subredditName ?? 'echo'}.` } satisfies SimpleResponse);
  }),
);

/* ───────── internal: scheduler, menu, triggers ───────── */

app.post(
  '/internal/scheduler/new-day',
  wrap(async (_req, res) => {
    try {
      await createDayPost(todayKey());
    } catch (e) {
      console.error('[scheduler] new-day failed', e);
    }
    res.json({});
  }),
);

app.post(
  '/internal/menu/post-today',
  wrap(async (_req, res) => {
    try {
      const id = await createDayPost(todayKey());
      res.json({ navigateTo: postUrl(id) } satisfies UiResponse);
    } catch (e) {
      console.error('[menu] post-today failed', e);
      res.json({ showToast: "Couldn't create today's Echo post" } satisfies UiResponse);
    }
  }),
);

const topUp = (label: string) =>
  wrap(async (_req, res) => {
    try {
      // Playtest subreddits only: also post the two previous days so there are several rooms to try.
      if (context.subredditName?.endsWith('_dev')) {
        for (const back of [2, 1]) {
          const d = addDays(todayKey(), -back);
          if (isPlayable(d)) console.log(`[${label}] backfill ${d}: ${await createDayPost(d)}`);
        }
      }
      console.log(`[${label}] today's post: ${await createDayPost(todayKey())}`);
    } catch (e) {
      console.error(`[${label}] failed`, e);
    }
    res.json({} satisfies TriggerResponse);
  });

app.post('/internal/triggers/on-app-install', topUp('install'));
app.post('/internal/triggers/on-app-upgrade', topUp('upgrade'));

app.use((e: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error('[server] unhandled', e);
  res.status(500).json(err('Something went wrong.'));
});

createServer(app).listen(getServerPort());
