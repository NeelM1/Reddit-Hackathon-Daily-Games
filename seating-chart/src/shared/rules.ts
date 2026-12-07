import { ATTRS, type Attr, type Layout } from './layouts';

export type Rule =
  | { t: 'want'; attr: Attr }
  | { t: 'hate'; attr: Attr }
  | { t: 'near'; target: number }
  | { t: 'avoid'; target: number }
  | { t: 'across'; target: number }
  | { t: 'behind'; target: number }
  | { t: 'notBehind'; target: number }
  | { t: 'shield'; target: number }
  | { t: 'sameRow'; target: number }
  | { t: 'ahead'; target: number }
  | { t: 'far'; target: number }
  | { t: 'sameSide'; target: number }
  | { t: 'otherSide'; target: number };

export type RuleKind = Rule['t'];
export const RELATIONAL: RuleKind[] = ['near', 'avoid', 'across', 'behind', 'notBehind', 'shield', 'sameRow', 'ahead', 'far', 'sameSide', 'otherSide'];

export interface Geometry {
  neighbors: number[][];
  across: (number | null)[];
  /** Seat directly behind (row + 1, same column), if any. */
  behind: (number | null)[];
  ahead: (number | null)[];
  row: number[];
  side: number[];
  attrs: Attr[][];
}

export const geometryOf = (layout: Layout): Geometry => {
  const at = new Map<string, number>();
  for (const s of layout.seats) at.set(`${s.row}:${s.col}`, s.id);
  const { left } = layout.spec;
  const neighbors = layout.seats.map((s) => {
    const out: number[] = [];
    for (const dc of [-1, 1]) {
      const c = s.col + dc;
      const sameSide = c < left === s.col < left;
      const id = at.get(`${s.row}:${c}`);
      if (sameSide && id !== undefined) out.push(id);
    }
    return out;
  });
  const across = layout.seats.map((s) => {
    if (s.col === left - 1) return at.get(`${s.row}:${left}`) ?? null;
    if (s.col === left) return at.get(`${s.row}:${left - 1}`) ?? null;
    return null;
  });
  const behind = layout.seats.map((s) => at.get(`${s.row + 1}:${s.col}`) ?? null);
  const ahead = layout.seats.map((s) => at.get(`${s.row - 1}:${s.col}`) ?? null);
  return {
    neighbors,
    across,
    behind,
    ahead,
    row: layout.seats.map((s) => s.row),
    side: layout.seats.map((s) => s.side),
    attrs: layout.seats.map((s) => s.attrs),
  };
};

/** True when seat a and seat b touch: side by side, across the aisle, or front/back. */
export const touching = (geo: Geometry, a: number, b: number) =>
  geo.neighbors[a]!.includes(b) || geo.across[a] === b || geo.behind[a] === b || geo.ahead[a] === b;

/** Pure check of one rule for guest `me` given seat assignments. */
export const holds = (rule: Rule, me: number, seatOf: readonly number[], geo: Geometry): boolean => {
  const s = seatOf[me]!;
  switch (rule.t) {
    case 'want':
      return geo.attrs[s]!.includes(rule.attr);
    case 'hate':
      return !geo.attrs[s]!.includes(rule.attr);
  }
  const o = seatOf[rule.target]!;
  switch (rule.t) {
    case 'near':
      return geo.neighbors[s]!.includes(o);
    case 'avoid':
      return !geo.neighbors[s]!.includes(o);
    case 'across':
      return geo.across[s] === o;
    case 'behind':
      return geo.ahead[s] === o;
    case 'notBehind':
      return geo.ahead[s] !== o;
    case 'shield':
      return geo.behind[s] !== o;
    case 'sameRow':
      return geo.row[s] === geo.row[o];
    case 'ahead':
      return geo.row[s]! < geo.row[o]!;
    case 'far':
      return !touching(geo, s, o);
    case 'sameSide':
      return geo.side[s] === geo.side[o];
    case 'otherSide':
      return geo.side[s] !== geo.side[o];
  }
};

export const ruleTarget = (rule: Rule): number | null => ('target' in rule ? rule.target : null);

/** Negative rules ("won't sit by X") make a guest glare; positive ones make them anxious. */
const ANGRY: RuleKind[] = ['avoid', 'notBehind', 'shield', 'far', 'otherSide', 'hate'];

export type Mood = 'happy' | 'angry' | 'sweaty';

export interface GuestStatus {
  ok: boolean;
  ruleOk: boolean[];
  mood: Mood;
  offenders: number[];
  lookAt: number | null;
  /** First broken rule, for the speech bubble. */
  broken: Rule | null;
}

export const statusOf = (rules: readonly Rule[], me: number, seatOf: readonly number[], geo: Geometry): GuestStatus => {
  const ruleOk = rules.map((r) => holds(r, me, seatOf, geo));
  const ok = ruleOk.every(Boolean);
  if (ok) {
    const fond = rules.map(ruleTarget).find((t, i) => t !== null && !ANGRY.includes(rules[i]!.t)) ?? null;
    return { ok, ruleOk, mood: 'happy', offenders: [], lookAt: fond, broken: null };
  }
  const brokenIdx = ruleOk.findIndex((x) => !x);
  const broken = rules[brokenIdx]!;
  const offenders = rules.filter((_, i) => !ruleOk[i]).map(ruleTarget).filter((t): t is number => t !== null);
  const angry = rules.some((r, i) => !ruleOk[i] && ANGRY.includes(r.t) && ruleTarget(r) !== null);
  return { ok, ruleOk, mood: angry ? 'angry' : 'sweaty', offenders, lookAt: offenders[0] ?? null, broken };
};

/** Seats that satisfy (good) or break (bad) a seat-feature rule, for highlighting. */
export const ruleSeatHint = (rules: readonly Rule[], geo: Geometry): { good: number[]; bad: number[] } => {
  const all = geo.attrs.map((_, i) => i);
  const good = new Set<number>();
  const bad = new Set<number>();
  for (const r of rules) {
    if (r.t === 'want') all.filter((i) => geo.attrs[i]!.includes(r.attr)).forEach((i) => good.add(i));
    if (r.t === 'hate') all.filter((i) => geo.attrs[i]!.includes(r.attr)).forEach((i) => bad.add(i));
  }
  return { good: [...good], bad: [...bad] };
};

/** Short complaint for a speech bubble. */
export const gripe = (rule: Rule, names: readonly string[]): string => {
  const t = 'target' in rule ? names[rule.target] : '';
  switch (rule.t) {
    case 'want':
      return `I need ${ATTRS[rule.attr].gripe}!`;
    case 'hate':
      return `Not ${ATTRS[rule.attr].gripe}!`;
    case 'near':
      return `Where's ${t}?`;
    case 'avoid':
      return `Ugh, ${t}.`;
    case 'across':
      return `${t}, across from me!`;
    case 'behind':
      return `I need ${t} in front!`;
    case 'notBehind':
      return `Not behind ${t}!`;
    case 'shield':
      return `${t} is behind me!`;
    case 'sameRow':
      return `Same row as ${t}!`;
    case 'ahead':
      return `I'm ahead of ${t}!`;
    case 'far':
      return `Too close to ${t}!`;
    case 'sameSide':
      return `${t}'s side, please!`;
    case 'otherSide':
      return `Wrong side of ${t}!`;
  }
};

/** Plain sentence, used for the text fallback and as a default line. */
export const plainRule = (name: string, rule: Rule, names: readonly string[]): string => {
  const t = 'target' in rule ? names[rule.target] : '';
  switch (rule.t) {
    case 'want':
      return `${name} needs ${ATTRS[rule.attr].phrase}.`;
    case 'hate':
      return `${name} won't take ${ATTRS[rule.attr].phrase}.`;
    case 'near':
      return `${name} must sit right next to ${t}.`;
    case 'avoid':
      return `${name} won't sit next to ${t}.`;
    case 'across':
      return `${name} must sit across the aisle from ${t}.`;
    case 'behind':
      return `${name} must sit directly behind ${t}.`;
    case 'notBehind':
      return `${name} won't sit directly behind ${t}.`;
    case 'shield':
      return `${name} won't have ${t} directly behind them.`;
    case 'sameRow':
      return `${name} must sit in the same row as ${t}.`;
    case 'ahead':
      return `${name} must sit in a row ahead of ${t}.`;
    case 'far':
      return `${name} can't be next to, across from, or in front of or behind ${t}.`;
    case 'sameSide':
      return `${name} must sit on the same side of the aisle as ${t}.`;
    case 'otherSide':
      return `${name} must sit on the other side of the aisle from ${t}.`;
  }
};
