import express, { type NextFunction, type Request, type Response } from 'express';
import { context, createServer, getServerPort, reddit, redis } from '@devvit/web/server';
import type { TriggerResponse, UiResponse } from '@devvit/web/shared';
import type { ErrorResponse, MessageResponse } from '../shared/api';
import { addDays, boardNumber, EPOCH, isPlayableDay, today } from '../shared/dates';
import { strokeCount } from '../shared/ink';
import { isPractice, puzzleByKey } from '../shared/puzzles';
import { applyGuess, applyHint, buildInit, flairText, keys, readPlay, readStreak, type Store } from '../shared/service';
import { shareMarkdown } from '../shared/share';
import { wordCount } from '../shared/text';

const store: Store = {
  get: (k) => redis.get(k),
  set: async (k, v) => void (await redis.set(k, v)),
  hSet: async (k, f, v) => void (await redis.hSet(k, { [f]: v })),
  hGetAll: async (k) => (await redis.hGetAll(k)) ?? {},
  hIncrBy: (k, f, by) => redis.hIncrBy(k, f, by),
};

const err = (message: string): ErrorResponse => ({ type: 'error', message });
const msg = (ok: boolean, message: string): MessageResponse => ({ type: 'message', ok, message });

/** The puzzle a request is about: explicit key, else the post's date, else today. */
const pickKey = (raw: unknown): string | null => {
  if (typeof raw === 'string' && (isPractice(raw) ? puzzleByKey(raw) : isPlayableDay(raw))) return raw;
  if (raw !== undefined && raw !== null && raw !== '') return null;
  const fromPost: unknown = context.postData ? Reflect.get(context.postData, 'date') : undefined;
  return isPlayableDay(fromPost) ? fromPost : today();
};

const who = async () => {
  const userId = context.userId ?? null;
  const username = userId ? ((await reddit.getCurrentUsername()) ?? null) : null;
  return { userId, username };
};

const num = (k: string) => String(boardNumber(k)).padStart(3, '0');

/* ───────── daily posts ───────── */

const textFallback = (date: string): string => {
  const p = puzzleByKey(date)!;
  return [
    `**Unprompt #${num(date)}**: a small AI was given a short prompt and drew a sketch. Guess the prompt.`,
    '',
    `Today's prompt is ${wordCount(p.prompt)} words long and the drawing has ${strokeCount(p.strokes)} strokes (category: ${p.category}).`,
    '',
    'You get five guesses. Each one is scored for similarity by the same text reader that steers the pen, and the first strokes the AI draws for your guess are laid over the target in red so you can compare.',
    '',
    'Sketches are drawn by PenGPT (Sam Greydanus, github.com/greydanus/pengpt, Apache-2.0). A new one every day at 00:00 UTC. Open this post on new Reddit or in the Reddit app to play.',
  ].join('\n');
};

const createDailyPost = async (date: string): Promise<string> => {
  const existing = await redis.get(keys.post(date));
  if (existing) return existing;
  const subredditName = context.subredditName;
  if (!subredditName) throw new Error('subredditName missing from context');
  const post = await reddit.submitCustomPost({
    subredditName,
    title: `Unprompt #${num(date)}: what was the AI told to draw?`,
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

const ensureRecentPosts = async (count = 2): Promise<string[]> => {
  const ids: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = addDays(today(), -i);
    if (d < EPOCH) continue;
    const id = await createDailyPost(d);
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
    const key = pickKey(req.query.key ?? req.query.date);
    if (!key) {
      res.status(400).json(err('That sketch hasn’t been plotted yet.'));
      return;
    }
    const { userId, username } = await who();
    res.json(await buildInit(store, key, userId, username));
  }),
);

app.post(
  '/api/guess',
  wrap(async (req, res) => {
    const { userId, username } = await who();
    if (!userId || !username) {
      res.status(401).json(err('Log in to guess.'));
      return;
    }
    const body = (req.body ?? {}) as { key?: unknown; text?: unknown };
    const key = pickKey(body.key);
    if (!key) {
      res.status(400).json(err('That sketch hasn’t been plotted yet.'));
      return;
    }
    const out = await applyGuess(store, key, userId, body.text);
    if (!out.ok) {
      res.status(out.status).json(err(out.message));
      return;
    }
    const play = out.res.play;
    if (play.status === 'won' && !isPractice(key) && context.subredditName) {
      const text = flairText(play.guesses.length, out.res.streak.current);
      try {
        await reddit.setUserFlair({ subredditName: context.subredditName, username, text, backgroundColor: '#18181B', textColor: 'light' });
        out.res.flair = text;
      } catch (e) {
        console.error('[flair] failed', e);
      }
    }
    res.json(out.res);
  }),
);

app.post(
  '/api/hint',
  wrap(async (req, res) => {
    const { userId } = await who();
    if (!userId) {
      res.status(401).json(err('Log in first.'));
      return;
    }
    const body = (req.body ?? {}) as { key?: unknown; which?: unknown };
    const key = pickKey(body.key);
    if (!key) {
      res.status(400).json(err('Bad request.'));
      return;
    }
    const out = await applyHint(store, key, userId, body.which);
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
    const key = pickKey((req.body as { key?: unknown } | undefined)?.key);
    if (!key || isPractice(key)) {
      res.status(400).json(err('Bad request.'));
      return;
    }
    const play = await readPlay(store, key, userId);
    if (!play || play.status === 'playing') {
      res.status(400).json(err('Finish the sketch first.'));
      return;
    }
    if (play.shared) {
      res.json(msg(false, 'Already in the comments.'));
      return;
    }
    const postId = context.postId ?? (await redis.get(keys.post(key)));
    if (!postId) {
      res.status(400).json(err('No post to comment on.'));
      return;
    }
    const streak = await readStreak(store, userId);
    await reddit.submitComment({
      id: postId as `t3_${string}`,
      text: shareMarkdown({ number: boardNumber(key), play, streak: streak.current }),
      runAs: 'USER',
    });
    await store.set(keys.play(key, userId), JSON.stringify({ ...play, shared: true }));
    res.json(msg(true, 'Posted to the comments.'));
  }),
);

app.post(
  '/api/subscribe',
  wrap(async (_req, res) => {
    if (!context.userId) {
      res.status(401).json(err('Log in to join.'));
      return;
    }
    try {
      await reddit.subscribeToCurrentSubreddit();
    } catch (e) {
      console.error('[subscribe] refused', e instanceof Error ? e.message : e);
      res.json(msg(false, `Couldn't join from here. Use the Join button on r/${context.subredditName ?? 'this subreddit'}.`));
      return;
    }
    res.json(msg(true, `Joined r/${context.subredditName ?? 'this subreddit'}.`));
  }),
);

/* ───────── internal: scheduler, menu, triggers ───────── */

app.post(
  '/internal/scheduler/new-sketch',
  wrap(async (_req, res) => {
    try {
      await surfacePost(await createDailyPost(today()));
    } catch (e) {
      console.error('[scheduler] new-sketch failed', e);
    }
    res.json({});
  }),
);

app.post(
  '/internal/menu/post-today',
  wrap(async (_req, res) => {
    try {
      const id = await createDailyPost(today());
      res.json({ navigateTo: postUrl(id) } satisfies UiResponse);
    } catch (e) {
      console.error('[menu] post-today failed', e);
      res.json({ showToast: "Couldn't create today's sketch post" } satisfies UiResponse);
    }
  }),
);

const topUp = (label: string) =>
  wrap(async (_req, res) => {
    try {
      console.log(`[${label}] sketch posts: ${(await ensureRecentPosts()).join(', ')}`);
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
