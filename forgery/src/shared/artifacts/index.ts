/** Artifact registry: build a case from (kind, seed, flaws), render it, judge clicks. */
import { rng, hash } from '../rng';
import { banknote } from './banknote';
import { passport } from './passport';
import { painting } from './painting';
import { poster } from './poster';
import { CARD_TYPES } from './docs/cards';
import { CERT_TYPES } from './docs/certs';
import { LEGAL_TYPES } from './docs/legal';
import { TICKET_TYPES } from './docs/tickets';
import { CHEQUE_TYPES, LEDGER_TYPES } from './docs/money';
import { inRect, pad, type ArtifactKind, type ArtifactType, type Category, type FlawDef, type Mode, type Rect } from './kit';

export type { ArtifactKind, Category, FlawDef, Mode, Rect } from './kit';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const ALL: ArtifactType<any>[] = [banknote, passport, painting, poster, ...CARD_TYPES, ...CERT_TYPES, ...LEGAL_TYPES, ...TICKET_TYPES, ...CHEQUE_TYPES, ...LEDGER_TYPES];
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const TYPES: Record<ArtifactKind, ArtifactType<any>> = Object.fromEntries(ALL.map((t) => [t.kind, t]));
export const KINDS: ArtifactKind[] = ALL.map((t) => t.kind);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function T(kind: ArtifactKind): ArtifactType<any> {
  const t = TYPES[kind];
  if (!t) throw new Error(`unknown artifact kind ${kind}`);
  return t;
}
export const CATEGORIES: Category[] = ['Identity', 'Travel', 'Legal', 'Certificates', 'Money', 'Tickets', 'Records', 'Art'];

export const isKind = (k: unknown): k is ArtifactKind => typeof k === 'string' && KINDS.includes(k);

export type CaseDef = { kind: ArtifactKind; seed: number; flaws: string[] };

/** Click tolerance in artifact units, on top of each flaw's own box. */
export const HIT_PAD = 12;

export function flawDefs(kind: ArtifactKind): FlawDef[] {
  return T(kind).flaws;
}

/** Validates a flaw selection: known ids, no duplicates, no two from one group. */
export function validFlaws(kind: ArtifactKind, flaws: unknown, min: number, max: number): string[] | null {
  if (!Array.isArray(flaws) || flaws.length < min || flaws.length > max) return null;
  const defs = flawDefs(kind);
  const groups = new Set<string>();
  const out: string[] = [];
  for (const f of flaws) {
    const d = defs.find((x) => x.id === f);
    if (!d || out.includes(d.id)) return null;
    if (d.group) {
      if (groups.has(d.group)) return null;
      groups.add(d.group);
    }
    out.push(d.id);
  }
  return out;
}

/** The official daily case: kinds rotate, three flaws, at most one UV-only. */
/** Daily order: categories take turns so consecutive days differ; case #1 is the banknote. */
export const ORDER: ArtifactKind[] = (() => {
  const r = rng('forgery-order-v1');
  const byCat = new Map<string, ArtifactKind[]>();
  for (const t of ALL) if (t.kind !== 'banknote') byCat.set(t.category, [...(byCat.get(t.category) ?? []), t.kind]);
  const queues = r.shuffle([...byCat.values()].map((ks) => r.shuffle(ks)));
  const out: ArtifactKind[] = ['banknote'];
  while (queues.some((q) => q.length)) for (const q of queues) if (q.length) out.push(q.shift()!);
  return out;
})();

export function dailyCase(num: number): CaseDef {
  const kind = ORDER[(num - 1) % ORDER.length]!;
  const seed = hash(`forgery-daily-${num}`);
  const r = rng(seed ^ 0xa5a5);
  const defs = flawDefs(kind);
  const picked: FlawDef[] = [];
  const wantUv = r.chance(0.75);
  for (const d of r.shuffle(defs)) {
    if (picked.length === 3) break;
    if (d.uv && (!wantUv || picked.some((p) => p.uv))) continue;
    if (d.group && picked.some((p) => p.group === d.group)) continue;
    picked.push(d);
  }
  return { kind, seed, flaws: picked.map((p) => p.id) };
}

export function renderCase(c: CaseDef, mode: Mode, idp = 'a') {
  const t = T(c.kind);
  const spec = t.spec(c.seed);
  // Clip to the artifact so nothing spills past its edges when the SVG is letterboxed.
  const svg = `<clipPath id="${idp}all"><rect width="${t.w}" height="${t.h}"/></clipPath><g clip-path="url(#${idp}all)">${t.render(spec, c.flaws, mode, idp)}</g>`;
  return { w: t.w, h: t.h, svg };
}

export function caseInfo(c: CaseDef) {
  const t = T(c.kind);
  const spec = t.spec(c.seed);
  return {
    kind: c.kind,
    label: t.label,
    title: t.title(spec),
    w: t.w,
    h: t.h,
    facts: t.facts(spec),
    rules: t.flaws.map((f) => ({ id: f.id, rule: f.rule, uv: !!f.uv })),
    category: t.category,
  };
}

export function flawRegions(c: CaseDef, flaw: string): Rect[] {
  const t = T(c.kind);
  return t.regions(t.spec(c.seed), flaw);
}

/** Which not-yet-found flaw (if any) a click at (x, y) lands on. */
export function judge(c: CaseDef, x: number, y: number, found: readonly string[]): string | null {
  const t = T(c.kind);
  const spec = t.spec(c.seed);
  let best: { id: string; d: number } | null = null;
  for (const f of c.flaws) {
    if (found.includes(f)) continue;
    for (const r of t.regions(spec, f)) {
      if (!inRect(x, y, pad(r, HIT_PAD))) continue;
      const d = Math.hypot(x - (r.x + r.w / 2), y - (r.y + r.h / 2));
      if (!best || d < best.d) best = { id: f, d };
    }
  }
  return best?.id ?? null;
}

export function revealFor(c: CaseDef) {
  const defs = flawDefs(c.kind);
  return c.flaws.map((id) => ({ id, reveal: defs.find((d) => d.id === id)?.reveal ?? id, uv: !!defs.find((d) => d.id === id)?.uv, regions: flawRegions(c, id) }));
}
