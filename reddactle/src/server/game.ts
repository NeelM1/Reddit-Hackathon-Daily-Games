import { HINTS, MAX_GUESSES, type ActionResult, type Probe, type Progress, type PuzzleView } from '../shared/game';
import { subreddits } from '../shared/subreddits';
import { puzzles, type Puzzle } from './data/puzzles';
import { publicTokens, stem, tokenize, wordPattern } from './utils/stemmer';

export class GameError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export type SavedProgress = Omit<Progress, 'probes'> & { probedWords: string[] };
export type Change = (progress: SavedProgress) => void;

export interface GameStore {
  read(key: string, player: string): Promise<SavedProgress>;
  update(key: string, player: string, change: Change): Promise<SavedProgress>;
}

export function newProgress(): SavedProgress {
  return { probedWords: [], guesses: [], hints: [], status: 'playing' };
}

export function readProgress(value?: string): SavedProgress {
  if (!value) return newProgress();
  const saved = JSON.parse(value) as SavedProgress & { probes?: Probe[] };
  return {
    probedWords: saved.probedWords ?? saved.probes?.map(probe => probe.word) ?? [],
    guesses: saved.guesses,
    hints: saved.hints,
    status: saved.status,
  };
}

export type Community = { name: string; members?: number; category?: string };
const demoCommunities = new Map<string, Community>(subreddits.map(sub => [
  sub.name.toLowerCase(), { name: sub.name, category: sub.category, members: sub.memberTier * 1_000_000 },
]));
const sentences = new Intl.Segmenter('en', { granularity: 'sentence' });

export function preparePuzzle(puzzle: Puzzle, target: Community) {
  const title = tokenize(puzzle.title, 'title');
  const body = puzzle.body.map((paragraph, index) => tokenize(paragraph, `post-${index}`));
  const comment = Array.from(sentences.segment(puzzle.comment), (line, index) =>
    tokenize(line.segment, `comment-${index}`));
  const commentSentence = comment.find(sentence => sentence.filter(token => token.isWord && !token.visible).length >= 4)
    ?? comment[0] ?? [];
  const reply = tokenize(puzzle.reply, 'reply');
  const words = [...title, ...body.flat(), ...comment.flat(), ...reply];
  const byStem = new Map<string, typeof words>();
  for (const token of words) {
    if (!token.isWord) continue;
    const key = stem(token.text);
    const matches = byStem.get(key) ?? [];
    matches.push(token);
    byStem.set(key, matches);
  }
  return { ...puzzle, title, body, comment: comment.flat(), commentSentence, reply, byStem, target };
}

export type PuzzleSelection = {
  id: number;
  dailyId: number;
  archive: number[];
  key: string;
  sample: boolean;
  puzzle: ReturnType<typeof preparePuzzle>;
};

const prepared = puzzles.map(puzzle => {
  const target = demoCommunities.get(puzzle.subreddit.toLowerCase());
  if (!target) throw new Error('A demo puzzle is missing its directory entry.');
  return preparePuzzle(puzzle, target);
});

const firstDay = Date.UTC(2026, 10, 20);
const dayMs = 86_400_000;

export function dailyId(now = Date.now()): number {
  return Math.max(1, Math.floor((now - firstDay) / dayMs) + 1);
}

export function validPuzzleId(input: string): number {
  const id = Number(input);
  if (!/^\d{1,8}$/.test(input) || id < 1) {
    throw new GameError(404, 'That puzzle is unavailable.');
  }
  return id;
}

export function demoPuzzle(input: string): PuzzleSelection {
  const id = input === 'today' ? 1 : validPuzzleId(input);
  if (id > prepared.length) throw new GameError(404, 'That demo puzzle is unavailable.');
  return { id, dailyId: 1, archive: prepared.map((_, index) => index + 1), key: String(id), sample: true, puzzle: prepared[id - 1] };
}

export function normalizeCommunity(input: unknown): string {
  const name = typeof input === 'string' ? input.trim().replace(/^\/?r\//i, '') : '';
  if (!/^[a-z\d_]{2,21}$/i.test(name)) throw new GameError(400, 'Enter a subreddit name such as r/AskReddit.');
  return name;
}

export function demoGuess(name: string): Community {
  return demoCommunities.get(name.toLowerCase()) ?? { name };
}

function probeMatches(puzzle: PuzzleSelection['puzzle'], word: string): Probe {
  const hits = puzzle.byStem.get(stem(word)) ?? [];
  return { word, hits: hits.length, tokenIds: hits.map(token => token.id) };
}

export function getProgress(puzzle: PuzzleSelection['puzzle'], saved: SavedProgress): Progress {
  return { probes: saved.probedWords.map(word => probeMatches(puzzle, word)), guesses: saved.guesses, hints: saved.hints, status: saved.status };
}

function availableHints(puzzle: PuzzleSelection['puzzle']) {
  return HINTS.filter(({ id }) =>
    id === 'flair' ? Boolean(puzzle.flair)
      : id === 'members' ? puzzle.target.members !== undefined
        : puzzle.commentSentence.some(token => token.isWord && !token.visible),
  ).map(hint => hint.id);
}

export function serialize(selection: PuzzleSelection, saved: SavedProgress, canShare: boolean): PuzzleView {
  const { id, dailyId, archive, sample, puzzle } = selection;
  const progress = getProgress(puzzle, saved);
  const ended = progress.status !== 'playing';
  const revealed = new Set(progress.probes.flatMap(probe => probe.tokenIds));
  if (progress.hints.includes('comment_sentence')) {
    for (const token of puzzle.commentSentence) revealed.add(token.id);
  }

  return {
    id,
    dailyId,
    archive,
    sample,
    ...(ended && puzzle.sourceUrl && { sourceUrl: puzzle.sourceUrl }),
    availableHints: availableHints(puzzle),
    subreddit: { length: puzzle.subreddit.length, ...(ended && { name: puzzle.subreddit }) },
    post: {
      authorLength: puzzle.author.length,
      ...(ended && { author: puzzle.author }),
      year: puzzle.year,
      upvotes: puzzle.upvotes,
      ratio: puzzle.ratio,
      flairLength: puzzle.flair.length,
      ...((ended || progress.hints.includes('flair')) && { flair: puzzle.flair }),
      title: publicTokens(puzzle.title, ended, revealed),
      body: puzzle.body.map(line => publicTokens(line, ended, revealed)),
    },
    comment: {
      upvotes: puzzle.commentVotes,
      tokens: publicTokens(puzzle.comment, ended, revealed),
      reply: publicTokens(puzzle.reply, ended, revealed),
    },
    ...((ended || progress.hints.includes('members')) && puzzle.target.members !== undefined && {
      members: `${Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(puzzle.target.members)}${sample ? '+' : ''} members`,
    }),
    progress,
    canShare,
  };
}

export const actions = ['probe', 'guess-sub', 'hint', 'give-up'] as const;
type Action = (typeof actions)[number];

export function applyAction(
  progress: SavedProgress,
  puzzle: PuzzleSelection['puzzle'],
  action: Action,
  value: unknown,
  guess?: Community,
): Omit<ActionResult, 'puzzle'> {
  if (progress.status !== 'playing') throw new GameError(409, 'This puzzle has ended.');

  if (action === 'give-up') {
    progress.status = 'gave_up';
    return {};
  }

  if (typeof value !== 'string') throw new GameError(400, 'Please enter a value.');
  const input = value.trim();

  if (action === 'hint') {
    const hint = availableHints(puzzle).find(option => option === input);
    if (!hint) throw new GameError(400, 'Choose an available hint.');
    if (!progress.hints.includes(hint)) progress.hints.push(hint);
    return {};
  }

  if (action === 'probe') {
    const word = input.normalize('NFC').toLowerCase();
    if (word.length > 48 || !wordPattern.test(word)) {
      throw new GameError(400, 'Enter one word without spaces or punctuation.');
    }
    const key = stem(word);
    const previous = progress.probedWords.find(probe => stem(probe) === key);
    if (previous) return { probe: { ...probeMatches(puzzle, previous), duplicate: true, revealed: [] } };
    const matches = puzzle.byStem.get(key) ?? [];
    const probe = { word, hits: matches.length, tokenIds: matches.map(token => token.id) };
    const alreadyVisible = new Set(progress.probedWords.flatMap(item => probeMatches(puzzle, item).tokenIds));
    if (progress.hints.includes('comment_sentence')) {
      for (const token of puzzle.commentSentence) alreadyVisible.add(token.id);
    }
    const revealed = publicTokens(
      matches.filter(token => !token.visible && !alreadyVisible.has(token.id)),
      true,
      alreadyVisible,
    );
    progress.probedWords.push(word);
    return { probe: { ...probe, duplicate: false, revealed } };
  }

  if (!guess) throw new GameError(400, 'Enter an available subreddit.');
  if (progress.guesses.some(previous => previous.name.toLowerCase() === guess.name.toLowerCase())) {
    throw new GameError(409, 'You already guessed that subreddit.');
  }
  const correct = guess.name.toLowerCase() === puzzle.target.name.toLowerCase();
  const targetSize = puzzle.target.members;
  const guessSize = guess.members;
  progress.guesses.push({
    name: guess.name,
    correct,
    ...(puzzle.target.category && guess.category && {
      categoryMatch: guess.category === puzzle.target.category,
      targetCategory: puzzle.target.category,
    }),
    ...(targetSize !== undefined && guessSize !== undefined && {
      size: guessSize < targetSize ? 'larger' : guessSize > targetSize ? 'smaller' : 'same',
    }),
  });
  if (correct) progress.status = 'won';
  else if (progress.guesses.length === MAX_GUESSES) progress.status = 'lost';
  return {};
}
