import type { Side } from './scoring';

export type PromptInput = {
  conceptLeft: string;
  conceptRight: string;
  clue: string;
  target: number;
};

export type RevealData = {
  target: number;
  yourGuess: number | null;
  points: number | null;
  average: number | null;
  guessCount: number;
  onFrequency: number;
  bullseyes: number;
  histogram: number[];
  crowdBefore: number | null;
  call: Side | null;
  callPoints: number | null;
  beatPercent: number | null;
};

export type RoundView = {
  id: string;
  conceptLeft: string;
  conceptRight: string;
  clue: string;
  author: string;
  createdAt: number;
  guessCount: number;
  isAuthor: boolean;
  hasGuessed: boolean;
  pendingCall: number | null;
  reveal: RevealData | null;
};

export type GuessResult =
  | { status: 'awaitingCall'; crowd: number }
  | { status: 'revealed'; reveal: RevealData };

export type LeaderboardEntry = {
  username: string;
  points: number;
  rank: number;
};

export type LeaderboardView = {
  top: LeaderboardEntry[];
  me: LeaderboardEntry | null;
  psychics: LeaderboardEntry[];
};

export type DraftView = {
  cardId: number;
  sides: [{ left: string; right: string }, { left: string; right: string }];
  target: number;
};

export type DailyView = {
  number: number;
  day: string;
  rounds: RoundView[];
  streak: number;
  bestStreak: number;
  complete: boolean;
  postUrl: string | null;
};

export type PostInfo =
  | {
      kind: 'round';
      clue: string;
      conceptLeft: string;
      conceptRight: string;
      guessCount: number;
      author: string;
    }
  | { kind: 'daily'; number: number }
  | { kind: 'hub' };
