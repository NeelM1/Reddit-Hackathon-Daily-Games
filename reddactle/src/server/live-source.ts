import { createHash } from 'node:crypto';
import { reddit, redis } from '@devvit/web/server';
import { playtestBody, playtestIntro } from './data/playtest';
import { dailyId, GameError, preparePuzzle, validPuzzleId, type Community, type PuzzleSelection } from './game';
import { countPostWords, MIN_POST_WORDS } from './source-length';

type PostId = `t3_${string}`;
type CommentId = `t1_${string}`;
export type Source = { postId: PostId; commentId?: CommentId; digest: string; privateDemo?: boolean; progressDigest?: string };

const calendarKey = 'reddactle:calendar';

function redditLink(value: string): { postId: PostId; commentId?: CommentId } {
  let url: URL;
  try {
    url = new URL(value.trim());
    if (url.protocol !== 'https:' || url.username || url.password || url.port) throw new Error();
  } catch {
    throw new GameError(400, 'Use a full HTTPS Reddit permalink.');
  }
  if (url.hostname === 'redd.it' && /^\/[a-z0-9]+\/?$/i.test(url.pathname)) {
    return { postId: `t3_${url.pathname.split('/')[1].toLowerCase()}` };
  }
  if (['reddit.com', 'www.reddit.com', 'old.reddit.com', 'np.reddit.com', 'new.reddit.com'].includes(url.hostname)) {
    const match = /^\/(?:r\/[a-z\d_]+\/)?comments\/([a-z\d]+)(?:\/[^/]+(?:\/([a-z\d]+))?)?\/?$/i.exec(url.pathname);
    if (match) return { postId: `t3_${match[1].toLowerCase()}`, ...(match[2] && { commentId: `t1_${match[2].toLowerCase()}` }) };
  }
  throw new GameError(400, 'Use a Reddit post or comment permalink from your browser’s address bar.');
}

export function datePuzzleId(value: string): number {
  const text = value.trim();
  if (!text) return dailyId();
  const midnight = Date.parse(`${text}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text) || !Number.isFinite(midnight) || new Date(midnight).toISOString().slice(0, 10) !== text) {
    throw new GameError(400, 'Enter a UTC date in YYYY-MM-DD format.');
  }
  if (midnight < Date.UTC(2026, 10, 20)) throw new GameError(400, 'Choose November 20, 2026 or a later date.');
  return dailyId(midnight);
}

const unavailable = () => new GameError(404, 'This source thread or comment is no longer available.');
const gone = (text: string | undefined) => /^(?:\[deleted\]|\[removed\])$/i.test(text?.trim() ?? '');

function sourceDigest(title: string, body: string | undefined, flair: string, comment: string | undefined) {
  return createHash('sha256').update(JSON.stringify([title, body, flair, comment])).digest('hex');
}

async function readSource(postId: PostId, commentId?: CommentId, privateDemo = false) {
  try {
    const [post, comment] = await Promise.all([
      reddit.getPostById(postId),
      commentId ? reddit.getCommentById(commentId) : undefined,
    ]);
    if (post.nsfw || post.quarantined || post.removed || post.spam || gone(post.body) || gone(post.authorName)) throw unavailable();
    if (comment && (comment.postId !== post.id || comment.parentId !== post.id || comment.removed || comment.spam || gone(comment.body) || gone(comment.authorName))) {
      throw new GameError(400, 'Choose a visible top-level comment from the selected post.');
    }
    const community = await reddit.getSubredditByName(post.subredditName);
    if (community.nsfw || (!privateDemo && community.type !== 'public' && community.type !== 'restricted')) {
      throw new GameError(400, 'Choose a visible, public SFW source community.');
    }
    const flair = post.flair?.text ?? '';
    const digest = sourceDigest(post.title, post.body, flair, comment?.body);
    const target: Community = { name: community.name, members: community.numberOfSubscribers };
    const sourceUrl = `https://www.reddit.com/comments/${post.id.slice(3)}/`;
    const puzzle = preparePuzzle({
      subreddit: target.name,
      author: post.authorName,
      year: post.createdAt.getUTCFullYear(),
      upvotes: post.score,
      flair,
      title: post.title,
      body: post.body?.trim().split(/\r?\n\s*\r?\n/u).filter(Boolean) ?? [],
      comment: comment?.body ?? '',
      commentVotes: comment?.score ?? 0,
      reply: '',
      sourceUrl,
    }, target);
    return { puzzle, digest, post, comment };
  } catch (error) {
    if (error instanceof GameError) throw error;
    throw unavailable();
  }
}

async function validateSource(postId: PostId, commentId?: CommentId, privateDemo = false): Promise<Source> {
  const { digest, post } = await readSource(postId, commentId, privateDemo);
  const count = countPostWords(post.body);
  if (count < MIN_POST_WORDS) {
    throw new GameError(400, `Choose a post with at least ${MIN_POST_WORDS} words in its body. This post has ${count}.`);
  }
  return { postId, commentId, digest, privateDemo };
}

async function reserve(id: number, source: Source) {
  if (!await redis.hSetNX(calendarKey, String(id), JSON.stringify(source))) {
    throw new GameError(409, 'That day already has a puzzle. Remove its current source before replacing it.');
  }
}

export async function approveSource(postUrl: string, commentUrl: string): Promise<Source> {
  const { postId, commentId: linkedComment } = redditLink(postUrl);
  const comment = commentUrl.trim() ? redditLink(commentUrl) : undefined;
  if (comment && (comment.postId !== postId || !comment.commentId)) {
    throw new GameError(400, 'The comment link must point to a top-level comment on the selected post.');
  }
  return validateSource(postId, comment?.commentId ?? linkedComment);
}

export async function scheduleSource(date: string, postUrl: string, commentUrl: string) {
  const id = datePuzzleId(date);
  await reserve(id, await approveSource(postUrl, commentUrl));
  return id;
}

export async function removeSource(date: string) {
  const id = datePuzzleId(date);
  await redis.hDel(calendarKey, [String(id)]);
  return id;
}

export async function seedPrivatePlaytest(subredditName: string) {
  const community = await reddit.getSubredditByName(subredditName);
  if (community.type !== 'private' || !community.name.endsWith('_dev')) return;
  if (await redis.hGet(calendarKey, String(dailyId()))) return;
  const post = await reddit.submitPost({
    subredditName,
    runAs: 'APP',
    title: 'The library book return that became a plant exchange',
    text: playtestBody,
  });
  const comment = await reddit.submitComment({
    id: post.id,
    runAs: 'APP',
    text: 'The best part was that someone started writing little care instructions on old library checkout slips. My basil plant still has its slip tucked under the pot.',
  });
  await reserve(dailyId(), await validateSource(post.id, comment.id, true));
}

export async function expandPrivatePlaytest(subredditName: string) {
  if (!subredditName.endsWith('_dev') || (await reddit.getSubredditByName(subredditName)).type !== 'private') return;
  for (const [id, previous] of Object.entries(await redis.hGetAll(calendarKey))) {
    const source = JSON.parse(previous) as Source;
    if (!source.privateDemo || source.progressDigest) continue;
    const { post, comment } = await readSource(source.postId, source.commentId, true);
    const expectedOld = sourceDigest(post.title, playtestIntro, post.flair?.text ?? '', comment?.body);
    if (post.subredditName !== subredditName || source.digest !== expectedOld) continue;
    if (post.body === playtestIntro) await post.edit({ text: playtestBody });
    else if (post.body !== playtestBody) continue;

    const digest = sourceDigest(post.title, playtestBody, post.flair?.text ?? '', comment?.body);
    const update = JSON.stringify({ ...source, digest, progressDigest: source.digest });
    for (let attempt = 0; attempt < 3; attempt++) {
      const transaction = await redis.watch(calendarKey);
      let executed = false;
      try {
        if (await redis.hGet(calendarKey, id) !== previous) break;
        await transaction.multi();
        await transaction.hSet(calendarKey, { [id]: update });
        const result: unknown[] = await transaction.exec();
        executed = true;
        if (result[0] != null) {
          console.info(`Expanded private playtest puzzle #${id} to ${countPostWords(playtestBody)} words.`);
          break;
        }
        if (attempt === 2) throw new GameError(409, 'The playtest calendar was busy during the update.');
      } finally {
        if (!executed) await transaction.discard().catch(() => undefined);
      }
    }
  }
}

export async function selectLivePuzzle(input: string): Promise<PuzzleSelection> {
  const today = dailyId();
  const calendar = await redis.hGetAll(calendarKey);
  const archive = Object.keys(calendar).map(Number).filter(id => id <= today).sort((a, b) => a - b);
  const id = input === 'today' ? archive.at(-1) : validPuzzleId(input);
  if (id === undefined || !archive.includes(id)) {
    throw new GameError(404, input === 'today' ? 'No puzzle has been scheduled yet.' : 'That puzzle is unavailable.');
  }
  const source = JSON.parse(calendar[id]) as Source;
  const { puzzle, digest } = await loadApprovedSource(source);
  const progressDigest = source.progressDigest ?? digest;
  return { id, dailyId: today, archive, key: `live:${id}:${source.postId}:${progressDigest.slice(0, 24)}`, sample: false, puzzle };
}

export async function loadApprovedSource(source: Source) {
  const { puzzle, digest } = await readSource(source.postId, source.commentId, source.privateDemo);
  if (digest !== source.digest) throw new GameError(409, 'The original thread was edited. This puzzle needs moderator review.');
  return { puzzle, digest };
}

export async function findRedditCommunity(name: string): Promise<Community> {
  let community;
  try {
    community = await reddit.getSubredditByName(name);
  } catch {
    throw new GameError(400, 'Reddit did not return that community. Check the spelling and try again.');
  }
  return { name: community.name, members: community.numberOfSubscribers };
}
