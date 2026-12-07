import { buildCabin, CABINS, type Layout } from './layouts';
import { geometryOf, holds, statusOf, type Geometry, type GuestStatus, type Rule } from './rules';
import { RIDERS } from './riders';

export type Hair =
  | 'bald' | 'buzz' | 'bob' | 'bun' | 'long' | 'curly' | 'spiky' | 'mohawk' | 'part'
  | 'afro' | 'pony' | 'baby' | 'beanie' | 'cap' | 'top' | 'bowl' | 'ears' | 'horns' | 'goat';
export type Acc =
  | 'none' | 'glasses' | 'shades' | 'beard' | 'mustache' | 'bow' | 'tie' | 'pearls' | 'earring'
  | 'headphones' | 'pacifier' | 'monocle' | 'veil' | 'crown' | 'flower' | 'scarf' | 'collar';

export interface Look {
  hair: Hair;
  skin: number;
  hairColor: string;
  acc: Acc;
  shirt: string;
}

const HAIR_COLORS: Record<string, string> = {
  ink: '#3B2E3A',
  brown: '#6B4429',
  ginger: '#C2562B',
  blond: '#E2B451',
  grey: '#9A958C',
  white: '#EEE6D6',
  pink: '#E58BA0',
  fur: '#C9824F',
};
const SHIRTS: Record<string, string> = {
  sage: '#63A082',
  coral: '#D9643A',
  mustard: '#E0A93B',
  ink: '#3E3F5B',
  rust: '#A4472A',
  olive: '#7E8450',
  rose: '#D99A94',
  slate: '#5D6A78',
  cream: '#F6E6C4',
  teal: '#3F837C',
};

export const parseLook = (src: string): Look => {
  const [hair, skin, hc, acc, shirt] = src.split(/\s+/);
  return {
    hair: (hair ?? 'buzz') as Hair,
    skin: Number(skin ?? 1),
    hairColor: HAIR_COLORS[hc ?? 'ink'] ?? '#3B2E3A',
    acc: (acc ?? 'none') as Acc,
    shirt: SHIRTS[shirt ?? 'slate'] ?? '#5D6A78',
  };
};

export interface Guest {
  id: number;
  typeId: string;
  name: string;
  short: string;
  look: Look;
  rules: Rule[];
  lines: string[];
}

/** Serialized flight, as stored in flights.generated.json. */
export interface FlightData {
  title: string;
  code: string;
  cabin: number;
  riders: { type: string; rules: Rule[]; lines: string[] }[];
  start: number[];
  optimal: number;
  par: number;
  solutions: number;
}

export interface Venue {
  index: number;
  title: string;
  code: string;
  layout: Layout;
  guests: Guest[];
  start: number[];
  optimal: number;
  par: number;
  solutionCount: number;
}

const TYPE = new Map(RIDERS.map((r) => [r.id, r]));

export const venueFromData = (d: FlightData, index: number): Venue => {
  const layout = buildCabin(CABINS[d.cabin]!);
  const guests: Guest[] = d.riders.map((r, id) => {
    const t = TYPE.get(r.type);
    if (!t) throw new Error(`unknown rider type ${r.type}`);
    return { id, typeId: t.id, name: t.name, short: t.short, look: parseLook(t.look), rules: r.rules, lines: r.lines };
  });
  return { index, title: d.title, code: d.code, layout, guests, start: d.start, optimal: d.optimal, par: d.par, solutionCount: d.solutions };
};

export const statusAll = (venue: Pick<Venue, 'guests'>, geo: Geometry, guestAt: readonly number[]): GuestStatus[] => {
  const seatOf: number[] = [];
  guestAt.forEach((g, s) => (seatOf[g] = s));
  return venue.guests.map((g) => statusOf(g.rules, g.id, seatOf, geo));
};

export const isSolved = (venue: Pick<Venue, 'guests'>, geo: Geometry, guestAt: readonly number[]): boolean =>
  statusAll(venue, geo, guestAt).every((s) => s.ok);

/** Fewest swaps to turn arrangement `a` into arrangement `b` (n minus cycle count). */
export const swapDistance = (a: readonly number[], b: readonly number[]): number => {
  const seatInB: number[] = [];
  b.forEach((g, s) => (seatInB[g] = s));
  const seen = new Array<boolean>(a.length).fill(false);
  let cycles = 0;
  for (let s = 0; s < a.length; s++) {
    if (seen[s]) continue;
    cycles++;
    let cur = s;
    while (!seen[cur]) {
      seen[cur] = true;
      cur = seatInB[a[cur]!]!;
    }
  }
  return a.length - cycles;
};

/**
 * Backtracking search, guest by guest. Seat-feature rules shrink each guest's domain up
 * front; guests are tried most-constrained first; a rule between two guests is checked as
 * soon as both are seated. Calls `onSolution(guestAt)`; return true to stop.
 */
export const solve = (rulesByGuest: readonly (readonly Rule[])[], geo: Geometry, onSolution: (guestAt: number[]) => boolean | void): void => {
  const n = rulesByGuest.length;
  const seats = geo.attrs.length;
  const domains = rulesByGuest.map((rules, g) => {
    const out: number[] = [];
    for (let s = 0; s < seats; s++) {
      const seatOf: number[] = [];
      seatOf[g] = s;
      if (rules.every((r) => ('target' in r ? true : holds(r, g, seatOf, geo)))) out.push(s);
    }
    return out;
  });
  const binary: { owner: number; other: number; rule: Rule }[][] = rulesByGuest.map(() => []);
  rulesByGuest.forEach((rules, g) =>
    rules.forEach((rule) => {
      if (!('target' in rule)) return;
      const c = { owner: g, other: rule.target, rule };
      binary[g]!.push(c);
      binary[rule.target]!.push(c);
    }),
  );
  const seatOf = new Array<number>(n).fill(-1);
  const taken = new Array<boolean>(seats).fill(false);
  let stop = false;

  const fits = (g: number, s: number): boolean => {
    seatOf[g] = s;
    let ok = true;
    for (const c of binary[g]!) {
      if (seatOf[c.owner]! < 0 || seatOf[c.other]! < 0) continue;
      if (!holds(c.rule, c.owner, seatOf, geo)) {
        ok = false;
        break;
      }
    }
    seatOf[g] = -1;
    return ok;
  };

  const rec = (placed: number) => {
    if (placed === n) {
      const guestAt: number[] = [];
      seatOf.forEach((s, g) => (guestAt[s] = g));
      if (onSolution(guestAt)) stop = true;
      return;
    }
    // Forward check + dynamic most-constrained-first: pick the unplaced guest with the fewest live seats.
    let bestG = -1;
    let bestOpts: number[] | null = null;
    for (let g = 0; g < n; g++) {
      if (seatOf[g]! >= 0) continue;
      const opts: number[] = [];
      for (const s of domains[g]!) if (!taken[s] && fits(g, s)) opts.push(s);
      if (opts.length === 0) return;
      if (!bestOpts || opts.length < bestOpts.length || (opts.length === bestOpts.length && binary[g]!.length > binary[bestG]!.length)) {
        bestG = g;
        bestOpts = opts;
        if (opts.length === 1) break;
      }
    }
    for (const s of bestOpts!) {
      seatOf[bestG] = s;
      taken[s] = true;
      rec(placed + 1);
      taken[s] = false;
      seatOf[bestG] = -1;
      if (stop) return;
    }
  };
  rec(0);
};

export const countSolutions = (rulesByGuest: readonly (readonly Rule[])[], geo: Geometry, cap = 1000): { count: number; solutions: number[][] } => {
  const solutions: number[][] = [];
  solve(rulesByGuest, geo, (s) => {
    solutions.push(s);
    return solutions.length >= cap;
  });
  return { count: solutions.length, solutions };
};

export const verifyVenueSolvable = (venue: Pick<Venue, 'guests' | 'layout'>): boolean => {
  let found = false;
  solve(
    venue.guests.map((g) => g.rules),
    geometryOf(venue.layout),
    () => {
      found = true;
      return true;
    },
  );
  return found;
};
