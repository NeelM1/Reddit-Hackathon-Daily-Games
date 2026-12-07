import { context, reddit, redis } from '@devvit/web/server';
import { dayNumber, formatDayShort, formatTime, type DayKey } from '../../shared/date';
import { CHASSIS } from '../../shared/livery';
import type { StreakInfo } from '../../shared/api';
import { K } from './keys';
import { getLivery, getRun, postIdForDay, rankOf, totalDrifters, topRows, type RunRecord } from './store';

const sectorEmoji = (mine: number, best: number): string => {
  if (best <= 0) return '🟩';
  const ratio = mine / best;
  if (ratio <= 1.02) return '🟩';
  if (ratio <= 1.07) return '🟨';
  return '🟥';
};

/** Wordle-style sector strip: each sector compared with the current leader's sector. */
export const sectorStrip = (mine: RunRecord, leader: RunRecord | null): string => {
  const sectors = (r: RunRecord): [number, number, number] => [r.sp[0], r.sp[1] - r.sp[0], r.sp[2] - r.sp[1]];
  const m = sectors(mine);
  const l = leader ? sectors(leader) : m;
  return m.map((v, i) => sectorEmoji(v, l[i] ?? v)).join('');
};

export const flairText = (rank: number, timeMs: number, streak: StreakInfo): string => {
  const secs = `${(timeMs / 1000).toFixed(3)}s`;
  if (rank === 1) return `🏆 #1 Drifter • ${secs}`;
  if (streak.count >= 2) return `🔥 ${streak.count}-Day Drift Streak • #${rank}`;
  return `🏁 #${rank} Drifter • ${secs}`;
};

export const setFlair = async (username: string, text: string): Promise<boolean> => {
  const subredditName = context.subredditName;
  if (!subredditName) return false;
  try {
    await reddit.setUserFlair({ subredditName, username, text, backgroundColor: '#0f172a', textColor: 'light' });
    return true;
  } catch (error) {
    console.warn('[flair] failed', error instanceof Error ? error.message : error);
    return false;
  }
};

const gearSummary = (g: RunRecord['g']): string =>
  g.map((s, i) => `G${i + 1} ${s.toFixed(1)}s`).join(' · ');

export const runCommentText = async (
  day: DayKey,
  userId: string,
  run: RunRecord,
  streak: StreakInfo
): Promise<{ text: string; rank: number }> => {
  const [rank, total, top, livery] = await Promise.all([
    rankOf(day, userId),
    totalDrifters(day),
    topRows(day, 1),
    getLivery(userId, userId),
  ]);
  const leaderId = top[0]?.userId;
  const leader = leaderId ? await getRun(day, leaderId) : null;
  const chassis = CHASSIS.find((c) => c.id === livery.chassis)?.name ?? 'Car';
  const lines = [
    `🏁 **Downshift #${dayNumber(day)}** · ${formatDayShort(day)}`,
    '',
    `⏱️ **${formatTime(run.t)}** · Rank **#${rank ?? '?'}** of ${total} drifters`,
    '',
    `Sectors ${sectorStrip(run, leader)}`,
    '',
    `🚗 ${chassis} · top speed ${Math.round(run.v)} mph`,
    '',
    `⚙️ ${gearSummary(run.g)}`,
  ];
  if (streak.count >= 2) lines.push('', `🔥 ${streak.count}-day drift streak`);
  return { text: lines.join('\n'), rank: rank ?? 0 };
};

/** Posts the driver's best run as a comment on their behalf. One comment per driver per day. */
export const postRunComment = async (
  day: DayKey,
  userId: string,
  text: string
): Promise<{ posted: boolean; url: string | null; reason: string }> => {
  const already = await redis.hGet(K.shared(day), userId);
  if (already) return { posted: false, url: null, reason: 'You already posted your run today.' };
  const postId = context.postId ?? (await postIdForDay(day));
  if (!postId) return { posted: false, url: null, reason: 'No post to comment on.' };
  const comment = await reddit.submitComment({ id: postId, text, runAs: 'USER' });
  await redis.hSet(K.shared(day), { [userId]: comment.id });
  return { posted: true, url: `https://www.reddit.com${comment.permalink}`, reason: '' };
};
