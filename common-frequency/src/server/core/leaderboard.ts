import { redis } from '@devvit/web/server';
import type { LeaderboardEntry } from '../../shared/types';
import { keys } from './keys';

export const leaderboardTop = async (
  limit: number
): Promise<LeaderboardEntry[]> => {
  const members = await redis.zRange(keys.leaderboard, 0, limit - 1, {
    by: 'rank',
    reverse: true,
  });
  return members.map((entry, index) => ({
    username: entry.member,
    points: entry.score,
    rank: index + 1,
  }));
};

export const leaderboardMe = async (
  username: string
): Promise<LeaderboardEntry | null> => {
  const points = await redis.zScore(keys.leaderboard, username);
  if (points === undefined) return null;
  const [ascendingRank, total] = await Promise.all([
    redis.zRank(keys.leaderboard, username),
    redis.zCard(keys.leaderboard),
  ]);
  const rank = ascendingRank !== undefined ? total - ascendingRank : total;
  return { username, points, rank };
};

export const psychicTop = async (
  limit: number
): Promise<LeaderboardEntry[]> => {
  const members = await redis.zRange(keys.psychics, 0, limit - 1, {
    by: 'rank',
    reverse: true,
  });
  return members.map((entry, index) => ({
    username: entry.member,
    points: entry.score,
    rank: index + 1,
  }));
};
