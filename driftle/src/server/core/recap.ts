import { reddit, redis } from '@devvit/web/server';
import { addDays, dayNumber, formatDayShort, formatTime, utcDayKey, type DayKey } from '../../shared/date';
import type { PodiumEntry, Recap } from '../../shared/api';
import { K } from './keys';
import { createDailyPost } from './posts';
import { setFlair } from './reddit';
import {
  fastestTrapOf,
  getLivery,
  grinderOf,
  postIdForDay,
  postUrl,
  readStats,
  topRows,
} from './store';

const isRecap = (v: unknown): v is Recap =>
  typeof v === 'object' && v !== null && typeof Reflect.get(v, 'day') === 'string' && Array.isArray(Reflect.get(v, 'podium'));

export const getRecap = async (day: DayKey): Promise<Recap | null> => {
  const raw = await redis.get(K.recap(day));
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return isRecap(parsed) ? parsed : null;
  } catch {
    return null;
  }
};

const MEDALS = ['🥇', '🥈', '🥉'];

/** Real Reddit usernames get a u/ link; bots and anything else are printed plainly. */
const who = (name: string): string => (/^[A-Za-z0-9_-]{3,20}$/.test(name) ? `u/${name}` : name);

const recapMarkdown = (r: Recap): string => {
  const lines = [
    `## 🏁 Daily Paddock Recap · Downshift #${r.dayNumber} · ${formatDayShort(r.day)}`,
    '',
    'The board is locked. Here is how the day went:',
    '',
  ];
  if (r.podium.length) {
    lines.push('**Podium**', '');
    for (const p of r.podium) lines.push(`${MEDALS[p.rank - 1] ?? '🏁'} ${who(p.username)} · **${formatTime(p.timeMs)}**`, '');
  } else {
    lines.push('Nobody set a time today. The canyon stays undefeated.', '');
  }
  lines.push(
    '| Drives | Finishes | Drifters | Metres drifted | Wrecks | Resets |',
    '|---:|---:|---:|---:|---:|---:|',
    `| ${r.stats.drives} | ${r.stats.finishes} | ${r.stats.drifters} | ${r.stats.driftMeters.toLocaleString('en-US')} | ${r.stats.wrecks} | ${r.stats.resets} |`,
    ''
  );
  if (r.grinder) lines.push(`🔁 **Most Dedicated Grinder:** ${who(r.grinder.username)} with ${r.grinder.attempts} attempts`, '');
  if (r.topSpeed) lines.push(`💨 **Fastest trap:** ${who(r.topSpeed.username)} at ${Math.round(r.topSpeed.mph)} mph`, '');
  if (r.nextPostUrl) lines.push(`👉 [Downshift #${dayNumber(r.nextDay)} is live. Drive today's track](${r.nextPostUrl})`);
  return lines.join('\n');
};

/** Freezes a day's board and computes its recap. Idempotent: a day is only finalized once. */
export const finalizeDay = async (day: DayKey, nextPostId: string | null): Promise<Recap | null> => {
  const existing = await getRecap(day);
  if (existing) return existing;
  // atomic claim so overlapping cron/menu invocations can't double-post
  const claim = await redis.incrBy(K.rolloverGuard(day), 1);
  if (claim > 1) return getRecap(day);
  await redis.expire(K.rolloverGuard(day), 60 * 60 * 24 * 7);

  await redis.set(K.locked(day), '1');

  const [stats, top3, grinder, topSpeed] = await Promise.all([
    readStats(day),
    topRows(day, 3),
    grinderOf(day),
    fastestTrapOf(day),
  ]);
  const podium: PodiumEntry[] = await Promise.all(
    top3.map(async (row) => ({
      rank: row.rank,
      username: row.username,
      timeMs: row.timeMs,
      livery: await getLivery(row.userId, row.userId),
    }))
  );
  const nextDay = addDays(day, 1);
  const recap: Recap = {
    day,
    dayNumber: dayNumber(day),
    stats,
    podium,
    grinder,
    topSpeed,
    nextDay,
    nextPostUrl: nextPostId ? postUrl(nextPostId) : null,
  };
  await redis.set(K.recap(day), JSON.stringify(recap));

  const postId = await postIdForDay(day);
  if (postId) {
    try {
      const comment = await reddit.submitComment({ id: postId, text: recapMarkdown(recap), runAs: 'APP' });
      await comment.distinguish(true);
    } catch (error) {
      console.error('[recap] comment failed', error);
    }
  }
  const winner = podium[0];
  if (winner && /^[A-Za-z0-9_-]{3,20}$/.test(winner.username)) await setFlair(winner.username, `🏆 Downshift #${recap.dayNumber} Winner • ${(winner.timeMs / 1000).toFixed(3)}s`);
  return recap;
};

/**
 * 00:00 UTC job: publish today's track, then lock yesterday and post its Paddock Recap
 * (the recap links to the new post).
 */
export const runRollover = async (now: Date = new Date()): Promise<{ today: DayKey; postId: string; recap: Recap | null }> => {
  // cron can fire a few seconds early or late; nudge into the new day before deciding what "today" is
  const today = utcDayKey(new Date(now.getTime() + 2 * 60 * 1000));
  const postId = await createDailyPost(today);
  const recap = await finalizeDay(addDays(today, -1), postId);
  return { today, postId, recap };
};
