import type { ArchiveResponse, AttemptResponse, DayResponse, ErrorResponse, LockResponse, ShareResponse, SubscribeResponse } from '../../shared/api';
import type { DayKey } from '../../shared/dates';
import type { PlacedBlock } from '../../shared/shapes';

export class ApiError extends Error {}

const call = async <T>(path: string, body?: unknown): Promise<T> => {
  const res = await fetch(path, body === undefined ? undefined : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const json = (await res.json().catch(() => ({ type: 'error', message: 'Network error' }))) as T | ErrorResponse;
  if (!res.ok || (json as ErrorResponse).type === 'error') throw new ApiError((json as ErrorResponse).message ?? 'Something went wrong');
  return json as T;
};

export const api = {
  day: (date?: DayKey) => call<DayResponse>(`/api/day${date ? `?date=${date}` : ''}`),
  archive: () => call<ArchiveResponse>('/api/archive'),
  attempt: (date: DayKey) => call<AttemptResponse>('/api/attempt', { date }),
  lock: (date: DayKey, blocks: PlacedBlock[]) => call<LockResponse>('/api/lock', { date, blocks }),
  share: (date: DayKey) => call<ShareResponse>('/api/share', { date }),
  subscribe: () => call<SubscribeResponse>('/api/subscribe', {}),
};

/** Hand-off from the feed card to the expanded game (same origin storage, best effort). */
const HANDOFF = 'cantilever:handoff';
export const setHandoff = (v: { play?: boolean; archive?: boolean; date?: DayKey }) => {
  try {
    localStorage.setItem(HANDOFF, JSON.stringify({ ...v, at: Date.now() }));
  } catch {
    /* ignore */
  }
};
export const takeHandoff = (): { play?: boolean; archive?: boolean; date?: DayKey } | null => {
  try {
    const raw = localStorage.getItem(HANDOFF);
    localStorage.removeItem(HANDOFF);
    if (!raw) return null;
    const v = JSON.parse(raw) as { play?: boolean; archive?: boolean; date?: DayKey; at: number };
    return Date.now() - v.at < 20_000 ? v : null;
  } catch {
    return null;
  }
};
