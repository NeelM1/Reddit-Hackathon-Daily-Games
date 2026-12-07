import express, { type NextFunction, type Request, type Response } from 'express';
import { context, createServer, getServerPort, reddit, redis } from '@devvit/web/server';
import type { TriggerResponse, UiResponse } from '@devvit/web/shared';
import { caseInfo, dailyCase } from '../shared/artifacts';
import {
  boards, forge, getCase, getFake, keys, latestNum, markDaily, markFake, myFakes, nextFake, readFake, readMeta, readPlay,
  registerCase, shareText, utcDay, type Store,
} from '../shared/service';

const store: Store = {
  get: (k) => redis.get(k),
  set: async (k, v) => void (await redis.set(k, v)),
  del: async (k) => void (await redis.del(k)),
  incrBy: (k, by) => redis.incrBy(k, by),
  zAdd: async (k, member, score) => void (await redis.zAdd(k, { member, score })),
  zIncrBy: (k, member, by) => redis.zIncrBy(k, member, by),
  zScore: (k, m) => redis.zScore(k, m),
  zRange: (k, start, stop, rev) => redis.zRange(k, start, stop, { by: 'rank', reverse: !!rev }),
  zRevRank: async (k, m) => {
    const rank = await redis.zRank(k, m);
    if (rank === undefined) return undefined;
    return (await redis.zCard(k)) - 1 - rank;
  },
  zCard: (k) => redis.zCard(k),
  hSet: async (k, f, v) => void (await redis.hSet(k, { [f]: v })),
  hGet: (k, f) => redis.hGet(k, f),
  hIncrBy: (k, f, by) => redis.hIncrBy(k, f, by),
  hGetAll: (k) => redis.hGetAll(k),
};

const who = async () => {
  const userId = context.userId ?? null;
  const username = userId ? ((await reddit.getCurrentUsername()) ?? null) : null;
  return { userId, username };
};

const postField = (k: string): unknown => (context.postData ? Reflect.get(context.postData, k) : undefined);
const postUrl = (postId: string) => `https://www.reddit.com/r/${context.subredditName}/comments/${postId.replace(/^t3_/, '')}`;

/* ───────── posting ───────── */

const caseFallback = (num: number) => {
  const info = caseInfo(dailyCase(num));
  return [
    `**Forgery #${num}: ${info.label}**`,
    '',
    `Today's piece: ${info.title}. Three details on it are fake.`,
    '',
    'Use the loupe and the UV lamp to find all three. You get five marks, so think before you accuse. Beat the case to unlock the Forger\'s Workshop, where you fake a piece of your own for other Redditors to inspect.',
    '',
    'Open this post on new Reddit or in the Reddit app to play.',
  ].join('\n');
};

async function postNextCase(): Promise<{ num: number; postId: string } | null> {
  const lock = 'forgery:postlock';
  if (await redis.get(lock)) return null;
  await redis.set(lock, '1', { expiration: new Date(Date.now() + 60_000) });
  try {
    const subredditName = context.subredditName;
    if (!subredditName) throw new Error('subredditName missing from context');
    const num = (await latestNum(store)) + 1;
    const info = caseInfo(dailyCase(num));
    const post = await reddit.submitCustomPost({
      subredditName,
      title: `Forgery #${num}: ${info.label}. Three details are fake. Can you spot them?`,
      entry: 'default',
      postData: { num },
      textFallback: { text: caseFallback(num) },
    });
    await redis.set(keys.post(num), post.id);
    await registerCase(store, num);
    console.log(`[post] case #${num}: ${post.id}`);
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

async function postIfOverdue() {
  if ((await minutesSinceLatest()) < 24 * 60 + 15) return;
  try {
    await postNextCase();
  } catch (e) {
    console.error('[overdue] posting failed', e);
  }
}

/* ───────── app ───────── */

const app = express();
app.use(express.json({ limit: '64kb' }));

const wrap =
  (fn: (req: Request, res: Response) => Promise<void>) =>
  (req: Request, res: Response, next: NextFunction) => {
    fn(req, res).catch(next);
  };
const reply = (res: Response, [status, body]: [number, unknown]) => {
  res.status(status).json(body);
};

/** What this post is: an official case or a community forgery. */
app.get(
  '/api/boot',
  wrap(async (_req, res) => {
    await postIfOverdue();
    const latest = await latestNum(store);
    const latestPost = latest ? await redis.get(keys.post(latest)) : undefined;
    const fake = postField('fake');
    const { userId, username } = await who();
    const base = { latest, latestUrl: latestPost ? postUrl(latestPost) : null, loggedIn: !!userId, username };
    if (typeof fake === 'string') {
      const f = await readFake(store, fake);
      reply(res, [200, { ...base, type: 'fake', id: fake, forger: f?.authorName ?? null, kind: f?.kind ?? null }]);
      return;
    }
    const n = postField('num');
    const num = typeof n === 'number' && Number.isInteger(n) ? n : latest;
    const info = num ? caseInfo(dailyCase(num)) : null;
    const play = num && userId ? await readPlay(store, num, userId) : null;
    reply(res, [200, { ...base, type: 'case', num, kind: info?.kind ?? null, label: info?.label ?? null, done: !!play?.done, score: play?.score ?? null, found: play?.found.length ?? 0 }]);
  }),
);

app.get('/api/case', wrap(async (req, res) => {
  const { userId, username } = await who();
  reply(res, await getCase(store, userId, username, Number(req.query.num)));
}));
app.post('/api/case/mark', wrap(async (req, res) => {
  const { userId, username } = await who();
  const b = (req.body ?? {}) as Record<string, unknown>;
  reply(res, await markDaily(store, userId, username, Number(b.num), b));
}));
app.get('/api/fake', wrap(async (req, res) => reply(res, await getFake(store, (await who()).userId, String(req.query.id ?? '')))));
app.get('/api/fake/next', wrap(async (req, res) => {
  const skip = String(req.query.skip ?? '').split(',').filter(Boolean).slice(0, 50);
  reply(res, await nextFake(store, (await who()).userId, skip));
}));
app.post('/api/fake/mark', wrap(async (req, res) => {
  const { userId, username } = await who();
  const b = (req.body ?? {}) as Record<string, unknown>;
  reply(res, await markFake(store, userId, username, String(b.id ?? ''), b));
}));
app.post('/api/forge', wrap(async (req, res) => {
  const { userId, username } = await who();
  reply(res, await forge(store, userId, username, (req.body ?? {}) as Record<string, unknown>));
}));
app.get('/api/mine', wrap(async (_req, res) => reply(res, await myFakes(store, (await who()).userId))));
app.get('/api/boards', wrap(async (req, res) => reply(res, await boards(store, (await who()).userId, Number(req.query.num)))));

/** Puts a community forgery up as its own post (by the app, credited to the forger). One a day per user. */
app.post(
  '/api/forge/post',
  wrap(async (req, res) => {
    const { userId, username } = await who();
    if (!userId) return reply(res, [401, { error: 'Log in first.' }]);
    const id = String((req.body ?? {}).id ?? '');
    const f = await readFake(store, id);
    if (!f || f.author !== userId) return reply(res, [404, { error: 'Not your forgery.' }]);
    const existing = await redis.get(keys.fakePost(id));
    if (existing) return reply(res, [200, { url: postUrl(existing), message: 'Already posted.' }]);
    const dayKey = keys.postedToday(utcDay(), userId);
    if (await redis.get(dayKey)) return reply(res, [429, { error: 'You can post one forgery a day. Others still show up in the community queue.' }]);
    const subredditName = context.subredditName;
    if (!subredditName) return reply(res, [500, { error: 'No subreddit.' }]);
    const info = caseInfo({ kind: f.kind, seed: f.seed, flaws: f.flaws });
    const by = username ? `u/${username}` : 'a forger';
    const post = await reddit.submitCustomPost({
      subredditName,
      title: `Spot the fake: ${f.title || info.label} (forged by ${by}, ${f.flaws.length} altered detail${f.flaws.length > 1 ? 's' : ''})`,
      entry: 'default',
      postData: { fake: id },
      textFallback: { text: `**A community forgery by ${by}**\n\n${info.title}. ${f.flaws.length} detail${f.flaws.length > 1 ? 's were' : ' was'} altered. Find ${f.flaws.length > 1 ? 'them' : 'it'} with the loupe and UV lamp before you run out of marks.\n\nOpen this post on new Reddit or in the Reddit app to play.` },
    });
    await redis.set(keys.fakePost(id), post.id);
    await redis.set(dayKey, '1', { expiration: new Date(Date.now() + 36 * 3600_000) });
    reply(res, [200, { url: postUrl(post.id), message: 'Posted!' }]);
  }),
);

/** Comments the player's result on the case post, from their account. */
app.post(
  '/api/share',
  wrap(async (req, res) => {
    const { userId } = await who();
    if (!userId) return reply(res, [401, { error: 'Log in to share.' }]);
    const num = Number((req.body ?? {}).num);
    const play = await readPlay(store, num, userId);
    if (!play?.done) return reply(res, [400, { error: 'Finish the case first.' }]);
    const sharedKey = `forgery:shared:${num}:${userId}`;
    if (await redis.get(sharedKey)) return reply(res, [200, { message: 'Already shared.' }]);
    const postId = (await redis.get(keys.post(num))) ?? context.postId;
    if (!postId) return reply(res, [400, { error: 'No post for this case.' }]);
    await reddit.submitComment({ id: postId as `t3_${string}`, runAs: 'USER', text: shareText(num, play) });
    await redis.set(sharedKey, '1');
    reply(res, [200, { message: 'Posted to the comments!' }]);
  }),
);

/* ───────── internal ───────── */

app.post('/internal/scheduler/new-case', wrap(async (_req, res) => {
  try {
    if ((await minutesSinceLatest()) >= 60) await postNextCase();
  } catch (e) {
    console.error('[scheduler] failed', e);
  }
  res.json({});
}));

app.post('/internal/menu/post-next', wrap(async (_req, res) => {
  try {
    const made = await postNextCase();
    res.json(made ? ({ navigateTo: postUrl(made.postId) } satisfies UiResponse) : ({ showToast: 'A case is being posted right now, try again in a minute' } satisfies UiResponse));
  } catch (e) {
    console.error('[menu] post-next failed', e);
    res.json({ showToast: "Couldn't post the next case" } satisfies UiResponse);
  }
}));

const onInstallOrUpgrade = (label: string) =>
  wrap(async (_req, res) => {
    try {
      if (!(await latestNum(store))) await postNextCase();
      console.log(`[${label}] latest case: #${await latestNum(store)}`);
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
