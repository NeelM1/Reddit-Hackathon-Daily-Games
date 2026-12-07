import express, { type NextFunction, type Request, type Response } from 'express';
import { context, createServer, getServerPort, reddit, redis } from '@devvit/web/server';
import type { TriggerResponse, UiResponse } from '@devvit/web/shared';
import type { ErrorResponse, ShareResponse, SubscribeResponse } from '../shared/api';
import { currentDay, isPlayableDay } from '../shared/dates';
import { applySolve, buildInit, flairFor, keys, percentileForShare, readPlay, readStreak, venueForDay, type Store } from '../shared/service';
import { shareMarkdown, textFallback } from '../shared/share';

const store: Store = {
  get: (k) => redis.get(k),
  set: async (k, v) => void (await redis.set(k, v)),
  zAdd: async (k, member, score) => void (await redis.zAdd(k, { member, score })),
  zRank: (k, m) => redis.zRank(k, m),
  zCard: (k) => redis.zCard(k),
};

const err = (message: string): ErrorResponse => ({ type: 'error', message });

const pickDay = (raw: unknown): number | null => {
  const n = typeof raw === 'string' && raw !== '' ? Number(raw) : raw;
  if (isPlayableDay(n)) return n;
  if (n !== undefined && n !== null && n !== '') return null;
  const fromPost: unknown = context.postData ? Reflect.get(context.postData, 'day') : undefined;
  return isPlayableDay(fromPost) ? fromPost : currentDay();
};

const who = async () => {
  const userId = context.userId ?? null;
  const username = userId ? ((await reddit.getCurrentUsername()) ?? null) : null;
  return { userId, username };
};

const createDayPost = async (day: number): Promise<string> => {
  const existing = await redis.get(keys.post(day));
  if (existing) return existing;
  const subredditName = context.subredditName;
  if (!subredditName) throw new Error('subredditName missing');
  const venue = venueForDay(day);
  const post = await reddit.submitCustomPost({
    subredditName,
    title: `Seating Chart · Day ${day}: ${venue.title}`,
    entry: 'default',
    postData: { day },
    textFallback: { text: textFallback(venue, day) },
  });
  await redis.set(keys.post(day), post.id);
  return post.id;
};

const postUrl = (postId: string) => `https://www.reddit.com/r/${context.subredditName}/comments/${postId.replace(/^t3_/, '')}`;

const app = express();
app.use(express.json({ limit: '16kb' }));

const wrap =
  (fn: (req: Request, res: Response) => Promise<void>) =>
  (req: Request, res: Response, next: NextFunction) => {
    fn(req, res).catch(next);
  };

app.get(
  '/api/init',
  wrap(async (req, res) => {
    const day = pickDay(req.query.day);
    if (!day) {
      res.status(400).json(err('That day is not open yet.'));
      return;
    }
    const { userId, username } = await who();
    res.json(await buildInit(store, day, userId, username, context.subredditName ?? 'seatingchartgame'));
  }),
);

app.post(
  '/api/solve',
  wrap(async (req, res) => {
    const { userId, username } = await who();
    if (!userId || !username) {
      res.status(401).json(err('Log in to save your result.'));
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const day = pickDay(body.day);
    if (!day) {
      res.status(400).json(err('That day is not open yet.'));
      return;
    }
    const out = await applySolve(store, day, userId, body, async (record, streak) => {
      const text = flairFor(record, streak);
      try {
        await reddit.setUserFlair({
          subredditName: context.subredditName!,
          username,
          text,
          backgroundColor: record.result === 'peacekeeper' ? '#2E7D5B' : '#D4A017',
          textColor: record.result === 'peacekeeper' ? 'light' : 'dark',
        });
        return text;
      } catch (e) {
        console.error('[flair] failed', e);
        return null;
      }
    });
    if (!out.ok) {
      res.status(out.status).json(err(out.message));
      return;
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
    const body = (req.body ?? {}) as Record<string, unknown>;
    const day = pickDay(body.day);
    if (!day) {
      res.status(400).json(err('Bad request.'));
      return;
    }
    const record = await readPlay(store, day, userId);
    if (!record) {
      res.status(400).json(err('Seat everyone first!'));
      return;
    }
    if (record.shared) {
      res.json({ type: 'share', posted: false, message: 'Already posted.' } satisfies ShareResponse);
      return;
    }
    const postId = context.postId ?? (await redis.get(keys.post(day)));
    if (!postId) {
      res.status(400).json(err('No post to comment on.'));
      return;
    }
    const streak = await readStreak(store, userId);
    const pct = await percentileForShare(store, day, userId);
    await reddit.submitComment({
      id: postId as `t3_${string}`,
      text: shareMarkdown(venueForDay(day), day, record, streak.current, pct),
      runAs: 'USER',
    });
    await store.set(keys.play(day, userId), JSON.stringify({ ...record, shared: true }));
    res.json({ type: 'share', posted: true, message: 'Posted to the comments.' } satisfies ShareResponse);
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
      await store.set(keys.sub(userId), '1');
      res.json({ type: 'subscribe', ok: true } satisfies SubscribeResponse);
    } catch (e) {
      console.error('[subscribe] failed', e);
      res.status(500).json(err('Could not subscribe right now.'));
    }
  }),
);

app.post(
  '/internal/scheduler/new-day',
  wrap(async (_req, res) => {
    try {
      await createDayPost(currentDay());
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
      const id = await createDayPost(currentDay());
      res.json({ navigateTo: postUrl(id) } satisfies UiResponse);
    } catch (e) {
      console.error('[menu] post-today failed', e);
      res.json({ showToast: 'Could not create today’s Seating Chart post' } satisfies UiResponse);
    }
  }),
);

const topUp = (label: string) =>
  wrap(async (_req, res) => {
    try {
      const id = await createDayPost(currentDay());
      try {
        const post = await reddit.getPostById(id as `t3_${string}`);
        if (post.removed || post.spam) await post.approve();
      } catch (e) {
        console.error(`[${label}] approve check failed`, e);
      }
      console.log(`[${label}] day post ${id}`);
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
