import express, { type NextFunction, type Request, type Response } from 'express';
import { context, createServer, getServerPort, media, reddit, redis } from '@devvit/web/server';
import type { TriggerResponse, UiResponse } from '@devvit/web/shared';
import { OPEN_MS, isNum } from '../shared/game';
import {
  ballot, checkShareImage, flag, keys, lastClosed, latestNum, markResultSeen, mine, openBlotches, readDrawing, readMeta,
  registerBlotch, shareTitle, state, submit, top, vote, type Store,
} from '../shared/service';

const store: Store = {
  get: (k) => redis.get(k),
  set: async (k, v, ttl) => void (await redis.set(k, v, ttl ? { expiration: new Date(Date.now() + ttl * 1000) } : undefined)),
  del: async (k) => void (await redis.del(k)),
  zAdd: async (k, member, score) => void (await redis.zAdd(k, { member, score })),
  zIncrBy: (k, member, by) => redis.zIncrBy(k, member, by),
  zScore: (k, m) => redis.zScore(k, m),
  zRem: async (k, m) => void (await redis.zRem(k, [m])),
  zRange: (k, start, stop, rev) => redis.zRange(k, start, stop, { by: 'rank', reverse: !!rev }),
  zRevRank: async (k, m) => {
    const rank = await redis.zRank(k, m);
    if (rank === undefined) return undefined;
    return (await redis.zCard(k)) - 1 - rank;
  },
  zCard: (k) => redis.zCard(k),
  hSet: async (k, f, v) => void (await redis.hSet(k, { [f]: v })),
  hGetAll: (k) => redis.hGetAll(k),
};

const who = async () => {
  const userId = context.userId ?? null;
  const username = userId ? ((await reddit.getCurrentUsername()) ?? null) : null;
  return { userId, username };
};

/**
 * The Blotch number of the open post: postData.num, or postData.day on the first post
 * (made by the date-based version). Retired "extra game" posts (postData.n) map to null.
 */
const postNum = (): number | null => {
  const get = (k: string): unknown => (context.postData ? Reflect.get(context.postData, k) : undefined);
  if (get('n')) return null;
  const num = get('num') ?? get('day');
  return isNum(num) ? num : null;
};

const postUrl = (postId: string) => `https://www.reddit.com/r/${context.subredditName}/comments/${postId.replace(/^t3_/, '')}`;

/* ───────── posting (automatic) ───────── */

const textFallback = (num: number) =>
  [
    `**Blotch #${num}: three new squiggles**`,
    '',
    "Everyone gets the same pink, blue and orange squiggles. Drag and spin them, then draw around them with a limited pot of ink (no undo!) to make a picture. Give it a name, then vote on everyone else's.",
    '',
    `Pictures are ranked by how often they get picked. Each Blotch stays open for ${OPEN_MS / 3600000} hours, then the results are in.`,
    '',
    'Open this post on new Reddit or in the Reddit app to play.',
  ].join('\n');

/** Posts the next numbered Blotch. A short lock keeps two callers from posting the same number. */
async function postNextBlotch(): Promise<{ num: number; postId: string } | null> {
  const lock = 'blotch:postlock';
  if (await redis.get(lock)) return null;
  await redis.set(lock, '1', { expiration: new Date(Date.now() + 60_000) });
  try {
    const subredditName = context.subredditName;
    if (!subredditName) throw new Error('subredditName missing from context');
    const num = (await latestNum(store)) + 1;
    const post = await reddit.submitCustomPost({
      subredditName,
      title: `Blotch #${num}: three new squiggles. What can you make?`,
      entry: 'default',
      postData: { num },
      textFallback: { text: textFallback(num) },
    });
    await redis.set(keys.post(num), post.id);
    await registerBlotch(store, num);
    console.log(`[post] Blotch #${num}: ${post.id}`);
    return { num, postId: post.id };
  } finally {
    await redis.del(lock);
  }
}

/** Minutes since the newest Blotch was posted (Infinity if none). */
async function minutesSinceLatest(): Promise<number> {
  const latest = await latestNum(store);
  const meta = latest ? await readMeta(store, latest) : null;
  return meta ? (Date.now() - meta.created) / 60000 : Infinity;
}

/** Daily job: post the next Blotch (skips if one went up in the last hour). */
async function dailyPost(): Promise<void> {
  if ((await minutesSinceLatest()) < 60) return;
  await postNextBlotch();
}

/** Backup for the scheduler: if nothing has been posted for a day, the next visitor's request posts one. */
async function postIfOverdue(): Promise<void> {
  if ((await minutesSinceLatest()) < OPEN_MS / 60000 + 15) return;
  try {
    await postNextBlotch();
  } catch (e) {
    console.error('[overdue] posting failed', e);
  }
}

/* ───────── app ───────── */

const app = express();
app.use(express.json({ limit: '5mb' }));

const wrap =
  (fn: (req: Request, res: Response) => Promise<void>) =>
  (req: Request, res: Response, next: NextFunction) => {
    fn(req, res).catch(next);
  };

const reply = (res: Response, [status, body]: [number, unknown]) => {
  res.status(status).json(body);
};

/** The post's Blotch, or a 410 for posts that aren't a numbered Blotch. */
const needNum = (res: Response): number | null => {
  const num = postNum();
  if (num === null) res.status(410).json({ error: 'This post is no longer a Blotch. Head to the newest Blotch post.' });
  return num;
};

app.get(
  '/api/state',
  wrap(async (_req, res) => {
    await postIfOverdue();
    const num = needNum(res);
    if (num === null) return;
    const { userId, username } = await who();
    const [status, body] = await state(store, userId, username, num);
    const open = [];
    for (const m of await openBlotches(store)) {
      const id = await redis.get(keys.post(m.num));
      if (!id) continue;
      open.push({ num: m.num, url: postUrl(id), closes: m.closes, entered: userId ? !!(await redis.get(keys.entry(m.num, userId))) : false });
    }
    const latest = await latestNum(store);
    const latestPost = latest ? await redis.get(keys.post(latest)) : undefined;
    res.status(status).json({ ...(body as object), openBlotches: open, lastClosed: await lastClosed(store), latestUrl: latestPost ? postUrl(latestPost) : null });
  }),
);

app.post('/api/submit', wrap(async (req, res) => {
  const num = needNum(res);
  if (num === null) return;
  const { userId, username } = await who();
  reply(res, await submit(store, userId, username, num, req.body ?? {}));
}));
app.get('/api/ballot', wrap(async (_req, res) => {
  const num = needNum(res);
  if (num === null) return;
  reply(res, await ballot(store, (await who()).userId, num));
}));
app.post('/api/vote', wrap(async (req, res) => reply(res, await vote(store, (await who()).userId, req.body ?? {}))));
app.post('/api/flag', wrap(async (req, res) => reply(res, await flag(store, (await who()).userId, req.body ?? {}))));
app.post('/api/result-seen', wrap(async (req, res) => reply(res, await markResultSeen(store, (await who()).userId, (req.body ?? {}).num))));
app.get('/api/mine', wrap(async (_req, res) => reply(res, await mine(store, (await who()).userId))));
app.get('/api/top', wrap(async (req, res) => reply(res, await top(store, Number(req.query.num)))));

/** Posts the user's picture as a comment on this Blotch's post, from their account. */
app.post(
  '/api/share',
  wrap(async (req, res) => {
    const num = needNum(res);
    if (num === null) return;
    const { userId } = await who();
    if (!userId) return reply(res, [401, { error: 'Log in to share.' }]);
    const entryId = await redis.get(keys.entry(num, userId));
    const entry = entryId ? await readDrawing(store, entryId) : null;
    if (!entry) return reply(res, [400, { error: 'Enter a picture first.' }]);
    if (await redis.get(keys.shared(num, userId))) return reply(res, [200, { posted: false, message: 'You already shared it in the comments.' }]);
    const bad = checkShareImage((req.body ?? {}).image);
    if (bad) return reply(res, [400, { error: bad }]);
    const postId = context.postId ?? (await redis.get(keys.post(num)));
    if (!postId) return reply(res, [400, { error: "This Blotch's post isn't up yet." }]);
    const uploaded = await media.upload({ url: (req.body as { image: string }).image, type: 'image' });
    const comment = await reddit.submitComment({
      id: postId as `t3_${string}`,
      runAs: 'USER',
      richtext: {
        document: [
          { e: 'par', c: [{ e: 'text', t: `My Blotch #${num}: ${shareTitle(entry)}` }] },
          { e: 'par', c: [{ e: 'img', mediaUrl: uploaded.mediaUrl, c: shareTitle(entry) }] },
        ],
      },
    });
    await redis.set(keys.shared(num, userId), comment.id);
    reply(res, [200, { posted: true, message: 'Posted to the comments!', url: postUrl(postId) }]);
  }),
);

/* ───────── internal: scheduler, menu, triggers ───────── */

app.post(
  '/internal/scheduler/new-day',
  wrap(async (_req, res) => {
    try {
      await dailyPost();
    } catch (e) {
      console.error('[scheduler] daily post failed', e);
    }
    res.json({});
  }),
);

app.post(
  '/internal/menu/post-next',
  wrap(async (_req, res) => {
    try {
      const made = await postNextBlotch();
      res.json(made ? ({ navigateTo: postUrl(made.postId) } satisfies UiResponse) : ({ showToast: 'A Blotch is being posted right now, try again in a minute' } satisfies UiResponse));
    } catch (e) {
      console.error('[menu] post-next failed', e);
      res.json({ showToast: "Couldn't post the next Blotch" } satisfies UiResponse);
    }
  }),
);

const onInstallOrUpgrade = (label: string) =>
  wrap(async (_req, res) => {
    try {
      if (!(await openBlotches(store)).length) await postNextBlotch();
      console.log(`[${label}] latest Blotch: #${await latestNum(store)}`);
    } catch (e) {
      console.error(`[${label}] failed`, e);
    }
    res.json({} satisfies TriggerResponse);
  });
app.post('/internal/triggers/on-app-install', onInstallOrUpgrade('install'));
app.post('/internal/triggers/on-app-upgrade', onInstallOrUpgrade('upgrade'));

app.use((e: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error('[server] unhandled', e);
  res.status(500).json({ error: 'Something went wrong.' });
});

createServer(app).listen(getServerPort());
