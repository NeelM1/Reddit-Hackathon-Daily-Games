import express, { type NextFunction, type Request, type Response } from 'express';
import { context, createServer, getServerPort, reddit, redis } from '@devvit/web/server';
import type { TriggerResponse, UiResponse } from '@devvit/web/shared';
import type { ErrorResponse, PackRequest, ShareRequest, ShareResponse } from '../shared/api';
import { describe, plainText } from '../shared/engine/constraints';
import { addSlots, currentSlot, EPOCH, isPlayableSlot, normalizeSlot, puzzleNumber, type SlotKey } from '../shared/engine/dates';
import { applyPack, buildInit, keys, puzzleFor, readPlay, readStreak, type Store } from '../shared/service';
import { shareMarkdown } from '../shared/share';

const store: Store = {
  get: (k) => redis.get(k),
  set: async (k, v) => void (await redis.set(k, v)),
  zAdd: async (k, member, score) => void (await redis.zAdd(k, { member, score })),
  zRank: (k, m) => redis.zRank(k, m),
  zTop: (k, n) => redis.zRange(k, 0, n - 1, { by: 'rank' }),
  zCard: (k) => redis.zCard(k),
};

const err = (message: string): ErrorResponse => ({ type: 'error', message });

/** The day a request is about: explicit date, else the post's date, else today. */
const pickDate = (raw: unknown): SlotKey | null => {
  if (isPlayableSlot(raw)) return raw;
  if (raw !== undefined && raw !== null && raw !== '') return null;
  const fromPost: unknown = normalizeSlot(context.postData ? Reflect.get(context.postData, 'date') : undefined);
  return isPlayableSlot(fromPost) ? fromPost : currentSlot();
};

const who = async () => {
  const userId = context.userId ?? null;
  const username = userId ? ((await reddit.getCurrentUsername()) ?? null) : null;
  return { userId, username };
};

/* ───────── daily posts ───────── */

const textFallback = (date: SlotKey): string => {
  const p = puzzleFor(date);
  return [
    `**Stowaway #${p.number}: pack today's case**`,
    '',
    `Fit all ${p.items.length} items into a 5×5 suitcase while following every rule:`,
    '',
    ...p.constraints.map((c) => `- ${plainText(describe(c, p.items).rule)}`),
    '',
    `Items: ${p.items.map((i) => i.name).join(', ')}.`,
    '',
    'You only get one PACK per case. A new case drops every 12 hours (00:00 and 12:00 UTC). Open this post on new Reddit or in the app to play.',
  ].join('\n');
};

const createCasePost = async (date: SlotKey): Promise<string> => {
  const existing = await redis.get(keys.post(date));
  if (existing) return existing;
  const subredditName = context.subredditName;
  if (!subredditName) throw new Error('subredditName missing from context');
  const post = await reddit.submitCustomPost({
    subredditName,
    title: `Stowaway #${puzzleNumber(date)}: can you pack this case?`,
    entry: 'default',
    postData: { date },
    textFallback: { text: textFallback(date) },
  });
  await redis.set(keys.post(date), post.id);
  return post.id;
};

/** How many recent cases to make sure have posts (oldest first, so the newest lands on top). */
const BACKFILL = 6;

const ensureRecentPosts = async (count = BACKFILL): Promise<string[]> => {
  const now = currentSlot();
  const ids: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const slot = addSlots(now, -i);
    if (slot < EPOCH) continue;
    ids.push(await createCasePost(slot));
  }
  await surfacePosts(ids);
  return ids;
};

/**
 * New subreddits often spam-filter a burst of app posts. Read each case post back, log its
 * state, and approve any the filter caught so players can actually see it.
 */
const surfacePosts = async (ids: readonly string[]): Promise<void> => {
  for (const id of ids) {
    try {
      const post = await reddit.getPostById(id as `t3_${string}`);
      const state = `removed=${post.removed} spam=${post.spam} approved=${post.approved} by=${post.removedByCategory ?? '-'}`;
      if (post.removed || post.spam) {
        await post.approve();
        console.log(`[posts] ${id} "${post.title}" ${state} -> approved`);
      } else {
        console.log(`[posts] ${id} "${post.title}" ${state} ${post.permalink}`);
      }
    } catch (e) {
      console.error(`[posts] ${id} lookup failed`, e);
    }
  }
};

const postUrl = (postId: string) =>
  `https://www.reddit.com/r/${context.subredditName}/comments/${postId.replace(/^t3_/, '')}`;

/* ───────── app ───────── */

const app = express();
app.use(express.json({ limit: '32kb' }));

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
      res.status(400).json(err('That puzzle is not available.'));
      return;
    }
    const { userId, username } = await who();
    res.json(await buildInit(store, date, userId, username));
  }),
);

app.post(
  '/api/pack',
  wrap(async (req, res) => {
    const { userId, username } = await who();
    if (!userId || !username) {
      res.status(401).json(err('Log in to lock in your pack.'));
      return;
    }
    const body = (req.body ?? {}) as Partial<PackRequest>;
    const date = pickDate(body.date);
    if (!date) {
      res.status(400).json(err('That puzzle is not available.'));
      return;
    }
    const out = await applyPack(store, date, userId, username, body.placements, body.elapsedMs);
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
    const body = (req.body ?? {}) as Partial<ShareRequest>;
    const date = pickDate(body.date);
    if (!date) {
      res.status(400).json(err('Bad request.'));
      return;
    }
    const record = await readPlay(store, date, userId);
    if (!record) {
      res.status(400).json(err('Pack your case first!'));
      return;
    }
    if (record.shared) {
      res.json({ type: 'share', posted: false, message: 'You already posted this result.' } satisfies ShareResponse);
      return;
    }
    const postId = context.postId ?? (await redis.get(keys.post(date)));
    if (!postId) {
      res.status(400).json(err('No post to comment on.'));
      return;
    }
    const puzzle = puzzleFor(date);
    const streak = await readStreak(store, userId);
    await reddit.submitComment({
      id: postId as `t3_${string}`,
      text: shareMarkdown({
        number: puzzle.number,
        passed: record.passed,
        elapsedMs: record.elapsedMs,
        streak: streak.current,
        items: puzzle.items,
        placements: record.placements,
      }),
      runAs: 'USER',
    });
    await store.set(keys.play(date, userId), JSON.stringify({ ...record, shared: true }));
    res.json({ type: 'share', posted: true, message: 'Posted to the thread!' } satisfies ShareResponse);
  }),
);

/* ───────── internal: scheduler, menu, triggers ───────── */

app.post(
  '/internal/scheduler/new-case',
  wrap(async (_req, res) => {
    try {
      const slot = currentSlot();
      const id = await createCasePost(slot);
      console.log(`[scheduler] new-case ${slot} #${puzzleNumber(slot)} -> ${id}`);
    } catch (e) {
      console.error('[scheduler] new-case failed', e);
    }
    res.json({});
  }),
);

app.post(
  '/internal/menu/post-today',
  wrap(async (_req, res) => {
    try {
      const id = await createCasePost(currentSlot());
      res.json({ navigateTo: postUrl(id) } satisfies UiResponse);
    } catch (e) {
      console.error('[menu] post-today failed', e);
      res.json({ showToast: "Couldn't create the current Stowaway post" } satisfies UiResponse);
    }
  }),
);

app.post(
  '/internal/menu/post-recent',
  wrap(async (_req, res) => {
    try {
      const ids = await ensureRecentPosts();
      res.json({ showToast: `The last ${ids.length} cases are posted.` } satisfies UiResponse);
    } catch (e) {
      console.error('[menu] post-recent failed', e);
      res.json({ showToast: "Couldn't post the recent cases" } satisfies UiResponse);
    }
  }),
);

/** Install and every upgrade (including each playtest reload) top up the most recent cases. */
const topUp = (label: string) =>
  wrap(async (_req, res) => {
    try {
      const ids = await ensureRecentPosts();
      console.log(`[${label}] recent case posts: ${ids.join(', ')}`);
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
