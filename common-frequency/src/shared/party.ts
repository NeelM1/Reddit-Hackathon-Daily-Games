import { callPoints, guessPoints } from './scoring';
import type { Side } from './scoring';

export const WINNING_SCORE = 10;

export type TeamIndex = 0 | 1;

export type PartyTeam = {
  name: string;
  score: number;
};

export type PartyPhase =
  'setup' | 'handoff' | 'psychic' | 'guess' | 'call' | 'reveal' | 'over';

export type PartyTurn = {
  cardId: number;
  side: 0 | 1;
  target: number;
  clue: string;
  dial: number;
  call: Side | null;
  points: number;
  callPoint: number;
  catchUp: boolean;
};

export type PartyState = {
  phase: PartyPhase;
  teams: [PartyTeam, PartyTeam];
  active: TeamIndex;
  turn: PartyTurn | null;
  turnNumber: number;
  usedCards: number[];
  winner: TeamIndex | null;
};

export type PartyAction =
  | { type: 'start'; names: [string, string] }
  | { type: 'draw'; cardId: number; target: number }
  | { type: 'flip' }
  | { type: 'clue'; clue: string }
  | { type: 'dial'; value: number }
  | { type: 'lock' }
  | { type: 'call'; side: Side }
  | { type: 'next' }
  | { type: 'reset' };

export const initialParty = (): PartyState => ({
  phase: 'setup',
  teams: [
    { name: 'Team Left', score: 0 },
    { name: 'Team Right', score: 1 },
  ],
  active: 0,
  turn: null,
  turnNumber: 0,
  usedCards: [],
  winner: null,
});

export const otherTeam = (team: TeamIndex): TeamIndex => (team === 0 ? 1 : 0);

export const decideWinner = (
  teams: [PartyTeam, PartyTeam]
): TeamIndex | null => {
  const [a, b] = teams;
  if (a.score < WINNING_SCORE && b.score < WINNING_SCORE) return null;
  if (a.score === b.score) return null;
  return a.score > b.score ? 0 : 1;
};

const withScore = (
  teams: [PartyTeam, PartyTeam],
  team: TeamIndex,
  delta: number
): [PartyTeam, PartyTeam] => {
  const next: [PartyTeam, PartyTeam] = [{ ...teams[0] }, { ...teams[1] }];
  next[team].score += delta;
  return next;
};

export const partyReducer = (
  state: PartyState,
  action: PartyAction
): PartyState => {
  switch (action.type) {
    case 'start':
      return {
        ...initialParty(),
        phase: 'handoff',
        teams: [
          { name: action.names[0].trim() || 'Team Left', score: 0 },
          { name: action.names[1].trim() || 'Team Right', score: 1 },
        ],
      };
    case 'draw':
      if (state.phase !== 'handoff') return state;
      return {
        ...state,
        phase: 'psychic',
        turnNumber: state.turnNumber + 1,
        usedCards: [...state.usedCards, action.cardId],
        turn: {
          cardId: action.cardId,
          side: 0,
          target: action.target,
          clue: '',
          dial: 90,
          call: null,
          points: 0,
          callPoint: 0,
          catchUp: false,
        },
      };
    case 'flip':
      if (state.phase !== 'psychic' || !state.turn) return state;
      return {
        ...state,
        turn: { ...state.turn, side: state.turn.side === 0 ? 1 : 0 },
      };
    case 'clue':
      if (state.phase !== 'psychic' || !state.turn) return state;
      return {
        ...state,
        phase: 'guess',
        turn: { ...state.turn, clue: action.clue.trim() },
      };
    case 'dial':
      if (state.phase !== 'guess' || !state.turn) return state;
      return {
        ...state,
        turn: {
          ...state.turn,
          dial: Math.min(180, Math.max(0, action.value)),
        },
      };
    case 'lock':
      if (state.phase !== 'guess') return state;
      return { ...state, phase: 'call' };
    case 'call': {
      if (state.phase !== 'call' || !state.turn) return state;
      const turn = state.turn;
      const points = guessPoints(turn.target, turn.dial);
      const callPoint = callPoints(turn.target, turn.dial, action.side);
      const scored = withScore(state.teams, state.active, points);
      const teams = withScore(scored, otherTeam(state.active), callPoint);
      const catchUp =
        points === 4 &&
        teams[state.active].score < teams[otherTeam(state.active)].score;
      return {
        ...state,
        phase: 'reveal',
        teams,
        turn: { ...turn, call: action.side, points, callPoint, catchUp },
      };
    }
    case 'next': {
      if (state.phase !== 'reveal' || !state.turn) return state;
      const winner = decideWinner(state.teams);
      if (winner !== null) {
        return { ...state, phase: 'over', winner };
      }
      return {
        ...state,
        phase: 'handoff',
        active: state.turn.catchUp ? state.active : otherTeam(state.active),
        turn: null,
      };
    }
    case 'reset':
      return initialParty();
  }
};
