import { redis } from '@devvit/web/server';
import type { PostInfo, RoundView } from '../../shared/types';
import { buildReveal, pendingCallFor } from './guesses';
import { keys } from './keys';
import { latestRoundIds, roundGet, roundIdForPost } from './rounds';

export const roundView = async (
  id: string,
  username: string | undefined
): Promise<RoundView | null> => {
  const round = await roundGet(id);
  if (!round) return null;
  const guessCount = Number(
    (await redis.hGet(keys.stats(round.id), 'count')) ?? '0'
  );
  const isAuthor = username !== undefined && username === round.author;
  const hasGuessed =
    username !== undefined &&
    (await redis.hGet(keys.guesses(round.id), username)) !== undefined;
  const pendingCall = hasGuessed
    ? await pendingCallFor(round.id, username)
    : null;
  const reveal =
    (isAuthor || hasGuessed) && pendingCall === null
      ? await buildReveal(round, username)
      : null;
  return {
    id: round.id,
    conceptLeft: round.conceptLeft,
    conceptRight: round.conceptRight,
    clue: round.clue,
    author: round.author,
    createdAt: round.createdAt,
    guessCount,
    isAuthor,
    hasGuessed,
    pendingCall,
    reveal,
  };
};

export const roundViews = async (
  ids: string[],
  username: string | undefined
): Promise<RoundView[]> => {
  const views = await Promise.all(ids.map((id) => roundView(id, username)));
  return views.filter((view): view is RoundView => view !== null);
};

export const feedView = async (
  username: string | undefined,
  limit: number
): Promise<RoundView[]> => roundViews(await latestRoundIds(limit), username);

export const postRoundView = async (
  postId: string | undefined,
  username: string | undefined
): Promise<RoundView | null> => {
  if (!postId) return null;
  const roundId = await roundIdForPost(postId);
  if (!roundId) return null;
  return await roundView(roundId, username);
};

export const postInfo = async (
  postId: string | undefined
): Promise<PostInfo> => {
  if (!postId) return { kind: 'hub' };
  const kind = await redis.get(keys.postKind(postId));
  if (kind?.startsWith('daily:')) {
    return { kind: 'daily', number: Number(kind.slice('daily:'.length)) };
  }
  const roundId = await roundIdForPost(postId);
  const round = roundId ? await roundGet(roundId) : null;
  if (!round) return { kind: 'hub' };
  const guessCount = Number(
    (await redis.hGet(keys.stats(round.id), 'count')) ?? '0'
  );
  return {
    kind: 'round',
    clue: round.clue,
    conceptLeft: round.conceptLeft,
    conceptRight: round.conceptRight,
    guessCount,
    author: round.author,
  };
};
