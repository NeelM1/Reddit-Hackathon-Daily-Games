import express, { type NextFunction, type Request, type Response } from 'express';
import { context, createServer, getServerPort, reddit, redis } from '@devvit/web/server';
import type { TriggerResponse, UiResponse } from '@devvit/web/shared';
import type { DecideRequest, ErrorResponse, ShareRequest, ShareResponse } from '../shared/api';
import { currentSlot, isPlayable, normalizeSlot, shiftNumber, slotLabel, type SlotKey } from '../shared/dates';
import { generateShift } from '../shared/generator';
import { RULES } from '../shared/rules';
import { applyDecision, buildShift, keys, readPlay, readStreak, shareText, type Store } from '../shared/service';

const store: Store = {
  get: (k) => redis.get(k),
  set: async (k, v) => void (await redis.set(k, v)),
  zAdd: async (k, member, score) => void (await redis.zAdd(k, { member, score })),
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

/** The shift a request is about: explicit slot, else the post's slot, else the current one. */
const pickDate = (raw: unknown): SlotKey | null => {
  if (isPlayable(raw)) return raw;
  if (raw !== undefined && raw !== null && raw !== '') return null;
  const fromPost: unknown = normalizeSlot(context.postData ? Reflect.get(context.postData, 'date') : undefined);
  return isPlayable(fromPost) ? fromPost : currentSlot();
};

const who = async () => {
  const userId = context.userId ?? null;
  const username = userId ? ((await reddit.getCurrentUsername()) ?? null) : null;
  return { userId, username };
};

/* ───────── shift posts (every 12 hours) ───────── */

const textFallback = (date: SlotKey): string => {
  const shift = generateShift(date);
  return [
    `**Clearance #${shift.number} (${slotLabel(date)} UTC): X-ray screening shift**`,
    '',
    `Screen ${shift.trays.length} carry-on trays on a dual-energy X-ray scanner. Clear the clean ones, pull the rest for search and confiscate exactly the prohibited items.`,
    '',
    ...RULES.map((r) => `- **${r.title}:** ${r.limit}`),
    '',
    `This shift's bags: ${shift.trays.map((t) => t.bag.name).join('; ')}.`,
    '',
    'A new shift starts every 12 hours (00:00 and 12:00 UTC). Open this post on new Reddit or in the app to play.',
  ].join('\n');
};

const createShiftPost = async (date: SlotKey): Promise<string> => {
  // AM shifts may already have a post from before the 12-hour switch, stored under the plain date.
  const existing = (await redis.get(keys.post(date))) ?? (date.endsWith('-am') ? await redis.get(keys.post(date.slice(0, 10))) : undefined);
  if (existing) return existing;
  const subredditName = context.subredditName;
  if (!subredditName) throw new Error('subredditName missing from context');
  const post = await reddit.submitCustomPost({
    subredditName,
    title: `Clearance #${shiftNumber(date)} (${slotLabel(date)}): 5 trays, one shift. What gets through?`,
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
app.use(express.json({ limit: '16kb' }));

const wrap =
  (fn: (req: Request, res: Response) => Promise<void>) =>
  (req: Request, res: Response, next: NextFunction) => {
    fn(req, res).catch(next);
  };

app.get(
  '/api/shift',
  wrap(async (req, res) => {
    const date = pickDate(req.query.date);
    if (!date) {
      res.status(400).json(err('That shift is not available.'));
      return;
    }
    const { userId, username } = await who();
    res.json(await buildShift(store, date, userId, username));
  }),
);

app.post(
  '/api/tray/decide',
  wrap(async (req, res) => {
    const body = (req.body ?? {}) as Partial<DecideRequest>;
    const date = pickDate(body.date);
    if (!date) {
      res.status(400).json(err('That shift is not available.'));
      return;
    }
    const { userId, username } = await who();
    const out = await applyDecision(store, date, userId, username, body.trayIndex, body.action, body.confiscatedItemIds);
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
      res.status(401).json(err('Log in to post your shift report.'));
      return;
    }
    const body = (req.body ?? {}) as Partial<ShareRequest>;
    const date = pickDate(body.date);
    if (!date) {
      res.status(400).json(err('Bad request.'));
      return;
    }
    const record = await readPlay(store, date, userId);
    if (!record || record.completedAt === null) {
      res.status(400).json(err('Finish your shift first!'));
      return;
    }
    if (record.shared) {
      res.json({ type: 'share', posted: false, message: 'You already posted this shift report.' } satisfies ShareResponse);
      return;
    }
    const postId = context.postId ?? (await redis.get(keys.post(date)));
    if (!postId) {
      res.status(400).json(err('No post to comment on.'));
      return;
    }
    const streak = await readStreak(store, userId);
    await reddit.submitComment({ id: postId as `t3_${string}`, text: shareText(date, record.results, streak.current), runAs: 'USER' });
    await store.set(keys.play(date, userId), JSON.stringify({ ...record, shared: true }));
    res.json({ type: 'share', posted: true, message: 'Shift report posted to the thread!' } satisfies ShareResponse);
  }),
);

/* ───────── internal: scheduler, menu, triggers ───────── */

app.post(
  '/internal/scheduler/new-shift',
  wrap(async (_req, res) => {
    try {
      await createShiftPost(currentSlot());
    } catch (e) {
      console.error('[scheduler] new-shift failed', e);
    }
    res.json({});
  }),
);

app.post(
  '/internal/menu/post-today',
  wrap(async (_req, res) => {
    try {
      const id = await createShiftPost(currentSlot());
      res.json({ navigateTo: postUrl(id) } satisfies UiResponse);
    } catch (e) {
      console.error('[menu] post-today failed', e);
      res.json({ showToast: "Couldn't create the current Clearance post" } satisfies UiResponse);
    }
  }),
);

const topUp = (label: string) =>
  wrap(async (_req, res) => {
    try {
      const id = await createShiftPost(currentSlot());
      console.log(`[${label}] current shift post: ${id}`);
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
