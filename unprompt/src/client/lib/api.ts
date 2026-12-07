/**
 * Talks to the Devvit server. Outside Reddit (standalone web build) or when logged out, the same
 * shared service runs in the page against localStorage, so the game is fully playable offline.
 * The local engine is loaded lazily so the Reddit bundle stays small.
 */
import type { GuessResponse, HintResponse, InitResponse, MessageResponse, PuzzleKey } from '../../shared/api';
import { today } from '../../shared/dates';
import type { Store } from '../../shared/service';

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
const readHash = (k: string): Record<string, string> => {
  try {
    return JSON.parse(safeGet(k) ?? '{}') as Record<string, string>;
  } catch {
    return {};
  }
};

const LS = 'unp:ls:';
const mem = new Map<string, string>();
const localStore: Store = {
  get: async (k) => safeGet(LS + k) ?? mem.get(k),
  set: async (k, v) => {
    mem.set(k, v);
    safeSet(LS + k, v);
  },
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
const local = () => import('../../shared/service');

export type Mode = 'reddit' | 'local';

const json = async <T,>(res: Response): Promise<T> => (await res.json()) as T;

export const loadInit = async (key?: PuzzleKey): Promise<{ init: InitResponse; mode: Mode }> => {
  try {
    const res = await fetch(`/api/init${key ? `?key=${encodeURIComponent(key)}` : ''}`);
    if (!res.ok) throw new Error(String(res.status));
    const init = await json<InitResponse>(res);
    if (init.username) return { init, mode: 'reddit' };
    const s = await local();
    return { init: await s.buildInit(localStore, init.puzzle.key, LOCAL_USER, null), mode: 'local' };
  } catch {
    const s = await local();
    return { init: await s.buildInit(localStore, key ?? today(), LOCAL_USER, null), mode: 'local' };
  }
};

export type Result<T> = { ok: true; res: T } | { ok: false; message: string };

const post = async <T,>(path: string, body: unknown): Promise<Result<T>> => {
  try {
    const res = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const data = await json<T & { type: string; message?: string }>(res);
    if (!res.ok || data.type === 'error') return { ok: false, message: data.message ?? 'Something went wrong.' };
    return { ok: true, res: data };
  } catch {
    return { ok: false, message: 'Couldn’t reach Reddit. Check your connection.' };
  }
};

export const guess = async (mode: Mode, key: PuzzleKey, text: string): Promise<Result<GuessResponse>> => {
  if (mode === 'reddit') return post<GuessResponse>('/api/guess', { key, text });
  const s = await local();
  const out = await s.applyGuess(localStore, key, LOCAL_USER, text);
  return out.ok ? { ok: true, res: out.res } : { ok: false, message: out.message };
};

export const hint = async (mode: Mode, key: PuzzleKey, which: 'words' | 'ink'): Promise<Result<HintResponse>> => {
  if (mode === 'reddit') return post<HintResponse>('/api/hint', { key, which });
  const s = await local();
  const out = await s.applyHint(localStore, key, LOCAL_USER, which);
  return out.ok ? { ok: true, res: out.res } : { ok: false, message: out.message };
};

export const share = async (key: PuzzleKey): Promise<MessageResponse> => {
  const r = await post<MessageResponse>('/api/share', { key });
  return r.ok ? r.res : { type: 'message', ok: false, message: r.message };
};

export const subscribe = async (): Promise<MessageResponse> => {
  const r = await post<MessageResponse>('/api/subscribe', {});
  return r.ok ? r.res : { type: 'message', ok: false, message: r.message };
};

/** Hand-off from the feed card to the expanded view (which puzzle to open). */
const PENDING = 'unp:pending';
export const setPending = (key: PuzzleKey) => safeSet(PENDING, key);
export const takePending = (): PuzzleKey | undefined => {
  const v = safeGet(PENDING);
  if (v) safeSet(PENDING, '');
  return v || undefined;
};

export const isEmbedded = (): boolean => {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
};
