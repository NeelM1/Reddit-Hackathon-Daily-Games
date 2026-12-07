import { Hono } from 'hono';
import { context } from '@devvit/web/server';
import type { TaskResponse } from '@devvit/web/server';
import type { OnAppInstallRequest, TriggerResponse, UiResponse } from '@devvit/web/shared';
import { addDays } from '../../shared/date';
import { createDailyPost } from '../core/posts';
import { postUrl, today } from '../core/store';

export const internal = new Hono();

/* 00:00 UTC: post the new hole (yesterday's board freezes on its own when the day ends) */
internal.post('/scheduler/daily-hole', async (c) => {
  try {
    const id = await createDailyPost(today());
    console.log(`[daily] ${today()} → ${id}`);
  } catch (error) {
    console.error('[daily] failed', error);
  }
  return c.json<TaskResponse>({ status: 'ok' }, 200);
});

internal.post('/menu/post-today', async (c) => {
  try {
    const postId = await createDailyPost(today());
    return c.json<UiResponse>({ navigateTo: postUrl(postId) }, 200);
  } catch (error) {
    console.error('[menu] post-today failed', error);
    return c.json<UiResponse>({ showToast: "Could not create today's hole" }, 200);
  }
});

internal.post('/menu/post-tomorrow', async (c) => {
  try {
    const postId = await createDailyPost(addDays(today(), 1));
    return c.json<UiResponse>({ navigateTo: postUrl(postId) }, 200);
  } catch (error) {
    console.error('[menu] post-tomorrow failed', error);
    return c.json<UiResponse>({ showToast: "Could not create tomorrow's hole" }, 200);
  }
});

const install = async (): Promise<TriggerResponse> => {
  try {
    const postId = await createDailyPost(today());
    return { status: 'success', message: `Puttergeist hole ${postId} ready in r/${context.subredditName}` };
  } catch (error) {
    console.error('[trigger] failed to create post', error);
    return { status: 'error', message: 'Failed to create the daily hole' };
  }
};

internal.post('/triggers/on-app-install', async (c) => {
  await c.req.json<OnAppInstallRequest>();
  return c.json<TriggerResponse>(await install(), 200);
});

internal.post('/triggers/on-app-upgrade', async (c) => c.json<TriggerResponse>(await install(), 200));
