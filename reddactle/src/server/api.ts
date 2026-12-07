import express, { type ErrorRequestHandler, type Request, type Response } from 'express';
import { resultText, type ActionResult } from '../shared/game';
import { actions, applyAction, demoGuess, demoPuzzle, GameError, getProgress, normalizeCommunity, serialize, type Community, type GameStore, type PuzzleSelection, type SavedProgress } from './game';

type Platform = {
  store: GameStore;
  player: (req: Request, res: Response) => string | undefined;
  select?: (id: string) => Promise<PuzzleSelection>;
  findCommunity?: (name: string, selection: PuzzleSelection) => Promise<Community>;
  canShare?: () => Promise<boolean>;
  share?: (puzzleKey: string, player: string, text: string) => Promise<string>;
};

export function createApi(platform: Platform) {
  const app = express();
  app.disable('x-powered-by');
  app.use(['/api', '/internal'], express.json({ limit: '2kb' }));
  app.use('/api', (_req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    next();
  });

  function player(req: Request, res: Response): string {
    const id = platform.player(req, res);
    if (!id) throw new GameError(401, 'Sign in to Reddit to play.');
    return id;
  }

  const select = platform.select ?? demoPuzzle;

  async function view(selection: PuzzleSelection, progress: SavedProgress) {
    const canShare = progress.status !== 'playing' && await platform.canShare?.();
    return serialize(selection, progress, canShare ?? false);
  }

  app.get('/api/puzzle/preview', async (_req, res) => {
    const { puzzle } = await select('today');
    res.json({ subredditLength: puzzle.subreddit.length });
  });

  app.get<{ puzzleId: string }>('/api/puzzle/:puzzleId', async (req, res) => {
    const user = player(req, res);
    const selection = await select(req.params.puzzleId);
    const progress = await platform.store.read(selection.key, user);
    res.json(await view(selection, progress));
  });

  for (const action of actions) {
    app.post<{ puzzleId: string }, ActionResult, { value?: unknown }>(
      `/api/puzzle/:puzzleId/${action}`, async (req, res) => {
        const user = player(req, res);
        const selection = await select(req.params.puzzleId);
        const name = action === 'guess-sub' ? normalizeCommunity(req.body?.value) : undefined;
        const guess = name ? await (platform.findCommunity ?? demoGuess)(name, selection) : undefined;
        let response: Omit<ActionResult, 'puzzle'> = {};
        const progress = await platform.store.update(selection.key, user, current => {
          response = applyAction(current, selection.puzzle, action, req.body?.value, guess);
        });
        res.json({ ...response, puzzle: await view(selection, progress) });
      },
    );
  }

  app.post<{ puzzleId: string }>('/api/puzzle/:puzzleId/share', async (req, res) => {
    const user = player(req, res);
    if (!platform.share) {
      throw new GameError(403, 'Open the game in a Reddit post to share there.');
    }
    const selection = await select(req.params.puzzleId);
    const saved = await platform.store.read(selection.key, user);
    const progress = getProgress(selection.puzzle, saved);
    if (progress.status === 'playing') throw new GameError(409, 'Finish the puzzle before sharing.');
    const commentId = await platform.share(selection.key, user, resultText(selection.id, progress, true));
    res.json({ commentId });
  });

  app.use('/api', (_req, res) => { res.status(404).json({ error: 'Unknown game endpoint.' }); });
  return app;
}

export const handleError: ErrorRequestHandler = (error: unknown, _req, res, _next) => {
  if (error instanceof GameError) {
    res.status(error.status).json({ error: error.message });
    return;
  }
  if (error instanceof SyntaxError && 'status' in error && error.status === 400) {
    res.status(400).json({ error: 'The request body must be valid JSON.' });
    return;
  }
  if (error instanceof Error && 'status' in error && error.status === 413) {
    res.status(413).json({ error: 'That submission is too long.' });
    return;
  }
  console.error(error);
  res.status(500).json({ error: 'The game server could not complete that action. Try again.' });
};
