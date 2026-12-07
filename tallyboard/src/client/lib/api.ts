/**
 * Talks to the Devvit server. Outside Reddit, or when logged out, the same shared service runs
 * against localStorage so the game is still fully playable.
 */
import type { DeclareResponse, InitResponse, MessageResponse } from '../../shared/api';
import { today, type DayKey } from '../../shared/dates';
import type { Move } from '../../shared/puzzle';
import { applyDeclare, buildInit, keys, readPlay, type Store } from '../../shared/service';

const safeGet = (k: string): string | undefined => {
  try {
    return localStorage.getItem(k) ?? undefined;
  } catch {
    return undefined;
  }
};
const safeSet = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* storage blocked: progress lasts for this session only */
  }
};
const safeDel = (k: string) => {
  try {
    localStorage.removeItem(k);
  } catch {
    /* ignore */
  }
};

const readHash = (k: string): Record<string, string> => {
  try {
    return JSON.parse(safeGet(k) ?? '{}') as Record<string, string>;
  } catch {
    return {};
  }
};

const LS = 'tally:ls:';
export const localStore: Store = {
  get: async (k) => safeGet(LS + k),
  set: async (k, v) => safeSet(LS + k, v),
  hSet: async (k, f, v) => safeSet(LS + k, JSON.stringify({ ...readHash(LS + k), [f]: v })),
  hGetAll: async (k) => readHash(LS + k),
  hIncrBy: async (k, f, by) => {
    const h = readHash(LS + k);
    const n = (Number(h[f] ?? 0) || 0) + by;
    safeSet(LS + k, JSON.stringify({ ...h, [f]: String(n) }));
    return n;
  },
};

const LOCAL_USER = 'local-player';

export type Mode = 'reddit' | 'local';

const json = async <T,>(res: Response): Promise<T> => (await res.json()) as T;

export const loadInit = async (date?: DayKey): Promise<{ init: InitResponse; mode: Mode }> => {
  try {
    const res = await fetch(`/api/init${date ? `?date=${date}` : ''}`);
    if (!res.ok) throw new Error(String(res.status));
    const init = await json<InitResponse>(res);
    if (init.username) return { init, mode: 'reddit' };
    return { init: await buildInit(localStore, init.date, LOCAL_USER, null), mode: 'local' };
  } catch {
    return { init: await buildInit(localStore, date ?? today(), LOCAL_USER, null), mode: 'local' };
  }
};

export type DeclareResult = { ok: true; res: DeclareResponse } | { ok: false; message: string };

export const declare = async (mode: Mode, date: DayKey, moves: Move[], pick: number, ms: number): Promise<DeclareResult> => {
  if (mode === 'reddit') {
    try {
      const res = await fetch('/api/declare', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ date, moves, pick, ms }),
      });
      const body = await json<DeclareResponse | { type: 'error'; message: string }>(res);
      return body.type === 'declare' ? { ok: true, res: body } : { ok: false, message: body.message };
    } catch {
      return { ok: false, message: 'Couldn’t reach Reddit. Try declaring again.' };
    }
  }
  const out = await applyDeclare(localStore, date, LOCAL_USER, moves, pick, ms);
  return out.ok ? { ok: true, res: out.res } : { ok: false, message: out.message };
};

const post = async (path: string, body: unknown): Promise<MessageResponse> => {
  try {
    const res = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const b = await json<MessageResponse | { type: 'error'; message: string }>(res);
    return b.type === 'message' ? b : { type: 'message', ok: false, message: b.message };
  } catch {
    return { type: 'message', ok: false, message: 'Couldn’t reach Reddit.' };
  }
};

export const shareToThread = async (mode: Mode, date: DayKey): Promise<MessageResponse> => {
  if (mode === 'local') {
    const rec = await readPlay(localStore, date, LOCAL_USER);
    if (rec) await localStore.set(keys.play(date, LOCAL_USER), JSON.stringify({ ...rec, shared: true }));
    return { type: 'message', ok: false, message: 'Open this post on Reddit, logged in, to comment.' };
  }
  return post('/api/share', { date });
};

export const subscribe = async (mode: Mode): Promise<MessageResponse> =>
  mode === 'local' ? { type: 'message', ok: false, message: 'Log in on Reddit to subscribe.' } : post('/api/subscribe', {});

/* ───────── small client prefs ───────── */

export const seenHint = (k: string) => safeGet(`tally:hint:${k}`) === '1';
export const markHint = (k: string) => safeSet(`tally:hint:${k}`, '1');

/** Splash → expanded hand-off: which board / drawer to open. */
export type Pending = { date?: DayKey; drawer?: 'archive' };
export const setPending = (v: Pending) => safeSet('tally:pending', JSON.stringify(v));
export const takePending = (): Pending => {
  const raw = safeGet('tally:pending');
  safeDel('tally:pending');
  try {
    return raw ? (JSON.parse(raw) as Pending) : {};
  } catch {
    return {};
  }
};

/** In-progress working and clock survive a reload. */
export interface Draft {
  moves: Move[];
  startedAt: number;
}
export const loadDraft = (date: DayKey): Draft | null => {
  try {
    const raw = safeGet(`tally:draft:${date}`);
    return raw ? (JSON.parse(raw) as Draft) : null;
  } catch {
    return null;
  }
};
export const saveDraft = (date: DayKey, d: Draft) => safeSet(`tally:draft:${date}`, JSON.stringify(d));
export const clearDraft = (date: DayKey) => safeDel(`tally:draft:${date}`);
