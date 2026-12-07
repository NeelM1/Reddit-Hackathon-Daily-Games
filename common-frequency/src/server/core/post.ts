import { reddit } from '@devvit/web/server';
import type { PromptInput } from '../../shared/types';

export const createPost = async () => {
  return await reddit.submitCustomPost({
    title: 'Common Frequency — tune in, read the psychic, find the target',
    textFallback: {
      text: 'Common Frequency is a social guessing game: a psychic gives a one-word clue for a hidden spot on a spectrum, and everyone turns the dial to find it. Open the post to play.',
    },
  });
};

export const roundPostTitle = (input: PromptInput) =>
  `${input.conceptLeft} --> ${input.conceptRight} : ${input.clue}`;

export const dailyPostTitle = (number: number) =>
  `📻 Daily Frequency #${number} — five signals, one shot. Post your grid!`;

export const createRoundPost = async (input: PromptInput) => {
  try {
    return await reddit.submitCustomPost({
      title: roundPostTitle(input),
      textFallback: {
        text: `A new signal is on the air: "${input.clue}" — where does it land between ${input.conceptLeft} and ${input.conceptRight}? Open the post to turn the dial.`,
      },
    });
  } catch (error) {
    console.error(`Error creating round post: ${error}`);
    return null;
  }
};

export const createDailyPost = async (number: number) => {
  try {
    return await reddit.submitCustomPost({
      title: dailyPostTitle(number),
      textFallback: {
        text: `Daily Frequency #${number}: the five most-played signals from the community. Read each clue, turn the dial, and share your colour grid in the comments.`,
      },
    });
  } catch (error) {
    console.error(`Error creating daily post: ${error}`);
    return null;
  }
};

export const shareToComments = async (
  postId: `t3_${string}`,
  username: string,
  text: string
): Promise<boolean> => {
  try {
    await reddit.submitComment({ id: postId, text, runAs: 'USER' });
    return true;
  } catch (userError) {
    console.error(`User comment failed, posting as app: ${userError}`);
    try {
      await reddit.submitComment({
        id: postId,
        text: `u/${username} tuned in:\n\n${text}`,
        runAs: 'APP',
      });
      return true;
    } catch (appError) {
      console.error(`App comment failed: ${appError}`);
      return false;
    }
  }
};
