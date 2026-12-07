import { redis } from '@devvit/web/server';
import type { PromptInput } from '../../shared/types';
import { keys } from './keys';
import { createRoundPost } from './post';
import {
  latestRoundIds,
  linkRoundToPost,
  roundGet,
  submitRound,
} from './rounds';
import type { RoundRecord } from './rounds';

export const STARTER_AUTHOR = 'common-frequency';

const SEARCH_LIMIT = 1000;

const STARTERS: PromptInput[] = [
  {
    conceptLeft: 'Freezing',
    conceptRight: 'Scorching',
    clue: 'Bath water',
    target: 124,
  },
  {
    conceptLeft: 'Underrated',
    conceptRight: 'Overrated',
    clue: 'Brunch',
    target: 138,
  },
  {
    conceptLeft: 'Smells bad',
    conceptRight: 'Smells good',
    clue: 'Old library',
    target: 131,
  },
  {
    conceptLeft: 'Normal pet',
    conceptRight: 'Weird pet',
    clue: 'Ferret',
    target: 106,
  },
  {
    conceptLeft: 'Trashy',
    conceptRight: 'Classy',
    clue: 'Boxed wine',
    target: 48,
  },
  {
    conceptLeft: 'Villain',
    conceptRight: 'Hero',
    clue: 'Robin Hood',
    target: 148,
  },
];

const existingStarters = async (): Promise<RoundRecord[]> => {
  const ids = await latestRoundIds(SEARCH_LIMIT);
  const rounds = await Promise.all(ids.map(roundGet));
  return rounds.filter(
    (round): round is RoundRecord => round?.author === STARTER_AUTHOR
  );
};

export type SeedOutcome = {
  added: number;
  corrected: number;
  keptGuessed: number;
  permalink: string | null;
};

export const seedStarters = async (): Promise<SeedOutcome> => {
  const existing = await existingStarters();
  const outcome: SeedOutcome = {
    added: 0,
    corrected: 0,
    keptGuessed: 0,
    permalink: null,
  };
  let showcase: { id: string; prompt: PromptInput; posted: boolean } | null =
    null;
  for (const prompt of STARTERS) {
    const found = existing.find((round) => round.clue === prompt.clue);
    if (!found) {
      const { id } = await submitRound(prompt, STARTER_AUTHOR);
      outcome.added += 1;
      showcase = { id, prompt, posted: false };
      continue;
    }
    showcase = { id: found.id, prompt, posted: found.postId !== null };
    if (found.target === prompt.target) continue;
    const guessed = await redis.hLen(keys.guesses(found.id));
    if (guessed > 0) {
      outcome.keptGuessed += 1;
      continue;
    }
    await redis.hSet(keys.prompt(found.id), { target: String(prompt.target) });
    outcome.corrected += 1;
  }
  if (showcase && !showcase.posted) {
    const post = await createRoundPost(showcase.prompt);
    if (post) {
      await linkRoundToPost(showcase.id, post.id);
      outcome.permalink = post.permalink;
    }
  }
  return outcome;
};
