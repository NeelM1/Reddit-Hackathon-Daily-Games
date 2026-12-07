export const MAX_GUESSES = 5;

export const HINTS = [
  { id: 'flair', label: 'Reveal post flair' },
  { id: 'members', label: 'Reveal member count' },
  { id: 'comment_sentence', label: 'Reveal a comment sentence' },
] as const;

export type HintId = (typeof HINTS)[number]['id'];
export type Status = 'playing' | 'won' | 'lost' | 'gave_up';

export type Token = {
  id: string;
  length: number;
  isWord: boolean;
} & ({ revealed: true; text: string } | { revealed: false });

export type Probe = { word: string; hits: number; tokenIds: string[] };
export type SubredditGuess = {
  name: string;
  correct: boolean;
  categoryMatch?: boolean;
  targetCategory?: string;
  size?: 'larger' | 'smaller' | 'same';
};

export type Progress = {
  probes: Probe[];
  guesses: SubredditGuess[];
  hints: HintId[];
  status: Status;
};

export type PuzzleView = {
  id: number;
  dailyId: number;
  archive: number[];
  sample: boolean;
  sourceUrl?: string;
  availableHints: HintId[];
  subreddit: { length: number; name?: string };
  post: {
    authorLength: number;
    author?: string;
    year: number;
    upvotes: number;
    ratio?: number;
    flairLength: number;
    flair?: string;
    title: Token[];
    body: Token[][];
  };
  comment: { upvotes: number; tokens: Token[]; reply: Token[] };
  members?: string;
  progress: Progress;
  canShare: boolean;
};

export type ActionResult = {
  puzzle: PuzzleView;
  probe?: Probe & { duplicate: boolean; revealed: Token[] };
};

export function resultText(id: number, progress: Progress, markdown = false): string {
  const outcome = {
    won: 'Solved',
    lost: 'Out of guesses',
    gave_up: 'Revealed the answer',
    playing: 'In progress',
  }[progress.status];
  const heading = `Reddactle #${id} · ${outcome}`;
  const stats = `${progress.probes.length} word probes · ${progress.guesses.length}/${MAX_GUESSES} subreddit guesses · ${progress.hints.length} hints used`;
  return markdown ? `**${heading}**\n\n${stats}` : `${heading}\n${stats}`;
}

export function formatVotes(count: number): string {
  return new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 })
    .format(count).toLowerCase();
}
