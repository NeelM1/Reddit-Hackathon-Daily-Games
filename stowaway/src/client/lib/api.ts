/**
 * Talks to the Devvit server. When there is no server (opened outside Reddit) or the player
 * is logged out, the same shared service runs against localStorage so the game still works.
 */
import type { InitResponse, PackRequest, PackResponse, ShareResponse } from '../../shared/api';
import { currentSlot, type SlotKey } from '../../shared/engine/dates';
import type { Placement, Rotation } from '../../shared/engine/geometry';
import { applyPack, buildInit, type Store } from '../../shared/service';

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

type ZSet = Record<string, number>;
const readZ = (k: string): ZSet => {
  try {
    return JSON.parse(safeGet(k) ?? '{}') as ZSet;
  } catch {
    return {};
  }
};
const sortedZ = (k: string) => Object.entries(readZ(k)).sort((a, b) => a[1] - b[1]);

export const localStore: Store = {
  get: async (k) => safeGet(k),
  set: async (k, v) => safeSet(k, v),
  zAdd: async (k, m, s) => safeSet(k, JSON.stringify({ ...readZ(k), [m]: s })),
  zRank: async (k, m) => {
    const i = sortedZ(k).findIndex(([mm]) => mm === m);
    return i < 0 ? undefined : i;
  },
  zTop: async (k, n) => sortedZ(k).slice(0, n).map(([member, score]) => ({ member, score })),
  zCard: async (k) => Object.keys(readZ(k)).length,
};

const LOCAL_USER = 'local-player';

export type Mode = 'reddit' | 'local';

const getJSON = async <T,>(res: Response): Promise<T> => (await res.json()) as T;

export const loadInit = async (date?: SlotKey): Promise<{ init: InitResponse; mode: Mode }> => {
  try {
    const res = await fetch(`/api/init${date ? `?date=${date}` : ''}`);
    if (!res.ok) throw new Error(String(res.status));
    const init = await getJSON<InitResponse>(res);
    if (init.username) return { init, mode: 'reddit' };
    // Logged out on Reddit: play against local storage but keep the post's date.
    return { init: await buildInit(localStore, init.date, LOCAL_USER, null), mode: 'local' };
  } catch {
    return { init: await buildInit(localStore, date ?? currentSlot(), LOCAL_USER, null), mode: 'local' };
  }
};

export type PackResult = { ok: true; res: PackResponse } | { ok: false; message: string };

export const submitPack = async (mode: Mode, req: PackRequest): Promise<PackResult> => {
  if (mode === 'reddit') {
    try {
      const res = await fetch('/api/pack', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(req),
      });
      const body = await getJSON<PackResponse | { type: 'error'; message: string }>(res);
      if (body.type === 'pack') return { ok: true, res: body };
      return { ok: false, message: body.message };
    } catch {
      return { ok: false, message: 'Could not reach Reddit. Check your connection and try again.' };
    }
  }
  const out = await applyPack(localStore, req.date, LOCAL_USER, 'you', req.placements, req.elapsedMs);
  return out.ok ? { ok: true, res: out.res } : { ok: false, message: out.message };
};

export const shareToThread = async (date: SlotKey): Promise<ShareResponse> => {
  try {
    const res = await fetch('/api/share', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ date }),
    });
    const body = await getJSON<ShareResponse | { type: 'error'; message: string }>(res);
    return body.type === 'share' ? body : { type: 'share', posted: false, message: body.message };
  } catch {
    return { type: 'share', posted: false, message: 'Could not reach Reddit.' };
  }
};

/* ───────── in-progress draft (survives reloads) ───────── */

export interface Draft {
  placements: Placement[];
  trayRot: Record<string, Rotation>;
  startedAt: number | null;
}

const draftKey = (scope: string) => `stowaway:draft:${scope}`;

export const loadDraft = (scope: string): Draft | null => {
  try {
    const raw = safeGet(draftKey(scope));
    return raw ? (JSON.parse(raw) as Draft) : null;
  } catch {
    return null;
  }
};

export const saveDraft = (scope: string, d: Draft) => safeSet(draftKey(scope), JSON.stringify(d));

export const seenHelp = () => safeGet('stowaway:help-seen') === '1';
export const markHelpSeen = () => safeSet('stowaway:help-seen', '1');
