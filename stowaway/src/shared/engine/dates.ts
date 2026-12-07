/**
 * A new case drops every 12 hours, at 00:00 and 12:00 UTC.
 * Each case is identified by its slot key: "YYYY-MM-DD-am" or "YYYY-MM-DD-pm" (UTC halves).
 * Keys sort chronologically as plain strings ("am" < "pm").
 */
export type SlotKey = string;

export const SLOT_MS = 12 * 3_600_000;

/** Case #1. */
export const EPOCH: SlotKey = '2026-11-23-pm';

const SLOT_RE = /^(\d{4}-\d{2}-\d{2})-(am|pm)$/;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

export const slotKeyAt = (ms: number = Date.now()): SlotKey => {
  const d = new Date(ms);
  return `${d.toISOString().slice(0, 10)}-${d.getUTCHours() < 12 ? 'am' : 'pm'}`;
};

export const currentSlot = (): SlotKey => slotKeyAt();

/** Start of a slot in ms since the epoch (NaN if malformed). */
export const slotStart = (k: SlotKey): number => {
  const m = SLOT_RE.exec(k);
  if (!m) return Number.NaN;
  return Date.parse(`${m[1]}T00:00:00Z`) + (m[2] === 'pm' ? SLOT_MS : 0);
};

export const isSlotKey = (v: unknown): v is SlotKey =>
  typeof v === 'string' && !Number.isNaN(slotStart(v)) && slotKeyAt(slotStart(v)) === v;

export const addSlots = (k: SlotKey, n: number): SlotKey => slotKeyAt(slotStart(k) + n * SLOT_MS);

export const puzzleNumber = (k: SlotKey): number => Math.round((slotStart(k) - slotStart(EPOCH)) / SLOT_MS) + 1;

/** A case exists for every slot from EPOCH up to the current one. */
export const isPlayableSlot = (v: unknown, current: SlotKey = currentSlot()): v is SlotKey =>
  isSlotKey(v) && v >= EPOCH && v <= current;

/** Older posts stored a plain date; treat that as the day's morning case. */
export const normalizeSlot = (v: unknown): unknown => (typeof v === 'string' && DAY_RE.test(v) ? `${v}-am` : v);

export const msUntilNextSlot = (now = Date.now()): number => SLOT_MS - (now % SLOT_MS);

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

/** "Nov 26 · AM" */
export const slotLabel = (k: SlotKey): string => {
  const m = SLOT_RE.exec(k);
  if (!m) return k;
  const [, mo, d] = m[1]!.split('-').map(Number);
  
  return `${MONTHS[(mo ?? 1) - 1]} ${d} · ${m[2]!.toUpperCase()}`;
};
