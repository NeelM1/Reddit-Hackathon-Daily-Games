import express, { type NextFunction, type Request, type Response } from 'express';
import { context, createServer, getServerPort, media, reddit, redis } from '@devvit/web/server';
import type { TriggerResponse, UiResponse } from '@devvit/web/shared';
import { FIND_MS, OPEN_MS, POST_EVERY_MS, PREP_MS, isNum, sceneFor } from '../shared/game';
import { avatarFromPng } from '../shared/avatar';
import {
  avatarFor, ballot, checkShareImage, finishFind, flag, keys, latestNum, openScenes, readMeta, registerScene, startFind, state, submit, top,
  type Store,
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
  hIncrBy: (k, f, by) => redis.hIncrBy(k, f, by),
  hSet: async (k, f, v) => void (await redis.hSet(k, { [f]: v })),
  hGetAll: (k) => redis.hGetAll(k),
};

const who = async () => {
  const userId = context.userId ?? null;
  const username = userId ? ((await reddit.getCurrentUsername()) ?? null) : null;
  return { userId, username };
};

const postNum = (): number | null => {
  const num = context.postData ? Reflect.get(context.postData, 'num') : undefined;
  return isNum(num) ? num : null;
};

const postUrl = (postId: string) => `https://www.reddit.com/r/${context.subredditName}/comments/${postId.replace(/^t3_/, '')}`;

/* ───────── posting ───────── */

const textFallback = (num: number) =>
  [
    `**Blend In #${num}: ${sceneFor(num).title}**`,
    '',
    `Everyone gets the same photo today. You hide in it as your own Reddit avatar: pick a spot, then sample colours from the picture and paint yourself until you vanish. You have ${PREP_MS / 60000} minutes.`,
    '',
    `Then you get three other Redditors' hides and ${FIND_MS / 1000} seconds to find each one.`,
    '',
    `The top 3 are the hides that got found the least. A new scene goes up every ${POST_EVERY_MS / 3600000} hours, and each stays open for ${OPEN_MS / 3600000}.`,
    '',
    'Open this post on new Reddit or in the Reddit app to play.',
  ].join('\n');

async function postNextScene(): Promise<{ num: number; postId: string } | null> {
  const lock = 'blendin:postlock';
  if (await redis.get(lock)) return null;
  await redis.set(lock, '1', { expiration: new Date(Date.now() + 60_000) });
  try {
    const subredditName = context.subredditName;
    if (!subredditName) throw new Error('subredditName missing from context');
    const num = (await latestNum(store)) + 1;
    const post = await reddit.submitCustomPost({
      subredditName,
      title: `Blend In #${num}: ${sceneFor(num).title}. Can you disappear here?`,
      entry: 'default',
      postData: { num },
      textFallback: { text: textFallback(num) },
    });
    await redis.set(keys.post(num), post.id);
    await registerScene(store, num);
    console.log(`[post] scene #${num}: ${post.id}`);
    return { num, postId: post.id };
  } finally {
    await redis.del(lock);
  }
}

async function minutesSinceLatest(): Promise<number> {
  const latest = await latestNum(store);
  const meta = latest ? await readMeta(store, latest) : null;
  return meta ? (Date.now() - meta.created) / 60000 : Infinity;
}

/** Scheduled job (every 12 hours): post the next scene, unless one went up in the last hour. */
async function scheduledPost(): Promise<void> {
  if ((await minutesSinceLatest()) < 60) return;
  await postNextScene();
}

/** Backup for the scheduler: if nothing went up for 12 hours (+15 min), the next visitor's request posts one. */
async function postIfOverdue(): Promise<void> {
  if ((await minutesSinceLatest()) < POST_EVERY_MS / 60000 + 15) return;
  try {
    await postNextScene();
  } catch (e) {
    console.error('[overdue] posting failed', e);
  }
}

/* ───────── app ───────── */

const app = express();
app.use(express.json({ limit: '6mb' }));

const wrap = (fn: (req: Request, res: Response) => Promise<void>) => (req: Request, res: Response, next: NextFunction) => {
  fn(req, res).catch(next);
};
const reply = (res: Response, [status, body]: [number, unknown]) => {
  res.status(status).json(body);
};
const needNum = (res: Response): number | null => {
  const num = postNum();
  if (num === null) res.status(410).json({ error: 'This post is not a Blend In scene.' });
  return num;
};

app.get('/api/state', wrap(async (_req, res) => {
  await postIfOverdue();
  const num = needNum(res);
  if (num === null) return;
  const { userId, username } = await who();
  const [status, body] = await state(store, userId, username, num);
  const open = [];
  for (const m of await openScenes(store)) {
    const id = await redis.get(keys.post(m.num));
    if (id) open.push({ num: m.num, url: postUrl(id), closes: m.closes, hidden: userId ? !!(await redis.get(keys.entry(m.num, userId))) : false });
  }
  res.status(status).json({ ...(body as object), openScenes: open });
}));

app.post('/api/submit', wrap(async (req, res) => {
  const num = needNum(res);
  if (num === null) return;
  const { userId, username } = await who();
  reply(res, await submit(store, userId, username, num, req.body ?? {}));
}));
/** The player's Reddit avatar as a hide body (null when they have none or it can't be fetched). */
const fetchAvatar = (username: string) => async () => {
  const url = await reddit.getSnoovatarUrl(username);
  if (!url) return null;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`avatar fetch ${res.status}`);
  return avatarFromPng(Buffer.from(await res.arrayBuffer()));
};
app.get('/api/avatar', wrap(async (_req, res) => {
  const { userId, username } = await who();
  const av = username ? await avatarFor(store, userId, fetchAvatar(username)) : null;
  res.json({ avatar: av });
}));
app.get('/api/ballot', wrap(async (req, res) => {
  const num = needNum(res);
  if (num === null) return;
  reply(res, await ballot(store, (await who()).userId, num, req.query.fresh === '1'));
}));
app.post('/api/find-start', wrap(async (req, res) => {
  const num = needNum(res);
  if (num === null) return;
  reply(res, await startFind(store, (await who()).userId, num, req.body ?? {}));
}));
app.post('/api/find-result', wrap(async (req, res) => reply(res, await finishFind(store, (await who()).userId, req.body ?? {}))));
app.post('/api/flag', wrap(async (req, res) => reply(res, await flag(store, (await who()).userId, req.body ?? {}))));
app.get('/api/top', wrap(async (req, res) => reply(res, await top(store, Number(req.query.num)))));

/** Posts "find me" art (the scene with you hidden in it) as a comment, from the user's account. */
app.post('/api/share', wrap(async (req, res) => {
  const num = needNum(res);
  if (num === null) return;
  const { userId } = await who();
  if (!userId) return reply(res, [401, { error: 'Log in to share.' }]);
  if (!(await redis.get(keys.entry(num, userId)))) return reply(res, [400, { error: 'Hide first.' }]);
  if (await redis.get(keys.shared(num, userId))) return reply(res, [200, { posted: false, message: 'You already posted your hide.' }]);
  const bad = checkShareImage((req.body ?? {}).image);
  if (bad) return reply(res, [400, { error: bad }]);
  const postId = context.postId ?? (await redis.get(keys.post(num)));
  if (!postId) return reply(res, [400, { error: "This scene's post isn't up yet." }]);
  const uploaded = await media.upload({ url: (req.body as { image: string }).image, type: 'image' });
  const comment = await reddit.submitComment({
    id: postId as `t3_${string}`,
    runAs: 'USER',
    richtext: {
      document: [
        { e: 'par', c: [{ e: 'text', t: `I'm hiding in scene #${num}. Can you find me?` }] },
        { e: 'par', c: [{ e: 'img', mediaUrl: uploaded.mediaUrl, c: 'Find me' }] },
      ],
    },
  });
  await redis.set(keys.shared(num, userId), comment.id);
  reply(res, [200, { posted: true, message: 'Posted to the comments!' }]);
}));

/* ───────── internal ───────── */

app.post('/internal/scheduler/new-scene', wrap(async (_req, res) => {
  try {
    await scheduledPost();
  } catch (e) {
    console.error('[scheduler] daily post failed', e);
  }
  res.json({});
}));

app.post('/internal/menu/post-next', wrap(async (_req, res) => {
  try {
    const made = await postNextScene();
    res.json(made ? ({ navigateTo: postUrl(made.postId) } satisfies UiResponse) : ({ showToast: 'A scene is being posted right now, try again in a minute' } satisfies UiResponse));
  } catch (e) {
    console.error('[menu] post-next failed', e);
    res.json({ showToast: "Couldn't post the next scene" } satisfies UiResponse);
  }
}));

const onInstallOrUpgrade = (label: string) => wrap(async (_req, res) => {
  try {
    if (!(await openScenes(store)).length) await postNextScene();
    console.log(`[${label}] latest scene: #${await latestNum(store)}`);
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
