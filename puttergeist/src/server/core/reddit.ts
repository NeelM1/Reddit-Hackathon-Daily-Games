import { context, reddit } from '@devvit/web/server';
import { formatClock } from '../../shared/date';
import type { Course } from '../../shared/course';
import { decodeShots } from '../../shared/sim/track';
import { simulateRound, scoreTerm } from '../../shared/sim/physics';
import type { StreakInfo } from '../../shared/api';
import { getRun, markShared, isShared, rankOf, totalGolfers, type RunRecord } from './store';

export const flairText = (rank: number, strokes: number, par: number, streak: StreakInfo): string => {
  const d = strokes - par;
  const rel = d === 0 ? 'E' : d > 0 ? `+${d}` : `${d}`;
  if (rank === 1) return `🏆 Today's #1 · ${strokes} (${rel})`;
  if (strokes === 1) return '⛳ Hole in one!';
  if (streak.count >= 2) return `🔥 ${streak.count}-day streak · ${rel}`;
  return `⛳ #${rank} · ${strokes} (${rel})`;
};

export const setFlair = async (username: string, text: string): Promise<boolean> => {
  const subredditName = context.subredditName;
  if (!subredditName) return false;
  try {
    await reddit.setUserFlair({ subredditName, username, text, backgroundColor: '#1f9d55', textColor: 'light' });
    return true;
  } catch (error) {
    console.warn('[flair] failed', error instanceof Error ? error.message : error);
    return false;
  }
};

/** One dot per stroke: 🟢 for the putt that dropped, 💧 for a splash, ⚪ otherwise. */
const strokeStrip = (run: RunRecord, course: Course): string => {
  const shots = decodeShots(run.shots);
  if (!shots) return '';
  const result = simulateRound(course, shots);
  return result.outcomes.map((o) => (o.sunk ? '🟢' : o.splash ? '💧' : '⚪')).join('');
};

/** heading: e.g. "Puttergeist #3" for a daily hole, "u/someone's hole" for a player hole */
export const runCommentText = async (board: string, heading: string, course: Course, userId: string, run: RunRecord, streak: StreakInfo): Promise<{ text: string; rank: number }> => {
  const [rank, total] = await Promise.all([rankOf(board, userId), totalGolfers(board)]);
  const lines = [
    `⛳ **${heading}** · ${course.name} (par ${course.par})`,
    '',
    `**${run.s} strokes** · ${scoreTerm(run.s, course.par)} · ⏱️ ${formatClock(run.t)}`,
    '',
    `${strokeStrip(run, course)}  Rank **#${rank ?? '?'}** of ${total}`,
  ];
  if (streak.count >= 2) lines.push('', `🔥 ${streak.count}-day streak`);
  return { text: lines.join('\n'), rank: rank ?? 0 };
};

export const postRunComment = async (board: string, userId: string, text: string): Promise<{ posted: boolean; url: string | null; reason: string }> => {
  if (await isShared(board, userId)) return { posted: false, url: null, reason: 'You already posted your round on this hole.' };
  const postId = context.postId;
  if (!postId) return { posted: false, url: null, reason: 'No post to comment on.' };
  const comment = await reddit.submitComment({ id: postId as `t3_${string}`, text, runAs: 'USER' });
  await markShared(board, userId, comment.id);
  return { posted: true, url: `https://www.reddit.com${comment.permalink}`, reason: '' };
};

export const bestRun = getRun;
