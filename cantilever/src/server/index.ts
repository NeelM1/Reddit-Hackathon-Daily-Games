import express, { type NextFunction, type Request, type Response } from 'express';
import { context, createServer, getServerPort, reddit, redis } from '@devvit/web/server';
import type { TriggerResponse, UiResponse } from '@devvit/web/shared';
import type { ArchiveResponse, AttemptResponse, ErrorResponse, ShareResponse, SubscribeResponse } from '../shared/api';
import { isPlayable, todayKey, type DayKey } from '../shared/dates';
import { buildDay, keys, lockIn, postTitle, readArchive, readMe, readRecord, readStreak, recordAttempt, shareText, textFallback, type Store } from '../shared/service';

const store: Store = {
  get: (k) => redis.get(k),
  set: async (k, v) => void (await redis.set(k, v)),
  zAdd: async (k, member, score) => void (await redis.zAdd(k, { member, score })),
  zScore: (k, m) => redis.zScore(k, m),
  zRevRank: async (k, m) => {
    const rank = await redis.zRank(k, m);
    if (rank === undefined) return undefined;
    const card = await redis.zCard(k);
    return card - 1 - rank;
  },
  zTop: (k, n) => redis.zRange(k, 0, n - 1, { by: 'rank', reverse: true }),
  zCard: (k) => redis.zCard(k),
};

const err = (message: string): ErrorResponse => ({ type: 'error', message });

/** Explicit date (archive), else the post's date, else today. */
const pickDate = (raw: unknown): DayKey | null => {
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

const setFlair = async (username: string, text: string): Promise<void> => {
  const subredditName = context.subredditName;
  if (!subredditName) return;
  try {
    await reddit.setUserFlair({ subredditName, username, text, backgroundColor: '#3D405B', textColor: 'light' });
  } catch (e) {
    console.warn('[flair] failed', e instanceof Error ? e.message : e);
  }
};

/* ───────── daily posts ───────── */

const createDayPost = async (date: DayKey): Promise<string> => {
  const existing = await redis.get(keys.post(date));
  if (existing) return existing;
  const subredditName = context.subredditName;
  if (!subredditName) throw new Error('subredditName missing from context');
  const post = await reddit.submitCustomPost({
    subredditName,
    title: postTitle(date),
    entry: 'default',
    postData: { date },
    textFallback: { text: textFallback(date) },
  });
  await redis.set(keys.post(date), post.id);
  return post.id;
};

const postUrl = (postId: string) => `https://www.reddit.com/r/${context.subredditName}/comments/${postId.replace(/^t3_/, '')}`;

/* ───────── app ───────── */

const app = express();
app.use(express.json({ limit: '24kb' }));

const wrap =
  (fn: (req: Request, res: Response) => Promise<void>) =>
  (req: Request, res: Response, next: NextFunction) => {
    fn(req, res).catch(next);
  };

const bodyDate = (req: Request): DayKey | null => pickDate((req.body as { date?: unknown } | undefined)?.date);

app.get(
  '/api/day',
  wrap(async (req, res) => {
    const date = pickDate(req.query.date);
    if (!date) {
      res.status(400).json(err('That day is not in the archive.'));
      return;
    }
    const { userId, username } = await who();
    res.json(await buildDay(store, date, userId, username));
  }),
);

app.get(
  '/api/archive',
  wrap(async (_req, res) => {
    const { userId } = await who();
    res.json({ type: 'archive', days: await readArchive(store, userId) } satisfies ArchiveResponse);
  }),
);

app.post(
  '/api/attempt',
  wrap(async (req, res) => {
    const date = bodyDate(req);
    if (!date) {
      res.status(400).json(err('Bad day.'));
      return;
    }
    const { userId } = await who();
    res.json({ type: 'attempt', attempts: await recordAttempt(store, date, userId) } satisfies AttemptResponse);
  }),
);

app.post(
  '/api/lock',
  wrap(async (req, res) => {
    const date = bodyDate(req);
    if (!date) {
      res.status(400).json(err('Bad day.'));
      return;
    }
    const { userId, username } = await who();
    const out = await lockIn(store, date, userId, username, (req.body as { blocks?: unknown }).blocks);
    if (!out.ok) {
      res.status(out.status).json(err(out.message));
      return;
    }
    if (out.flair && username) await setFlair(username, out.flair);
    res.json(out.res);
  }),
);

app.post(
  '/api/share',
  wrap(async (req, res) => {
    const { userId } = await who();
    if (!userId) {
      res.status(401).json(err('Log in to post your tower.'));
      return;
    }
    const date = bodyDate(req);
    if (!date) {
      res.status(400).json(err('Bad day.'));
      return;
    }
    const me = await readMe(store, date, userId);
    if (me.best === null) {
      res.status(400).json(err('Lock in a tower first.'));
      return;
    }
    if (me.shared) {
      res.json({ type: 'share', posted: false, message: 'Already posted. Retry for higher and post again tomorrow.' } satisfies ShareResponse);
      return;
    }
    const postId = (await redis.get(keys.post(date))) ?? context.postId;
    if (!postId) {
      res.status(400).json(err('No post to comment on.'));
      return;
    }
    const [record, streak] = await Promise.all([readRecord(store, date), readStreak(store, userId)]);
    await reddit.submitComment({ id: postId as `t3_${string}`, text: shareText(date, me, record, streak), runAs: 'USER' });
    await store.set(keys.me(date, userId), JSON.stringify({ ...me, shared: true }));
    res.json({ type: 'share', posted: true, message: 'Posted to the comments.' } satisfies ShareResponse);
  }),
);

app.post(
  '/api/subscribe',
  wrap(async (_req, res) => {
    if (!context.userId) {
      res.status(401).json(err('Log in to subscribe.'));
      return;
    }
    try {
      await reddit.subscribeToCurrentSubreddit();
      res.json({ type: 'subscribe', ok: true, message: `Subscribed to r/${context.subredditName}. See you tomorrow.` } satisfies SubscribeResponse);
    } catch (e) {
      console.warn('[subscribe] failed', e);
      res.status(500).json(err("Couldn't subscribe right now."));
    }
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
      res.json({ showToast: "Couldn't create today's Cantilever post" } satisfies UiResponse);
    }
  }),
);

const topUp = (label: string) =>
  wrap(async (_req, res) => {
    try {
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
