/**
 * Talks to the Devvit server. Outside Reddit, or when logged out, the same shared service runs
 * against localStorage so the game is still fully playable.
 */
import type { CrackResponse, InitResponse, MessageResponse } from '../../shared/api';
import type { Combo } from '../../shared/combo';
import { today, type DayKey } from '../../shared/dates';
import { applyCrack, buildInit, type Store } from '../../shared/service';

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

const LS = 'tumbler:ls:';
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

export type CrackResult = { ok: true; res: CrackResponse } | { ok: false; message: string };

export const crack = async (mode: Mode, date: DayKey, guess: Combo): Promise<CrackResult> => {
  if (mode === 'reddit') {
    try {
      const res = await fetch('/api/crack', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ date, guess }),
      });
      const body = await json<CrackResponse | { type: 'error'; message: string }>(res);
      return body.type === 'crack' ? { ok: true, res: body } : { ok: false, message: body.message };
    } catch {
      return { ok: false, message: 'Could not reach Reddit. Try the lever again.' };
    }
  }
  const out = await applyCrack(localStore, date, LOCAL_USER, guess);
  return out.ok ? { ok: true, res: out.res } : { ok: false, message: out.message };
};

const post = async (path: string, body: unknown): Promise<MessageResponse> => {
  try {
    const res = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const b = await json<MessageResponse | { type: 'error'; message: string }>(res);
    return b.type === 'message' ? b : { type: 'message', ok: false, message: b.message };
  } catch {
    return { type: 'message', ok: false, message: 'Could not reach Reddit.' };
  }
};

export const shareToThread = async (mode: Mode, date: DayKey): Promise<MessageResponse> => {
  if (mode === 'local') return { type: 'message', ok: false, message: 'Open this post on Reddit, logged in, to comment.' };
  return post('/api/share', { date });
};

export const subscribe = async (mode: Mode): Promise<MessageResponse> =>
  mode === 'local' ? { type: 'message', ok: false, message: 'Log in on Reddit to subscribe.' } : post('/api/subscribe', {});

/* ───────── small client prefs ───────── */

export const seenHint = (k: string) => safeGet(`tumbler:hint:${k}`) === '1';
export const markHint = (k: string) => safeSet(`tumbler:hint:${k}`, '1');

/** Splash → expanded hand-off: which vault / drawer to open. */
export const setPending = (v: { date?: DayKey; drawer?: 'shelf' | 'archive' }) => safeSet('tumbler:pending', JSON.stringify(v));
export const takePending = (): { date?: DayKey; drawer?: 'shelf' | 'archive' } => {
  const raw = safeGet('tumbler:pending');
  safeDel('tumbler:pending');
  try {
    return raw ? (JSON.parse(raw) as { date?: DayKey; drawer?: 'shelf' | 'archive' }) : {};
  } catch {
    return {};
  }
};

/** In-progress pin slots survive a reload. */
export const loadSlots = (date: DayKey): (number | null)[] | null => {
  try {
    const raw = safeGet(`tumbler:slots:${date}`);
    return raw ? (JSON.parse(raw) as (number | null)[]) : null;
  } catch {
    return null;
  }
};
export const saveSlots = (date: DayKey, s: (number | null)[]) => safeSet(`tumbler:slots:${date}`, JSON.stringify(s));
