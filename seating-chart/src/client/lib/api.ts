import type { ErrorResponse, InitResponse, ShareResponse, SolveRequest, SolveResponse, SubscribeResponse } from '../../shared/api';
import { currentDay, venueIndexForDay } from '../../shared/dates';
import { VENUE_COUNT, venueAt } from '../../shared/venues';

const call = async <T>(url: string, init?: RequestInit): Promise<T> => {
  const res = await fetch(url, { ...init, headers: { 'Content-Type': 'application/json' } });
  const data = (await res.json().catch(() => null)) as T | ErrorResponse | null;
  if (!res.ok || !data || (data as ErrorResponse).type === 'error') {
    throw new Error((data as ErrorResponse | null)?.message ?? `HTTP ${res.status}`);
  }
  return data as T;
};

/** Used when the API is unreachable: everything still plays, nothing is saved. */
export const offlineInit = (day = currentDay()): InitResponse => {
  const today = currentDay();
  return {
    type: 'init',
    username: null,
    today,
    day,
    venueIndex: venueIndexForDay(day, VENUE_COUNT),
    solves: 0,
    record: null,
    percentile: null,
    streak: { current: 0, best: 0, lastDay: null },
    archive: Array.from({ length: Math.min(30, today) }, (_, i) => {
      const d = today - i;
      const vi = venueIndexForDay(d, VENUE_COUNT);
      return { day: d, venueIndex: vi, title: venueAt(vi).title, solved: null };
    }),
    subscribed: false,
    subreddit: 'seatingchartgame',
  };
};

export const fetchInit = (day?: number) => call<InitResponse>(`/api/init${day ? `?day=${day}` : ''}`);
export const postSolve = (body: SolveRequest) => call<SolveResponse>('/api/solve', { method: 'POST', body: JSON.stringify(body) });
export const postShare = (day: number) => call<ShareResponse>('/api/share', { method: 'POST', body: JSON.stringify({ day }) });
export const postSubscribe = () => call<SubscribeResponse>('/api/subscribe', { method: 'POST', body: '{}' });
