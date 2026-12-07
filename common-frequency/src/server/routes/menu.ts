import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { createPost } from '../core/post';
import { seedStarters } from '../core/seed';

export const menu = new Hono();

menu.post('/post-create', async (c) => {
  try {
    const post = await createPost();

    return c.json<UiResponse>(
      {
        navigateTo: `https://reddit.com${post.permalink}`,
      },
      200
    );
  } catch (error) {
    console.error(`Error creating post: ${error}`);
    return c.json<UiResponse>(
      {
        showToast:
          `Couldn't create post: ${error instanceof Error ? error.message : String(error)}`.slice(
            0,
            200
          ),
      },
      400
    );
  }
});

menu.post('/seed-starters', async (c) => {
  try {
    const { added, corrected, keptGuessed, permalink } = await seedStarters();
    if (permalink) {
      return c.json<UiResponse>(
        { navigateTo: `https://reddit.com${permalink}` },
        200
      );
    }
    return c.json<UiResponse>(
      {
        showToast: `Starters: ${added} added, ${corrected} corrected, ${keptGuessed} left as already guessed`,
      },
      200
    );
  } catch (error) {
    console.error(`Error seeding starters: ${error}`);
    return c.json<UiResponse>(
      { showToast: 'Failed to add starter signals' },
      400
    );
  }
});
