import { telemetry } from '@devvit/analytics/server/reddit';

/**
 * Devvit Journeys, emitted from the server so the client never needs the Express telemetry router.
 * Events are dropped by the platform until the app's journey map is approved; failures never
 * affect gameplay, so every call is best-effort.
 *
 *   App.Ready            → /api/init
 *   Journey.Start        → /api/run/start   (first throttle = explicit commitment)
 *   Journey.Interaction  → livery_customized, streak_incremented, run_shared
 *   Journey.End          → /api/run/finish  (game.score = time ms, game.win = new PB)
 */

const quiet = async <T>(fn: () => Promise<T>): Promise<T | null> => {
  try {
    return await fn();
  } catch (error) {
    console.warn('[journeys] dropped', error instanceof Error ? error.message : error);
    return null;
  }
};

export const journeyAppReady = async (): Promise<void> => {
  await quiet(() => telemetry.appReady());
};

export const journeyStart = async (): Promise<string> => {
  const res = await quiet(() => telemetry.startJourney());
  return res?.journeyId ?? '';
};

export const journeyInteraction = async (journeyId: string | null, action: string): Promise<void> => {
  if (!journeyId) return;
  await quiet(() => telemetry.journeyInteraction({ journeyId, action, actionDetails: '' }));
};

export const journeyEnd = async (
  journeyId: string | null,
  result: { complete: boolean; win: boolean; score: number }
): Promise<void> => {
  if (!journeyId) return;
  await quiet(() =>
    telemetry.endJourney({
      journeyId,
      complete: result.complete,
      game: { win: result.win, score: result.score },
    })
  );
};
