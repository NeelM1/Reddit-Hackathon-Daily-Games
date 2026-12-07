import { context, createServer, getServerPort, reddit, redis, type TaskRequest } from '@devvit/web/server';
import type { UiResponse } from '@devvit/web/shared';
import { createApi, handleError } from './api';
import { demoGuess, GameError, readProgress, type GameStore } from './game';
import { expandPrivatePlaytest, findRedditCommunity, removeSource, scheduleSource, seedPrivatePlaytest, selectLivePuzzle } from './live-source';
import { MIN_POST_WORDS } from './source-length';
import { initializePlaytestPublishing, publishNext, publishStarter, queuePuzzle, selectSeries, toggleRecurringPublishing } from './publishing';
import { addResultsThread, submitGamePost, threadKey } from './reddit-post';

const progressKey = (id: string, player: string) => `reddactle:state:${id}:${player}`;
const playerExpiration = () => new Date(Date.now() + 30 * 86_400_000);

const store: GameStore = {
  async read(id, player) {
    return readProgress(await redis.get(progressKey(id, player)));
  },
  async update(id, player, change) {
    const key = progressKey(id, player);
    for (let attempt = 0; attempt < 6; attempt++) {
      const transaction = await redis.watch(key);
      let executed = false;
      try {
        const current = readProgress(await redis.get(key));
        change(current);
        await transaction.multi();
        await transaction.set(key, JSON.stringify(current), { expiration: playerExpiration() });
        const replies: unknown[] = await transaction.exec();
        executed = true;
        if (replies.length > 0 && replies[0] !== null) return current;
      } finally {
        if (!executed) await transaction.discard().catch(() => undefined);
      }
    }
    throw new GameError(409, 'Another update was in progress. Please try again.');
  },
};

const app = createApi({
  store,
  select(input) {
    const seriesId = context.postData?.seriesId;
    return typeof seriesId === 'number' ? selectSeries(input, seriesId) : selectLivePuzzle(input);
  },
  async findCommunity(name, selection) {
    if (selection.sample) {
      const sample = demoGuess(name);
      if (sample.members !== undefined) return sample;
    }
    return findRedditCommunity(name);
  },
  player: () => context.userId,
  async canShare() {
    return Boolean(context.postId && await redis.get(threadKey(context.postId)));
  },
  async share(id, player, text) {
    const postId = context.postId;
    if (!postId) throw new GameError(403, 'Open the game inside a Reddit post to share.');
    const parentId = await redis.get(threadKey(postId));
    if (!parentId?.startsWith('t1_')) throw new GameError(409, 'This post has no pinned results thread.');
    const key = `reddactle:share:${postId}:${id}:${player}`;
    const claim = await redis.set(key, 'pending', { nx: true, expiration: new Date(Date.now() + 120_000) });
    if (claim !== 'OK') {
      const previous = await redis.get(key);
      if (previous && previous !== 'pending') return previous;
      throw new GameError(409, 'Your result is being posted. Check the thread in a moment.');
    }

    let comment;
    try {
      comment = await reddit.submitComment({ id: parentId as `t1_${string}`, text, runAs: 'USER' });
    } catch (error) {
      console.error('Reddit comment submission failed', error);
      await redis.del(key);
      throw new GameError(502, 'Reddit could not post your result. Check your permissions and try again.');
    }
    await redis.set(key, comment.id, { expiration: playerExpiration() });
    return comment.id;
  },
});

async function createGamePost(subredditName: string): Promise<UiResponse> {
  const post = await submitGamePost(subredditName);
  const navigateTo = `https://www.reddit.com/comments/${post.id.slice(3)}`;
  return await addResultsThread(post.id)
    ? { navigateTo }
    : { navigateTo, showToast: 'Game post created. Result comments are unavailable.' };
}

async function requireModerator(): Promise<string> {
  const { subredditName, username, userId } = context;
  if (!subredditName || !username || !userId) throw new GameError(403, 'Open this menu as a subreddit moderator.');
  const moderators = await reddit.getModerators({ subredditName, username, limit: 1 }).all();
  if (!moderators.some(moderator => moderator.id === userId)) throw new GameError(403, 'Only subreddit moderators can do this.');
  return subredditName;
}

app.post<string, UiResponse>('/internal/menu/post-create', async (_req, res) => {
  res.json(await createGamePost(await requireModerator()));
});

app.post<string, UiResponse>('/internal/menu/schedule', async (_req, res) => {
  res.json({ showForm: { name: 'schedulePuzzle', form: {
    title: 'Schedule a Reddactle puzzle',
    acceptLabel: 'Schedule',
    fields: [
      { type: 'string', name: 'post', label: `Reddit post permalink (at least ${MIN_POST_WORDS} words in the body)`, required: true },
      { type: 'string', name: 'comment', label: 'Top-level comment permalink (optional)' },
      { type: 'string', name: 'date', label: 'UTC date, YYYY-MM-DD (blank for today)' },
      { type: 'boolean', name: 'permission', label: 'The authors of the selected content gave permission to use it in Reddactle', required: true },
    ],
  } } });
});

app.post<string, UiResponse>('/internal/menu/remove', async (_req, res) => {
  res.json({ showForm: { name: 'removePuzzle', form: {
    title: 'Remove a scheduled puzzle',
    acceptLabel: 'Remove',
    fields: [{ type: 'string', name: 'date', label: 'UTC date, YYYY-MM-DD (blank for today)' }],
  } } });
});

app.post<string, UiResponse>('/internal/menu/queue', async (_req, res) => {
  res.json({ showForm: { name: 'queuePuzzle', form: {
    title: 'Queue a puzzle for auto-posting',
    acceptLabel: 'Add to queue',
    fields: [
      { type: 'string', name: 'post', label: `Reddit post permalink (at least ${MIN_POST_WORDS} words in the body)`, required: true },
      { type: 'string', name: 'comment', label: 'Top-level comment permalink (optional)' },
      { type: 'boolean', name: 'permission', label: 'The authors gave permission to use their content in Reddactle', required: true },
    ],
  } } });
});

app.post<string, UiResponse>('/internal/menu/toggle-posting', async (_req, res) => {
  await requireModerator();
  const active = await toggleRecurringPublishing();
  res.json({ showToast: active ? '12-hour auto-posting is active.' : '12-hour auto-posting is paused.' });
});

function formValue(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

app.post<string, UiResponse, Record<string, unknown>>('/internal/forms/schedule', async (req, res) => {
  await requireModerator();
  try {
    if (req.body.permission !== true) throw new GameError(400, 'Confirm you have permission from the source authors.');
    const id = await scheduleSource(formValue(req.body.date), formValue(req.body.post), formValue(req.body.comment));
    res.json({ showToast: `Puzzle #${id} scheduled.` });
  } catch (error) {
    if (!(error instanceof GameError)) throw error;
    res.json({ showToast: error.message });
  }
});

app.post<string, UiResponse, Record<string, unknown>>('/internal/forms/remove', async (req, res) => {
  await requireModerator();
  try {
    const id = await removeSource(formValue(req.body?.date));
    res.json({ showToast: `Puzzle #${id} removed.` });
  } catch (error) {
    if (!(error instanceof GameError)) throw error;
    res.json({ showToast: error.message });
  }
});

app.post<string, UiResponse, Record<string, unknown>>('/internal/forms/queue', async (req, res) => {
  await requireModerator();
  try {
    if (req.body?.permission !== true) throw new GameError(400, 'Confirm you have permission from the source authors.');
    const id = await queuePuzzle(formValue(req.body.post), formValue(req.body.comment));
    res.json({ showToast: `Puzzle #${id} added to the publishing queue.` });
  } catch (error) {
    if (!(error instanceof GameError)) throw error;
    res.json({ showToast: error.message });
  }
});

app.post('/internal/scheduler/publish-starter', async (req, res) => {
  const id = (req.body as TaskRequest<{ id: number }> | undefined)?.data?.id;
  if (context.subredditName?.toLowerCase() === 'reddactle_dev' && typeof id === 'number') {
    await publishStarter(context.subredditName, id);
  }
  res.json({ status: 'ok' });
});

app.post('/internal/scheduler/publish-next', async (_req, res) => {
  if (context.subredditName) await publishNext(context.subredditName);
  res.json({ status: 'ok' });
});

app.post('/internal/triggers/install', async (_req, res) => {
  const name = context.subredditName;
  if (name?.endsWith('_dev') && (await reddit.getSubredditByName(name)).type === 'private') {
    const lock = 'reddactle:playtest-starter';
    if (await redis.set(lock, 'creating', { nx: true, expiration: new Date(Date.now() + 120_000) }) === 'OK') {
      try {
        await seedPrivatePlaytest(name);
        await createGamePost(name);
        await redis.set(lock, 'created');
      } catch (error) {
        await redis.del(lock);
        throw error;
      }
    }
  }
  if (name) await initializePlaytestPublishing(name);
  res.json({ status: 'ok' });
});

app.post('/internal/triggers/upgrade', async (_req, res) => {
  if (context.subredditName) {
    await initializePlaytestPublishing(context.subredditName);
    await expandPrivatePlaytest(context.subredditName);
  }
  res.json({ status: 'ok' });
});

app.use(handleError);

createServer(app).listen(getServerPort());
