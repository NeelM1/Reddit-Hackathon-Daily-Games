import { Hono } from 'hono';
import { context, redis } from '@devvit/web/server';
import type { TaskResponse } from '@devvit/web/server';
import type { MenuItemRequest, OnAppInstallRequest, TriggerResponse, UiResponse } from '@devvit/web/shared';
import { addDays, EPOCH_DAY, isDayKey, type DayKey } from '../../shared/date';
import { runSeedJob, startBotSeed } from '../core/botSeed';
import { createDailyPost } from '../core/posts';
import { finalizeDay, runRollover } from '../core/recap';
import { dayForPost, postIdForDay, postUrl, today } from '../core/store';

export const internal = new Hono();

/* ── scheduler: 00:00 UTC daily (devvit.json → scheduler.tasks.daily-rollover) ── */
internal.post('/scheduler/daily-rollover', async (c) => {
  try {
    const { today: day, recap } = await runRollover();
    console.log(`[rollover] ${day} posted; recap ${recap ? recap.day : 'none'}`);
    return c.json<TaskResponse>({ status: 'ok' }, 200);
  } catch (error) {
    console.error('[rollover] failed', error);
    return c.json<TaskResponse>({ status: 'ok' }, 200);
  }
});

/* ── playtest crowd simulator (one-off chained jobs) ── */
internal.post('/scheduler/seed-bots', async (c) => {
  try {
    const { data } = await c.req.json<{ data?: { day?: unknown; from?: unknown; total?: unknown } }>();
    const day = data?.day;
    const from = Number(data?.from ?? 0);
    const total = Number(data?.total ?? 0);
    if (isDayKey(day) && Number.isFinite(from) && Number.isFinite(total)) await runSeedJob({ day, from, total });
  } catch (error) {
    console.error('[bots] batch failed', error);
  }
  return c.json<TaskResponse>({ status: 'ok' }, 200);
});

/* ── moderator menu ── */
internal.post('/menu/post-today', async (c) => {
  try {
    const postId = await createDailyPost(today());
    return c.json<UiResponse>({ navigateTo: postUrl(postId) }, 200);
  } catch (error) {
    console.error('[menu] post-today failed', error);
    return c.json<UiResponse>({ showToast: 'Could not create the Downshift post' }, 200);
  }
});

internal.post('/menu/run-rollover', async (c) => {
  try {
    const { recap } = await runRollover();
    return c.json<UiResponse>(
      {
        showToast: recap
          ? `Recap posted for Downshift #${recap.dayNumber} (${recap.stats.drives} drives)`
          : "Today's post is live. No previous day to recap.",
      },
      200
    );
  } catch (error) {
    console.error('[menu] rollover failed', error);
    return c.json<UiResponse>({ showToast: 'Rollover failed. Check the logs.' }, 200);
  }
});

/** Publishes the next `count` daily tracks early (each stays playable and ranked). */
const postAhead = async (count: number): Promise<string[]> => {
  const ids: string[] = [];
  for (let i = 1; i <= count; i++) ids.push(await createDailyPost(addDays(today(), i)));
  return ids;
};

/** Ends a game now: locks its board and posts the Paddock Recap (links to the next game). */
const endGame = async (day: DayKey) => {
  const next = await postIdForDay(addDays(day, 1));
  return finalizeDay(day, next);
};

internal.post('/menu/end-game', async (c) => {
  try {
    const { targetId } = await c.req.json<MenuItemRequest>();
    const recap = await endGame(await dayForPost(targetId));
    return c.json<UiResponse>({ showToast: recap ? `Downshift #${recap.dayNumber} ended. Recap posted.` : 'Nothing to end' }, 200);
  } catch (error) {
    console.error('[menu] end-game failed', error);
    return c.json<UiResponse>({ showToast: 'Could not end this game' }, 200);
  }
});

internal.post('/menu/post-next', async (c) => {
  try {
    const ids = await postAhead(3);
    return c.json<UiResponse>({ showToast: `Posted ${ids.length} upcoming games` }, 200);
  } catch (error) {
    console.error('[menu] post-next failed', error);
    return c.json<UiResponse>({ showToast: 'Could not post the next games' }, 200);
  }
});

/**
 * One-time demo setup on playtest subreddits (`*_dev`): post games #2–#4 and end game #1 so
 * its Paddock Recap can be seen. Guarded by an atomic counter so it only ever runs once.
 */
const playtestSeed = async (): Promise<void> => {
  if (!context.subredditName?.endsWith('_dev')) return;
  if ((await redis.incrBy('seed:demo-v1', 1)) !== 1) return;
  const ids = await postAhead(3);
  const recap = await endGame(today());
  console.log(`[seed] posted ${ids.join(', ')}; ended ${recap?.day ?? 'nothing'}`);
};

/** One-time on playtest: 2,000 bot attempts on Downshift #2 (on top of real ones), then end it. */
const playtestBotCrowd = async (): Promise<void> => {
  if (!context.subredditName?.endsWith('_dev')) return;
  if ((await redis.incrBy('seed:bots-v1', 1)) !== 1) return;
  const day2 = addDays(EPOCH_DAY, 1);
  if (!(await postIdForDay(day2))) await createDailyPost(day2);
  await startBotSeed(day2, 2000);
  console.log(`[bots] scheduled 2000 attempts on ${day2}`);
};

/** One-time on playtest: post maps #5–#6, then end #3 and #4 (each recap links to the next map). */
const playtestRotate = async (): Promise<void> => {
  if (!context.subredditName?.endsWith('_dev')) return;
  if ((await redis.incrBy('seed:end34-post56-v1', 1)) !== 1) return;
  const day = (n: number) => addDays(EPOCH_DAY, n - 1);
  const posted = [await createDailyPost(day(5)), await createDailyPost(day(6))];
  const ended = [await endGame(day(3)), await endGame(day(4))];
  console.log(`[rotate] posted ${posted.join(', ')}; ended ${ended.map((r) => r?.day ?? 'none').join(', ')}`);
};

/* ── triggers ── */
const installHandler = async (): Promise<TriggerResponse> => {
  try {
    const postId = await createDailyPost(today());
    return { status: 'success', message: `Downshift post ${postId} ready in r/${context.subredditName}` };
  } catch (error) {
    console.error('[trigger] failed to create post', error);
    return { status: 'error', message: 'Failed to create the daily post' };
  }
};

internal.post('/triggers/on-app-install', async (c) => {
  await c.req.json<OnAppInstallRequest>();
  return c.json<TriggerResponse>(await installHandler(), 200);
});

internal.post('/triggers/on-app-upgrade', async (c) => {
  // full rollover, not just today's post: catches up a recap the cron missed while the app was down
  let res: TriggerResponse;
  try {
    const { today: day, recap } = await runRollover();
    res = { status: 'success', message: `Downshift ${day} live; recap ${recap ? recap.day : 'none'}` };
  } catch (error) {
    console.error('[trigger] upgrade rollover failed', error);
    res = await installHandler();
  }
  try {
    await playtestSeed();
    await playtestBotCrowd();
    await playtestRotate();
  } catch (error) {
    console.error('[seed] failed', error);
  }
  return c.json<TriggerResponse>(res, 200);
});
