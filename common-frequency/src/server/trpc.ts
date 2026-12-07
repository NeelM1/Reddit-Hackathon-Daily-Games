import { initTRPC, TRPCError } from '@trpc/server';
import { context, reddit } from '@devvit/web/server';
import { z } from 'zod';
import { cardAt } from '../shared/deck';
import { dailyNumber } from '../shared/daily';
import { DIAL_MAX } from '../shared/scoring';
import { transformer } from '../shared/transformer';
import type { DailyView, GuessResult } from '../shared/types';
import { Context } from './context';
import {
  dailyPostId,
  dailyPostUrl,
  ensureDaily,
  isDailyComplete,
  linkDailyPost,
  recordDailyProgress,
  streakFor,
} from './core/daily';
import { draftConsume, draftNewCard, draftOpen } from './core/drafts';
import { guessCall, guessSubmit } from './core/guesses';
import { leaderboardMe, leaderboardTop, psychicTop } from './core/leaderboard';
import { createDailyPost, createRoundPost, shareToComments } from './core/post';
import { linkRoundToPost, roundIdForPost, submitRound } from './core/rounds';
import { feedView, postInfo, postRoundView, roundViews } from './core/views';

const t = initTRPC.context<Context>().create({
  transformer,
});

const publicProcedure = t.procedure;

const requireUsername = async (): Promise<string> => {
  const username = await reddit.getCurrentUsername();
  if (!username) {
    throw new TRPCError({
      code: 'UNAUTHORIZED',
      message: 'You must be logged in to play',
    });
  }
  return username;
};

const notFound = () =>
  new TRPCError({ code: 'NOT_FOUND', message: 'No signal found to guess on' });

const resolveRoundId = async (roundId: string | undefined) => {
  const resolved =
    roundId ?? (context.postId ? await roundIdForPost(context.postId) : null);
  if (!resolved) throw notFound();
  return resolved;
};

const transmitInput = z.object({
  side: z.union([z.literal(0), z.literal(1)]).optional(),
  custom: z
    .object({
      conceptLeft: z.string().trim().min(1).max(40),
      conceptRight: z.string().trim().min(1).max(40),
    })
    .optional(),
  clue: z.string().trim().min(1).max(80),
});

const buildDaily = async (
  username: string | undefined,
  now: number
): Promise<DailyView> => {
  const number = dailyNumber(now);
  const { ids, created } = await ensureDaily(now);
  if (created) {
    const post = await createDailyPost(number);
    if (post) await linkDailyPost(now, post.id, post.permalink, number);
  }
  const [rounds, streak, complete, postUrl] = await Promise.all([
    roundViews(ids, username),
    streakFor(username, now),
    isDailyComplete(username, ids),
    dailyPostUrl(now),
  ]);
  return {
    number,
    day: new Date(now).toISOString().slice(0, 10),
    rounds,
    streak: streak.current,
    bestStreak: streak.best,
    complete,
    postUrl,
  };
};

export const appRouter = t.router({
  init: t.router({
    get: publicProcedure.query(async () => {
      const username = await reddit.getCurrentUsername();
      return {
        username,
        postId: context.postId,
        post: await postInfo(context.postId),
      };
    }),
  }),
  post: t.router({
    info: publicProcedure.query(async () => await postInfo(context.postId)),
  }),
  round: t.router({
    feed: publicProcedure
      .input(z.object({ limit: z.number().min(1).max(50).default(10) }))
      .query(async ({ input }) => {
        const username = await reddit.getCurrentUsername();
        return await feedView(username, input.limit);
      }),
    forPost: publicProcedure.query(async () => {
      const username = await reddit.getCurrentUsername();
      return await postRoundView(context.postId, username);
    }),
    draft: publicProcedure.query(async () => {
      const username = await requireUsername();
      return await draftOpen(username);
    }),
    redraw: publicProcedure.mutation(async () => {
      const username = await requireUsername();
      return await draftNewCard(username);
    }),
    submit: publicProcedure.input(transmitInput).mutation(async ({ input }) => {
      const username = await requireUsername();
      const draft = await draftConsume(username);
      if (!draft) {
        throw new TRPCError({
          code: 'PRECONDITION_FAILED',
          message: 'Your card expired — draw a new one',
        });
      }
      const side = cardAt(draft.cardId).sides[input.side ?? 0];
      const prompt = {
        conceptLeft: input.custom?.conceptLeft ?? side.left,
        conceptRight: input.custom?.conceptRight ?? side.right,
        clue: input.clue,
        target: draft.target,
      };
      const result = await submitRound(prompt, username);
      let postUrl: string | null = null;
      const post = await createRoundPost(prompt);
      if (post) {
        await linkRoundToPost(result.id, post.id);
        postUrl = `https://reddit.com${post.permalink}`;
      }
      return { id: result.id, postUrl };
    }),
  }),
  guess: t.router({
    submit: publicProcedure
      .input(
        z.object({
          roundId: z.string().optional(),
          value: z.number().min(0).max(DIAL_MAX),
        })
      )
      .mutation(async ({ input }): Promise<GuessResult> => {
        const username = await requireUsername();
        const roundId = await resolveRoundId(input.roundId);
        const outcome = await guessSubmit(username, roundId, input.value);
        if (outcome.status === 'noSuchRound') throw notFound();
        if (outcome.status === 'authorCannotGuess') {
          throw new TRPCError({
            code: 'FORBIDDEN',
            message: 'You cannot guess on your own signal',
          });
        }
        await recordDailyProgress(username, Date.now());
        return outcome.result;
      }),
    pickSide: publicProcedure
      .input(
        z.object({
          roundId: z.string().optional(),
          side: z.enum(['left', 'right']),
        })
      )
      .mutation(async ({ input }) => {
        const username = await requireUsername();
        const roundId = await resolveRoundId(input.roundId);
        const outcome = await guessCall(username, roundId, input.side);
        if (outcome.status === 'noSuchRound') throw notFound();
        if (outcome.status === 'notGuessed') {
          throw new TRPCError({
            code: 'PRECONDITION_FAILED',
            message: 'Lock in your dial first',
          });
        }
        await recordDailyProgress(username, Date.now());
        return outcome.reveal;
      }),
  }),
  daily: t.router({
    get: publicProcedure.query(async () => {
      const username = await reddit.getCurrentUsername();
      return await buildDaily(username, Date.now());
    }),
    share: publicProcedure
      .input(z.object({ text: z.string().min(1).max(400) }))
      .mutation(async ({ input }) => {
        const username = await requireUsername();
        const postId = await dailyPostId(Date.now());
        if (!postId) return { posted: false };
        const posted = await shareToComments(
          `t3_${postId.slice(3)}`,
          username,
          input.text.split('\n').join('\n\n')
        );
        return { posted };
      }),
  }),
  leaderboard: t.router({
    get: publicProcedure.query(async () => {
      const username = await reddit.getCurrentUsername();
      const [top, me, psychics] = await Promise.all([
        leaderboardTop(10),
        username ? leaderboardMe(username) : Promise.resolve(null),
        psychicTop(10),
      ]);
      return { top, me, psychics };
    }),
  }),
});

export type AppRouter = typeof appRouter;
