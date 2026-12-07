import { reddit, redis } from '@devvit/web/server';

export type GamePostId = `t3_${string}`;
export const threadKey = (postId: string) => `reddactle:results-thread:${postId}`;
export const seriesTitle = (id: number) => `Reddactle #${id} · Guess the subreddit`;

export function submitGamePost(subredditName: string, seriesId?: number) {
  return reddit.submitCustomPost({
    subredditName,
    title: seriesId === undefined ? 'Reddactle · Guess the subreddit' : seriesTitle(seriesId),
    entry: 'default',
    ...(seriesId !== undefined && { postData: { seriesId } }),
    textFallback: { text: 'Open this post in a Devvit-enabled Reddit client to play Reddactle.' },
  });
}

export async function addResultsThread(postId: GamePostId) {
  try {
    const results = await reddit.submitComment({
      id: postId,
      text: 'Share your Reddactle results here. Please keep the subreddit and clues out of your replies.',
      runAs: 'APP',
    });
    await results.distinguish(true);
    await redis.set(threadKey(postId), results.id);
    return true;
  } catch (error) {
    console.error('Could not enable the result thread', error);
    return false;
  }
}
