import type {
  ErrorResponse,
  InitResponse,
  LeaderboardResponse,
  PublishHoleResponse,
  RoundFinishResponse,
  RoundStartResponse,
  ShareResponse,
} from '../../shared/api';
import type { HoleSpec } from '../../shared/course';

const call = async <T>(path: string, body?: unknown): Promise<T> => {
  const res = await fetch(path, body === undefined ? undefined : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const data = (await res.json()) as T | ErrorResponse;
  if (!res.ok || (data && typeof data === 'object' && 'type' in data && data.type === 'error')) {
    throw new Error((data as ErrorResponse).message ?? `HTTP ${res.status}`);
  }
  return data as T;
};

export const api = {
  init: (lite = false) => call<InitResponse>(`/api/init${lite ? '?lite=1' : ''}`),
  leaderboard: (board: string) => call<LeaderboardResponse>(`/api/leaderboard?board=${encodeURIComponent(board)}`),
  start: (board: string) => call<RoundStartResponse>('/api/round/start', { board }),
  finish: (board: string, shots: string) => call<RoundFinishResponse>('/api/round/finish', { board, shots }),
  share: (board: string) => call<ShareResponse>('/api/share', { board }),
  publish: (spec: HoleSpec, shots: string) => call<PublishHoleResponse>('/api/holes/publish', { spec, shots }),
};
