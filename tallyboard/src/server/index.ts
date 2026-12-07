import express, { type NextFunction, type Request, type Response } from 'express';
import { context, createServer, getServerPort, reddit, redis } from '@devvit/web/server';
import type { TriggerResponse, UiResponse } from '@devvit/web/shared';
import type { DeclareRequest, ErrorResponse, MessageResponse } from '../shared/api';
import { addDays, boardNumber, EPOCH, isPlayableDay, today, type DayKey } from '../shared/dates';
import { puzzleFor, TIERS } from '../shared/puzzle';
import { applyDeclare, buildInit, flairText, keys, readPlay, readStreak, type Store } from '../shared/service';
import { shareMarkdown } from '../shared/share';

const store: Store = {
  get: (k) => redis.get(k),
  set: async (k, v) => void (await redis.set(k, v)),
  hSet: async (k, f, v) => void (await redis.hSet(k, { [f]: v })),
  hGetAll: async (k) => (await redis.hGetAll(k)) ?? {},
  hIncrBy: (k, f, by) => redis.hIncrBy(k, f, by),
};

const err = (message: string): ErrorResponse => ({ type: 'error', message });
const msg = (ok: boolean, message: string): MessageResponse => ({ type: 'message', ok, message });

/** The day a request is about: explicit date, else the post's date, else today. */
const pickDate = (raw: unknown): DayKey | null => {
  if (isPlayableDay(raw)) return raw;
  if (raw !== undefined && raw !== null && raw !== '') return null;
  const fromPost: unknown = context.postData ? Reflect.get(context.postData, 'date') : undefined;
  return isPlayableDay(fromPost) ? fromPost : today();
};

const who = async () => {
  const userId = context.userId ?? null;
  const username = userId ? ((await reddit.getCurrentUsername()) ?? null) : null;
  return { userId, username };
};

/* ───────── daily posts ───────── */

const textFallback = (date: DayKey): string => {
  const p = puzzleFor(date);
  return [
    `**Tallyboard #${p.number}: make ${p.target}** (${TIERS[p.tier].name})`,
    '',
    `Your six tiles: **${p.tiles.join('  ')}**`,
    '',
    'Combine tiles with + − × ÷ to hit the target. Use each tile at most once, keep every result a whole number above zero, and declare when you are as close as you can get.',
    '',
    'Dead on scores 10, within 5 scores 7, within 10 scores 5.',
    '',
    'A new board is dealt every day at 00:00 UTC. Open this post on new Reddit or in the Reddit app to play.',
  ].join('\n');
};

const createBoardPost = async (date: DayKey): Promise<string> => {
  const existing = await redis.get(keys.post(date));
  if (existing) return existing;
  const subredditName = context.subredditName;
  if (!subredditName) throw new Error('subredditName missing from context');
  const p = puzzleFor(date);
  const post = await reddit.submitCustomPost({
    subredditName,
    title: `Tallyboard #${boardNumber(date)}: can you make ${p.target}?`,
    entry: 'default',
    postData: { date },
    textFallback: { text: textFallback(date) },
  });
  await redis.set(keys.post(date), post.id);
  return post.id;
};

/** New subreddits often spam-filter app posts: approve any the filter caught. */
const surfacePost = async (id: string) => {
  try {
    const post = await reddit.getPostById(id as `t3_${string}`);
    if (post.removed || post.spam) await post.approve();
  } catch (e) {
    console.error(`[posts] ${id} lookup failed`, e);
  }
};

const ensureRecentPosts = async (count = 3): Promise<string[]> => {
  const ids: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = addDays(today(), -i);
    if (d < EPOCH) continue;
    const id = await createBoardPost(d);
    await surfacePost(id);
    ids.push(id);
  }
  return ids;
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
  '/api/init',
  wrap(async (req, res) => {
    const date = pickDate(req.query.date);
    if (!date) {
      res.status(400).json(err('That board hasn’t been dealt yet.'));
      return;
    }
    const { userId, username } = await who();
    res.json(await buildInit(store, date, userId, username));
  }),
);

app.post(
  '/api/declare',
  wrap(async (req, res) => {
    const { userId, username } = await who();
    if (!userId || !username) {
      res.status(401).json(err('Log in to declare.'));
      return;
    }
    const body = (req.body ?? {}) as Partial<DeclareRequest>;
    const date = pickDate(body.date);
    if (!date) {
      res.status(400).json(err('That board hasn’t been dealt yet.'));
      return;
    }
    const out = await applyDeclare(store, date, userId, body.moves, body.pick, body.ms);
    if (!out.ok) {
      res.status(out.status).json(err(out.message));
      return;
    }
    if (out.res.play.points > 0 && context.subredditName) {
      const text = flairText(out.res.play.points, out.res.streak.current);
      try {
        await reddit.setUserFlair({
          subredditName: context.subredditName,
          username,
          text,
          backgroundColor: out.res.play.points === 10 ? '#1B2DC8' : '#2F78B2',
          textColor: 'light',
        });
        out.res.flair = text;
      } catch (e) {
        console.error('[flair] failed', e);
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
      res.status(401).json(err('Log in to post your working.'));
      return;
    }
    const date = pickDate((req.body as { date?: unknown } | undefined)?.date);
    if (!date) {
      res.status(400).json(err('Bad request.'));
      return;
    }
    const play = await readPlay(store, date, userId);
    if (!play) {
      res.status(400).json(err('Declare first.'));
      return;
    }
    if (play.shared) {
      res.json(msg(false, 'Already on the thread.'));
      return;
    }
    const postId = context.postId ?? (await redis.get(keys.post(date)));
    if (!postId) {
      res.status(400).json(err('No post to comment on.'));
      return;
    }
    const p = puzzleFor(date);
    const streak = await readStreak(store, userId);
    await reddit.submitComment({
      id: postId as `t3_${string}`,
      text: shareMarkdown({ number: p.number, tier: p.tier, target: p.target, play, streak: streak.current }),
      runAs: 'USER',
    });
    await store.set(keys.play(date, userId), JSON.stringify({ ...play, shared: true }));
    res.json(msg(true, 'Posted to the thread.'));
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
    } catch (e) {
      // Reddit can refuse this user action (seen in playtest: "permission not granted").
      console.error('[subscribe] refused', e instanceof Error ? e.message : e);
      res.json(msg(false, `Couldn't join from here. Use the Join button on r/${context.subredditName ?? 'this subreddit'}.`));
      return;
    }
    res.json(msg(true, `Subscribed to r/${context.subredditName ?? 'this subreddit'}.`));
  }),
);

/* ───────── internal: scheduler, menu, triggers ───────── */

app.post(
  '/internal/scheduler/new-board',
  wrap(async (_req, res) => {
    try {
      await surfacePost(await createBoardPost(today()));
    } catch (e) {
      console.error('[scheduler] new-board failed', e);
    }
    res.json({});
  }),
);

app.post(
  '/internal/menu/post-today',
  wrap(async (_req, res) => {
    try {
      const id = await createBoardPost(today());
      res.json({ navigateTo: postUrl(id) } satisfies UiResponse);
    } catch (e) {
      console.error('[menu] post-today failed', e);
      res.json({ showToast: "Couldn't create today's board post" } satisfies UiResponse);
    }
  }),
);

const topUp = (label: string) =>
  wrap(async (_req, res) => {
    try {
      console.log(`[${label}] board posts: ${(await ensureRecentPosts()).join(', ')}`);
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
