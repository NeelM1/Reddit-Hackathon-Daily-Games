import type {
  ErrorResponse,
  GhostsResponse,
  InitResponse,
  LeaderboardResponse,
  LiveryResponse,
  RecapRunsResponse,
  RunAbortRequest,
  RunAbortResponse,
  RunFinishRequest,
  RunFinishResponse,
  RunStartRequest,
  RunStartResponse,
  ShareRequest,
  ShareResponse,
} from '../../shared/api';
import type { Livery } from '../../shared/livery';

export class ApiError extends Error {}

let journeyId: string | null = null;
export const setJourneyId = (id: string | null): void => {
  journeyId = id;
};
export const getJourneyId = (): string | null => journeyId;

const isError = (v: unknown): v is ErrorResponse =>
  typeof v === 'object' && v !== null && Reflect.get(v, 'type') === 'error';

/** Responses carry a `type` discriminant set by our typed server routes; check it on arrival. */
const typed =
  <T extends { type: string }>(type: T['type']) =>
  (v: unknown): v is T =>
    typeof v === 'object' && v !== null && Reflect.get(v, 'type') === type;

const request = async <T>(
  path: string,
  guard: (v: unknown) => v is T,
  init?: RequestInit,
  keepalive = false
): Promise<T> => {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (journeyId) headers['x-devvit-journey-id'] = journeyId;
  const res = await fetch(path, { ...init, headers, keepalive });
  let body: unknown;
  try {
    body = await res.json();
  } catch {
    throw new ApiError(`HTTP ${res.status}`);
  }
  if (!res.ok || isError(body)) {
    throw new ApiError(isError(body) ? body.message : `HTTP ${res.status}`);
  }
  if (!guard(body)) throw new ApiError('Unexpected response');
  return body;
};

const post = <T>(path: string, guard: (v: unknown) => v is T, body: unknown, keepalive = false): Promise<T> =>
  request<T>(path, guard, { method: 'POST', body: JSON.stringify(body) }, keepalive);

export const api = {
  init: (lite = false) => request(lite ? '/api/init?lite=1' : '/api/init', typed<InitResponse>('init')),
  leaderboard: (day: string) =>
    request(`/api/leaderboard?day=${encodeURIComponent(day)}`, typed<LeaderboardResponse>('leaderboard')),
  ghosts: (day: string) => request(`/api/ghosts?day=${encodeURIComponent(day)}`, typed<GhostsResponse>('ghosts')),
  start: (body: RunStartRequest) => post('/api/run/start', typed<RunStartResponse>('run-start'), body, true),
  finish: (body: RunFinishRequest) => post('/api/run/finish', typed<RunFinishResponse>('run-finish'), body, true),
  livery: (livery: Livery) => post('/api/livery', typed<LiveryResponse>('livery'), { livery }),
  share: (body: ShareRequest) => post('/api/share', typed<ShareResponse>('share'), body),
  abort: (body: RunAbortRequest) => post('/api/run/abort', typed<RunAbortResponse>('run-abort'), body, true),
  recapRuns: (day: string, cursor: number) =>
    request(`/api/recap/runs?day=${encodeURIComponent(day)}&cursor=${cursor}`, typed<RecapRunsResponse>('recap-runs')),
};
