import { context, reddit, redis, scheduler } from '@devvit/web/server';
import { automaticPuzzle } from './data/automatic-puzzles';
import { puzzles, type Puzzle } from './data/puzzles';
import { demoGuess, demoPuzzle, GameError, preparePuzzle, validPuzzleId, type PuzzleSelection } from './game';
import { approveSource, loadApprovedSource, type Source } from './live-source';
import { addResultsThread, seriesTitle, submitGamePost, type GamePostId } from './reddit-post';
import { countPostWords, MIN_POST_WORDS } from './source-length';

const publishedKey = 'reddactle:series:published';
const queueKey = 'reddactle:series:queue';
const automaticKey = 'reddactle:series:automatic';
const sequenceKey = 'reddactle:series:last-id';
const publicationJob = 'publish-next';
const starterJob = 'publish-starter';
const pausedKey = 'reddactle:series:paused';
const twelveHoursMs = 12 * 60 * 60 * 1000;
export const publishingCron = '0 0,12 * * *';
export const starterIds = [1, 2, 3, 4, 5] as const;
const sampleCount = puzzles.length;
type QueuedPuzzle = { id: number; source: Source };

export function publicationSlot(now: number): number {
  return Math.floor(now / twelveHoursMs);
}

export function pendingSeriesIds(queued: number[], published: ReadonlySet<number>): number[] {
  return Array.from({ length: sampleCount - starterIds.length }, (_, i) => starterIds.length + i + 1)
    .concat(queued)
    .filter(id => !published.has(id))
    .sort((a, b) => a - b);
}

async function allocateSeriesId(): Promise<number> {
  await redis.set(sequenceKey, String(sampleCount), { nx: true });
  return redis.incrBy(sequenceKey, 1);
}

export async function queuePuzzle(postUrl: string, commentUrl: string): Promise<number> {
  const source = await approveSource(postUrl, commentUrl);
  const id = await allocateSeriesId();
  const item: QueuedPuzzle = { id, source };
  if (!await redis.hSetNX(queueKey, source.postId, JSON.stringify(item))) {
    throw new GameError(409, 'That Reddit thread is already in the publishing queue.');
  }
  return id;
}

async function sourceForSeries(id: number): Promise<Source> {
  const entries = await redis.hGetAll(queueKey);
  const item = Object.values(entries).map(value => JSON.parse(value) as QueuedPuzzle).find(item => item.id === id);
  if (!item) throw new GameError(404, 'That puzzle is unavailable.');
  return item.source;
}

export async function selectSeries(input: string, openingId: number): Promise<PuzzleSelection> {
  const published = Object.keys(await redis.hGetAll(publishedKey)).map(Number);
  const archive = Array.from(new Set([...published, openingId])).sort((a, b) => a - b);
  const id = input === 'today' ? openingId : validPuzzleId(input);
  if (!archive.includes(id)) throw new GameError(404, 'That puzzle is unavailable.');
  const key = `series:${id}`;
  if (id <= sampleCount) return { ...demoPuzzle(String(id)), archive, dailyId: 0, key };
  const original = await redis.hGet(automaticKey, String(id));
  if (original) {
    const draft = JSON.parse(original) as Puzzle;
    const puzzle = preparePuzzle(draft, demoGuess(draft.subreddit));
    return { id, dailyId: 0, archive, key, sample: true, puzzle };
  }
  const { puzzle } = await loadApprovedSource(await sourceForSeries(id));
  return { id, dailyId: 0, archive, key, sample: false, puzzle };
}

async function findPublishedPost(subredditName: string, id: number) {
  const posts = await reddit.getNewPosts({ subredditName, limit: 36 }).all();
  return posts.find(post => post.title === seriesTitle(id) && post.authorName === context.appName);
}

async function publish(subredditName: string, id: number): Promise<GamePostId | undefined> {
  const field = String(id);
  const lock = `reddactle:series:publishing:${id}`;
  if (await redis.set(lock, 'publishing', { nx: true, expiration: new Date(Date.now() + 180_000) }) !== 'OK') return;
  try {
    const recorded = await redis.hGet(publishedKey, field);
    if (recorded?.startsWith('t3_')) return recorded as GamePostId;
    const existing = await findPublishedPost(subredditName, id);
    const post = existing ?? await submitGamePost(subredditName, id);
    await redis.hSet(publishedKey, { [field]: post.id });
    console.info(`Published Reddactle #${id} in r/${subredditName}: https://www.reddit.com/comments/${post.id.slice(3)}`);
    if (!existing) await addResultsThread(post.id);
    return post.id;
  } finally {
    await redis.del(lock);
  }
}

export async function publishStarter(subredditName: string, id: number) {
  if (starterIds.some(starter => starter === id)) await publish(subredditName, id);
}

export async function publishNext(subredditName: string) {
  if (await redis.get(pausedKey)) return;
  const now = Date.now();
  const slot = publicationSlot(now);
  const slotKey = `reddactle:series:slot:${slot}`;
  const lock = `${slotKey}:lock`;
  const expiration = new Date(now + 2 * twelveHoursMs);
  if (await redis.set(lock, 'locked', { nx: true, expiration: new Date(Date.now() + 180_000) }) !== 'OK') return;
  try {
    const previous = await redis.get(slotKey);
    if (previous && previous !== 'empty') {
      await publish(subredditName, Number(previous));
      return;
    }
    const [queue, published] = await Promise.all([redis.hGetAll(queueKey), redis.hGetAll(publishedKey)]);
    const queued = new Map(Object.values(queue).map(value => {
      const entry = JSON.parse(value) as QueuedPuzzle;
      return [entry.id, entry.source];
    }));
    const posted = new Set(Object.keys(published).map(Number));
    for (const id of pendingSeriesIds([...queued.keys()], posted)) {
      const source = queued.get(id);
      if (source) {
        try {
          await loadApprovedSource(source);
        } catch (error) {
          if (!(error instanceof GameError)) throw error;
          console.warn(`Reddactle #${id} needs source review. ${error.message}`);
          continue;
        }
      }
      await redis.set(slotKey, String(id), { expiration });
      await publish(subredditName, id);
      return;
    }
    const original = automaticPuzzle(slot, new Date(now).getUTCFullYear());
    if (countPostWords(original.body.join('\n\n')) < MIN_POST_WORDS) {
      throw new Error('The automatic Reddactle puzzle did not meet the minimum length.');
    }
    const id = await allocateSeriesId();
    await redis.hSet(automaticKey, { [id]: JSON.stringify(original) });
    await redis.set(slotKey, String(id), { expiration });
    await publish(subredditName, id);
  } finally {
    await redis.del(lock);
  }
}

export async function initializePlaytestPublishing(subredditName: string) {
  if (subredditName.toLowerCase() !== 'reddactle_dev') return;
  const jobs = await scheduler.listJobs();
  const published = await redis.hGetAll(publishedKey);
  for (const id of starterIds) {
    if (published[id] || jobs.some(job => job.name === starterJob && job.data?.id === id)) continue;
    await scheduler.runJob({
      name: starterJob,
      runAt: new Date(Date.now() + 5_000 + 7_000 * (id - 1)),
      data: { id },
    });
  }
  if (await redis.get(pausedKey)) return;
  const recurring = jobs.find(job => job.name === publicationJob && 'cron' in job);
  const jobId = recurring?.id ?? await scheduler.runJob({ name: publicationJob, cron: publishingCron });
  console.info(`Reddactle’s 12-hour publishing is active on r/${subredditName}: ${jobId} (${publishingCron}).`);
}

export async function toggleRecurringPublishing() {
  const jobs = (await scheduler.listJobs()).filter(job => job.name === publicationJob && 'cron' in job);
  if (jobs.length) {
    await redis.set(pausedKey, '1');
    await Promise.all(jobs.map(job => scheduler.cancelJob(job.id)));
    return false;
  }
  await scheduler.runJob({ name: publicationJob, cron: publishingCron });
  await redis.del(pausedKey);
  return true;
}
