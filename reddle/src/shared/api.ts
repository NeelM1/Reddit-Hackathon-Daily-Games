export type GameState = { guesses: string[]; done: boolean };

export type PlayerStats = {
  wins: number;
  /** Sum of extra guesses over all wins. */
  extra: number;
  cur: number;
  best: number;
  /** Puzzle number of the last win. */
  last: number | null;
  /** Wins by extra guesses: 0..5, 6+. */
  dist: number[];
};

export type Community = { players: number; solved: number; extraSum: number; dist: number[] };

export type StateResponse = {
  type: 'state';
  day: string;
  number: number;
  start: string;
  best: number;
  game: GameState;
  stats: PlayerStats;
  community: Community;
  loggedIn: boolean;
};

export type GuessRequest = { day: string; word: string };
export type ShareRequest = { day: string };
export type ShareResponse = { type: 'share'; posted: boolean; message: string };
export type ErrorResponse = { type: 'error'; message: string };
