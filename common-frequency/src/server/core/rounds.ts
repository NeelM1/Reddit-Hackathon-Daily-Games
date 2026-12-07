import { redis } from '@devvit/web/server';
import type { PromptInput } from '../../shared/types';
import { keys } from './keys';

export type RoundRecord = {
  id: string;
  conceptLeft: string;
  conceptRight: string;
  clue: string;
  target: number;
  author: string;
  createdAt: number;
  postId: string | null;
};

export const roundGet = async (id: string): Promise<RoundRecord | null> => {
  const data = await redis.hGetAll(keys.prompt(id));
  const storedId = data.id;
  if (!storedId) return null;
  return {
    id: storedId,
    conceptLeft: data.conceptLeft ?? '',
    conceptRight: data.conceptRight ?? '',
    clue: data.clue ?? '',
    target: Number(data.target ?? '0'),
    author: data.author ?? '',
    createdAt: Number(data.createdAt ?? '0'),
    postId: data.postId ?? null,
  };
};

export const submitRound = async (input: PromptInput, author: string) => {
  const id = String(await redis.incrBy(keys.promptId, 1));
  const now = Date.now();
  await redis.hSet(keys.prompt(id), {
    id,
    conceptLeft: input.conceptLeft,
    conceptRight: input.conceptRight,
    clue: input.clue,
    target: String(input.target),
    author,
    createdAt: String(now),
  });
  await redis.zAdd(keys.rounds, { member: id, score: now });
  return { id };
};

export const latestRoundIds = async (limit: number): Promise<string[]> => {
  const entries = await redis.zRange(keys.rounds, 0, limit - 1, {
    by: 'rank',
    reverse: true,
  });
  return entries.map((entry) => entry.member);
};

export const linkRoundToPost = async (
  roundId: string,
  postId: string
): Promise<void> => {
  await redis.set(keys.post(postId), roundId);
  await redis.hSet(keys.prompt(roundId), { postId });
};

export const roundIdForPost = async (
  postId: string
): Promise<string | null> => {
  return (await redis.get(keys.post(postId))) ?? null;
};
