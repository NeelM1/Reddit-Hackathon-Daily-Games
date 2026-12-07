/**
 * Talks to the Devvit server for logged-in players. Logged-out players (or a dead connection)
 * fall back to the same shared engine running against localStorage, so the game always works.
 */
import { context } from '@devvit/web/client';
import { applyGuess, buildState, type KV } from '../shared/engine';
import { isPlayableDay, utcDayKey, type DayKey } from '../shared/ladder';
import type { Community, ErrorResponse, ShareResponse, StateResponse } from '../shared/api';

export const pickDay = (): DayKey => {
  const q = new URLSearchParams(location.search).get('day');
  if (isPlayableDay(q)) return q;
  let d: unknown;
  try {
    // `context` only exists inside Reddit's webview.
    d = context?.postData ? Reflect.get(context.postData, 'day') : undefined;
  } catch {
    d = undefined;
  }
  return isPlayableDay(d) ? d : utcDayKey();
};

const localKV: KV = {
  get: async (k) => {
    try {
      return localStorage.getItem(k) ?? undefined;
    } catch {
      return undefined;
    }
  },
  set: async (k, v) => {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* storage blocked: progress lasts for this session only */
    }
  },
  hIncrBy: async () => 0, // community stats are server-only
  hGetAll: async () => ({}),
};

const isError = (v: unknown): v is ErrorResponse => typeof v === 'object' && v !== null && Reflect.get(v, 'type') === 'error';

const call = async <T>(path: string, init?: RequestInit): Promise<T> => {
  const res = await fetch(path, { ...init, headers: { 'Content-Type': 'application/json' } });
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok || isError(body) || body === null) throw new Error(isError(body) ? body.message : `HTTP ${res.status}`);
  return body as T;
};

export type Backend = {
  remote: boolean;
  state(): Promise<StateResponse>;
  /** Resolves with the new state or rejects with a player-facing message. */
  guess(word: string): Promise<StateResponse>;
  share(): Promise<string>;
};

export const connect = async (day: DayKey): Promise<{ backend: Backend; state: StateResponse }> => {
  let server: StateResponse | null = null;
  try {
    server = await call<StateResponse>(`/api/state?day=${day}`);
  } catch (e) {
    console.warn('[reddle] server unavailable, playing offline', e);
  }

  if (server?.loggedIn) {
    const backend: Backend = {
      remote: true,
      state: () => call<StateResponse>(`/api/state?day=${day}`),
      guess: (word) => call<StateResponse>('/api/guess', { method: 'POST', body: JSON.stringify({ day, word }) }),
      share: async () =>
        (await call<ShareResponse>('/api/share', { method: 'POST', body: JSON.stringify({ day }) })).message,
    };
    return { backend, state: server };
  }

  const community: Community | undefined = server?.community;
  const withCommunity = (s: StateResponse): StateResponse => (community ? { ...s, community } : s);
  const backend: Backend = {
    remote: false,
    state: async () => withCommunity(await buildState(localKV, day, 'local', false)),
    guess: async (word) => {
      const r = await applyGuess(localKV, day, 'local', false, word);
      if (!r.ok) throw new Error(r.message);
      return withCommunity(r.state);
    },
    share: async () => {
      throw new Error('Log in to post your result.');
    },
  };
  return { backend, state: await backend.state() };
};
