/**
 * Deterministic shift (one per 12-hour slot): 5 trays (3 with contraband, 2 clean, shuffled), each a carry-on with 6–10
 * overlapping items. Same slot → same shift on every server and in the local harness.
 */
import { catalog } from './catalog';
import type { SlotKey } from './dates';
import { shiftNumber } from './dates';
import type { BagDef, ItemDef, PublicItem, PublicTray, RuleId } from './types';
import { TRAY_H, TRAY_W, TRAYS_PER_SHIFT } from './types';

/* ───────── seeded randomness ───────── */

const hash = (s: string): number => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};

export type Rng = () => number;

export const mulberry32 = (seed: number): Rng => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const int = (r: Rng, lo: number, hi: number): number => lo + Math.floor(r() * (hi - lo + 1));
const pick = <T>(r: Rng, xs: readonly T[]): T => {
  if (!xs.length) throw new Error('pick from empty list');
  return xs[Math.floor(r() * xs.length)]!;
};
const shuffle = <T>(r: Rng, xs: readonly T[]): T[] => {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
};

/* ───────── canonical shift ───────── */

export interface PlacedItem {
  uid: string;
  def: ItemDef;
  x: number;
  y: number;
  rot: number;
}

export interface CanonTray {
  index: number;
  bag: BagDef;
  bagRot: 0 | 180;
  items: PlacedItem[];
}

export interface Shift {
  date: SlotKey;
  number: number;
  trays: CanonTray[];
}

interface Box {
  x: number;
  y: number;
  hx: number;
  hy: number;
}

const halfExtents = (w: number, h: number, rotDeg: number): { hx: number; hy: number } => {
  const t = (rotDeg * Math.PI) / 180;
  const c = Math.abs(Math.cos(t));
  const s = Math.abs(Math.sin(t));
  return { hx: (w / 2) * c + (h / 2) * s, hy: (w / 2) * s + (h / 2) * c };
};

const overlap = (a: Box, b: Box): number => {
  const ox = Math.min(a.x + a.hx, b.x + b.hx) - Math.max(a.x - a.hx, b.x - b.hx);
  const oy = Math.min(a.y + a.hy, b.y + b.hy) - Math.max(a.y - a.hy, b.y - b.hy);
  return ox > 0 && oy > 0 ? ox * oy : 0;
};

interface Area {
  x: number;
  y: number;
  w: number;
  h: number;
}

const fits = (it: ItemDef, a: Area): boolean => {
  const lo = Math.min(it.w, it.h);
  const hi = Math.max(it.w, it.h);
  return hi <= Math.max(a.w, a.h) - 6 && lo <= Math.min(a.w, a.h) - 6;
};

const SOFT = new Set(['clothing', 'footwear', 'reading']);

/** Place items inside the area, preferring low overlap; the occluder (if any) is laid over `target`. */
const placeAll = (r: Rng, defs: ItemDef[], area: Area, occluder: ItemDef | null, target: ItemDef | null): { def: ItemDef; x: number; y: number; rot: number }[] => {
  const order = [...defs].sort((a, b) => Number(SOFT.has(b.cat)) - Number(SOFT.has(a.cat)) || b.w * b.h - a.w * a.h);
  const placed: { def: ItemDef; box: Box; rot: number }[] = [];
  const tryPlace = (def: ItemDef, wantOver: Box | null) => {
    let best: { box: Box; rot: number; score: number } | null = null;
    for (let i = 0; i < 70; i++) {
      const fitsFlat = def.w <= area.w - 6 && def.h <= area.h - 6;
      const fitsTall = def.h <= area.w - 6 && def.w <= area.h - 6;
      let base = fitsFlat && fitsTall ? (r() < 0.5 ? 0 : 90) : fitsFlat ? 0 : 90;
      if (r() < 0.5) base += 180;
      const small = Math.max(def.w, def.h) < 120;
      const rot = small ? Math.round(r() * 360) : base + Math.round((r() - 0.5) * 40);
      const { hx, hy } = halfExtents(def.w, def.h, rot);
      if (hx * 2 > area.w || hy * 2 > area.h) continue;
      let x: number;
      let y: number;
      if (wantOver) {
        x = Math.min(area.x + area.w - hx, Math.max(area.x + hx, wantOver.x + (r() - 0.5) * 60));
        y = Math.min(area.y + area.h - hy, Math.max(area.y + hy, wantOver.y + (r() - 0.5) * 40));
      } else {
        x = area.x + hx + r() * (area.w - 2 * hx);
        y = area.y + hy + r() * (area.h - 2 * hy);
      }
      const box = { x, y, hx, hy };
      let score = 0;
      for (const p of placed) {
        const ov = overlap(box, p.box);
        const soft = SOFT.has(p.def.cat) || SOFT.has(def.cat);
        score += (ov / Math.min(hx * hy * 4, p.box.hx * p.box.hy * 4)) * (soft ? 0.25 : 1);
      }
      if (wantOver) score = -overlap(box, wantOver) / (wantOver.hx * wantOver.hy * 4) + score * 0.1;
      score += r() * 0.05;
      if (!best || score < best.score) best = { box, rot, score };
    }
    if (!best) {
      // Fallback: centre, axis-aligned (fits() guarantees this works).
      const rot = def.w <= area.w - 6 && def.h <= area.h - 6 ? 0 : 90;
      const { hx, hy } = halfExtents(def.w, def.h, rot);
      best = { box: { x: area.x + area.w / 2, y: area.y + area.h / 2, hx, hy }, rot, score: 0 };
    }
    placed.push({ def, box: best.box, rot: ((best.rot % 360) + 360) % 360 });
  };
  for (const d of order) tryPlace(d, null);
  if (occluder) {
    const tgt = target ? placed.find((p) => p.def === target) : undefined;
    tryPlace(occluder, tgt ? tgt.box : null);
  }
  return placed.map((p) => ({ def: p.def, x: Math.round(p.box.x * 10) / 10, y: Math.round(p.box.y * 10) / 10, rot: p.rot }));
};

const buildTray = (r: Rng, index: number, contraRules: RuleId[]): CanonTray => {
  const cat = catalog();
  const bag = pick(r, cat.bags);
  const bagRot: 0 | 180 = r() < 0.25 ? 180 : 0;
  const cx = TRAY_W / 2;
  const cy = TRAY_H / 2;
  const inner = bagRot === 0 ? bag.inner : { x: -bag.inner.x - bag.inner.w, y: -bag.inner.y - bag.inner.h, w: bag.inner.w, h: bag.inner.h };
  const area: Area = { x: cx + inner.x, y: cy + inner.y, w: inner.w, h: inner.h };

  const chosen = new Map<string, ItemDef>();
  const add = (pool: readonly ItemDef[], n = 1) => {
    const ok = pool.filter((i) => !chosen.has(i.id) && fits(i, area));
    for (let k = 0; k < n && ok.length; k++) {
      const i = Math.floor(r() * ok.length);
      const it = ok.splice(i, 1)[0]!;
      chosen.set(it.id, it);
    }
  };

  const total = int(r, 6, 10);
  for (const rule of contraRules) add(cat.contraband[rule]);
  const contraband = [...chosen.values()];
  // Decoys that mimic today's contraband (or, for clean trays, tempt a false alarm).
  const decoyRules: RuleId[] = contraRules.length ? contraRules : shuffle(r, [1, 2, 3, 4] as RuleId[]).slice(0, 2);
  for (const rule of decoyRules) add(cat.decoys[rule], contraRules.length ? int(r, 1, 2) : int(r, 1, 2));
  if (!contraRules.length) add(cat.decoys[pick(r, [1, 2, 3, 4] as RuleId[])]);

  // A laptop / tablet / big book laid over something interesting.
  let occluder: ItemDef | null = null;
  if (r() < 0.5) {
    const occ = cat.occluders.filter((o) => fits(o, area) && o.w * o.h < area.w * area.h * 0.4);
    if (occ.length) occluder = pick(r, occ);
  }
  const want = total - (occluder ? 1 : 0);
  // Fillers: mostly everyday clutter, at most two big soft items.
  let soft = 0;
  let guard = 0;
  while (chosen.size < want && guard++ < 200) {
    const it = pick(r, cat.fillers);
    if (chosen.has(it.id) || !fits(it, area)) continue;
    if (SOFT.has(it.cat)) {
      if (soft >= 2 || it.w * it.h > area.w * area.h * 0.3) continue;
      soft++;
    }
    chosen.set(it.id, it);
  }

  const defs = [...chosen.values()];
  const target = contraband.length ? pick(r, contraband) : defs.find((d) => d.decoy) ?? null;
  const placed = placeAll(r, defs, area, occluder, target);
  return {
    index,
    bag,
    bagRot,
    items: placed.map((p, k) => ({ uid: `t${index + 1}-${String.fromCharCode(97 + k)}`, def: p.def, x: p.x, y: p.y, rot: p.rot })),
  };
};

const shiftCache = new Map<SlotKey, Shift>();

export const generateShift = (date: SlotKey): Shift => {
  const hit = shiftCache.get(date);
  if (hit) return hit;
  const r = mulberry32(hash(`clearance:${date}`));
  const pattern = shuffle(r, [true, true, true, false, false]);
  const rules = shuffle(r, [1, 2, 3, 4] as RuleId[]);
  let ci = 0;
  const trays: CanonTray[] = [];
  for (let i = 0; i < TRAYS_PER_SHIFT; i++) {
    let contra: RuleId[] = [];
    if (pattern[i]) {
      contra = [rules[ci++ % 4]!];
      if (r() < 0.4) contra.push(pick(r, [1, 2, 3, 4] as RuleId[]));
    }
    trays.push(buildTray(r, i, contra));
  }
  const shift = { date, number: shiftNumber(date), trays };
  shiftCache.set(date, shift);
  if (shiftCache.size > 8) shiftCache.delete(shiftCache.keys().next().value!);
  return shift;
};

/** Strip verdict fields: what the client is allowed to see before grading. */
export const publicTray = (t: CanonTray): PublicTray => ({
  index: t.index,
  bag: { name: t.bag.name, kind: t.bag.kind, w: t.bag.w, h: t.bag.h, layers: t.bag.layers, rot: t.bagRot },
  items: t.items.map((p): PublicItem => {
    const out: PublicItem = { uid: p.uid, name: p.def.name, w: p.def.w, h: p.def.h, layers: p.def.layers, facts: p.def.facts, x: p.x, y: p.y, rot: p.rot };
    if (p.def.gauge) out.gauge = p.def.gauge;
    return out;
  }),
});

export const trayHasContraband = (t: CanonTray): boolean => t.items.some((p) => p.def.rule !== null);
