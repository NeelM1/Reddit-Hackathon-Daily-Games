/**
 * Offline flight generator (run by tools/generate.ts). Builds a hidden seating, gives every
 * passenger traits that are true in it, then adds traits until the chart has at most a few
 * solutions. Output is committed as flights.generated.json; nothing here runs in the game.
 */
import { buildCabin, CABINS } from './layouts';
import type { FlightData } from './puzzle';
import { countSolutions, swapDistance } from './puzzle';
import { geometryOf, holds, RELATIONAL, statusOf, type Rule } from './rules';
import { RIDERS, type RiderType } from './riders';

export const rng = (seed: number) => () => {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const shuffle = <T>(a: T[], r: () => number): T[] => {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [b[i], b[j]] = [b[j]!, b[i]!];
  }
  return b;
};

export const TITLES = [
  'Red-Eye to Reno', 'The 6 a.m. to Orlando', 'Puddle Jumper to Nantucket', 'Honeymoon Express to Maui', 'The Vegas Bachelorette',
  'Connecting Through Denver', 'Last Flight Out of Chicago', 'Thanksgiving Rush to Boston', 'Ski Charter to Aspen', 'Business Class to Zurich',
  'Overnight to Reykjavik', 'The Disney Shuttle', 'Spring Break to Cancún', 'Commuter Hop to D.C.', 'The Seattle Drizzle Run',
  'Delayed Again to Newark', 'Island Hopper to Nassau', 'Conference Crowd to Austin', 'Family Reunion to Nashville', 'The Long Haul to Sydney',
  'Wedding Weekend in Napa', 'Snowbirds to Phoenix', 'Festival Flight to Coachella', 'The Midnight to Miami', 'Shareholders to Omaha',
  'Day Trip to Portland', 'Bumpy Ride to Anchorage', 'Sunday Return to Atlanta', 'Rock Tour to Detroit', 'Holiday Hop to Honolulu',
  'The Rerouted to Raleigh', 'Fashion Week to Paris', 'Cheese Run to Madison', 'Film Fest to Toronto', 'The Last Seat to San Diego',
  'Turbulence to Tulsa', 'Pet-Friendly to Palm Springs', 'Hockey Fans to Montreal', 'The Overbooked to Dallas', 'Golf Trip to Myrtle Beach',
  'The Fog Delay to San Francisco', 'Graduation Flight to Ann Arbor', 'College Tour to Providence', 'The Charter to Monaco', 'Late Check-In to Salt Lake',
  'The Cramped to Charlotte', 'Road Trip Backup to Albuquerque', 'Taco Tour to San Antonio', 'Jazz Weekend to New Orleans', 'Grandma’s Birthday in Tampa',
  'Comic-Con Crowd to San Diego', 'Mountain Hop to Bozeman', 'The Quiet Flight to Kyoto', 'Science Fair to Pittsburgh', 'The Diverted to Des Moines',
  'Surf Trip to Kauai', 'Cruise Connection to Fort Lauderdale', 'The Upgrade to London', 'Marathon Flight to Boston', 'New Year’s Run to Times Square',
];

const typeById = new Map(RIDERS.map((r) => [r.id, r]));

interface Candidate {
  rule: Rule;
  line: string;
}

const pickRiders = (n: number, r: () => number): RiderType[] => {
  const out: RiderType[] = [];
  const ids = new Set<string>();
  for (const t of shuffle(RIDERS, r)) {
    if (out.length >= n) break;
    if (ids.has(t.id)) continue;
    const partner = t.partner ? typeById.get(t.partner) : undefined;
    const needed = partner && !ids.has(partner.id) ? 2 : 1;
    if (out.length + needed > n) continue;
    out.push(t);
    ids.add(t.id);
    if (partner && !ids.has(partner.id)) {
      out.push(partner);
      ids.add(partner.id);
    }
  }
  return out;
};

export interface GenStats {
  attempts: number;
  ms: number;
}

export const REJECT: Record<string, number> = {};
const rej = (k: string) => void (REJECT[k] = (REJECT[k] ?? 0) + 1);

export const generateFlight = (index: number, seed = 0x5ea7c0de): { flight: FlightData; stats: GenStats } => {
  const t0 = Date.now();
  const r = rng(seed + index * 104729);
  for (let attempt = 1; attempt <= 12000; attempt++) {
    const cabinIndex = (index * 7 + Math.floor(attempt / 1500)) % CABINS.length;
    const layout = buildCabin(CABINS[cabinIndex]!);
    const geo = geometryOf(layout);
    const n = layout.seats.length;
    const riders = pickRiders(n, r);
    if (riders.length !== n) {
      rej('riders');
      continue;
    }
    const names = riders.map((t) => t.name);
    const POSITIVE = ['near', 'across', 'behind', 'sameRow', 'ahead', 'sameSide'];

    const candidatesFor = (seatOf: number[]): Candidate[][] =>
      riders.map((t, me) => {
        const out: Candidate[] = [];
        for (const tr of t.traits) {
          if (tr.tag) {
            riders.forEach((o, oi) => {
              if (oi === me || (tr.tag !== '*' && !o.tags.includes(tr.tag!) && o.id !== tr.tag)) return;
              const rule = { t: tr.k, target: oi } as Rule;
              if (holds(rule, me, seatOf, geo)) out.push({ rule, line: tr.line.replace('{t}', names[oi]!) });
            });
          } else if (tr.attr) {
            const rule = { t: tr.k, attr: tr.attr } as Rule;
            if (holds(rule, me, seatOf, geo)) out.push({ rule, line: tr.line });
          }
        }
        return out;
      });
    const score = (c: Candidate[][]) =>
      c.filter((x) => x.length === 0).length * 100 - c.reduce((acc, x) => acc + Math.min(3, x.filter((y) => POSITIVE.includes(y.rule.t)).length) * 3 + Math.min(2, x.length), 0);

    // Hill-climb the hidden seating so every passenger has at least one true trait,
    // preferring seatings where positive relationships (next to, behind, same row) hold.
    const hidden = shuffle(
      riders.map((_, i) => i),
      r,
    );
    const seatOfH = (): number[] => {
      const so: number[] = [];
      hidden.forEach((g, s) => (so[g] = s));
      return so;
    };
    let candidates = candidatesFor(seatOfH());
    let cur = score(candidates);
    for (let k = 0; k < 1500; k++) {
      const i = Math.floor(r() * n);
      const j = Math.floor(r() * n);
      if (i === j) continue;
      [hidden[i], hidden[j]] = [hidden[j]!, hidden[i]!];
      const c = candidatesFor(seatOfH());
      const sc = score(c);
      if (sc <= cur) {
        cur = sc;
        candidates = c;
      } else [hidden[i], hidden[j]] = [hidden[j]!, hidden[i]!];
    }
    if (candidates.some((c) => c.length === 0)) {
      rej('nocand');
      continue;
    }

    // How often a candidate holds in a random seating: lower = stronger constraint.
    const samples = Array.from({ length: 240 }, () => {
      const perm = shuffle(
        riders.map((_, i) => i),
        r,
      );
      const so: number[] = [];
      perm.forEach((g, s2) => (so[g] = s2));
      return so;
    });
    const prob = new Map<Candidate, number>();
    candidates.forEach((cs, g) => cs.forEach((c) => prob.set(c, samples.filter((so) => holds(c.rule, g, so, geo)).length / samples.length)));
    candidates = candidates.map((cs) => [...cs].sort((x, y) => prob.get(x)! - prob.get(y)! + (r() - 0.5) * 0.08));
    // Identical seat-only rules make passengers interchangeable (more solutions), so spread them out.
    const used = new Map<string, number>();
    const keyOf = (c: Candidate) => ('target' in c.rule ? `${c.rule.t}:${c.rule.target}:${r()}` : `${c.rule.t}:${c.rule.attr}`);
    const chosen: Candidate[][] = [];
    for (const g of riders.map((_, i) => i).sort((a, b) => candidates[a]!.length - candidates[b]!.length)) {
      const cs = candidates[g]!;
      const pick = [...cs].sort((x, y) => prob.get(x)! + 0.25 * (used.get(keyOf(x)) ?? 0) - (prob.get(y)! + 0.25 * (used.get(keyOf(y)) ?? 0)))[0]!;
      used.set(keyOf(pick), (used.get(keyOf(pick)) ?? 0) + 1);
      chosen[g] = [pick];
      candidates[g] = [pick, ...cs.filter((c) => c !== pick)];
    }
    const rulesOf = () => chosen.map((cs) => cs.map((c) => c.rule));
    const weakness = (g: number) => chosen[g]!.reduce((acc, c) => acc * prob.get(c)!, 1);
    const CAP = 1500;
    let count = countSolutions(rulesOf(), geo, CAP).count;
    for (let guard = 0; guard < n * 3 && count >= CAP; guard++) {
      const order = riders.map((_, g) => g).filter((g) => chosen[g]!.length < Math.min(3, candidates[g]!.length)).sort((x, y) => weakness(y) - weakness(x));
      const g = order[0];
      if (g === undefined) break;
      chosen[g]!.push(candidates[g]![chosen[g]!.length]!);
      count = countSolutions(rulesOf(), geo, CAP).count;
    }
    const same = (a: Rule, b: Rule) => JSON.stringify(a) === JSON.stringify(b);
    for (let step = 0; step < 40 && count > 4; step++) {
      let best: { g: number; c: Candidate; k: number } | null = null;
      const tries = shuffle(
        candidates.flatMap((cs, g) => (chosen[g]!.length >= 3 ? [] : cs.filter((c) => !chosen[g]!.some((x) => same(x.rule, c.rule))).map((c) => ({ g, c })))),
        r,
      ).slice(0, 36);
      for (const { g, c } of tries) {
        chosen[g]!.push(c);
        const k: number = countSolutions(rulesOf(), geo, best ? best.k : count).count;
        chosen[g]!.pop();
        if (k < (best ? best.k : count) || (best && k === best.k && chosen[g]!.length < chosen[best.g]!.length)) best = { g, c, k };
      }
      if (!best) break;
      chosen[best.g]!.push(best.c);
      count = best.k;
    }
    if (count > 24) {
      rej(`count>2:${count >= 600 ? '600+' : count > 20 ? '21-599' : count}`);
      continue;
    }
    const twoRule = chosen.filter((c) => c.length > 1).length;
    if (twoRule > Math.ceil(n * 0.55)) {
      rej('tworule');
      continue;
    }
    const allRules = chosen.flat();
    const relShare = allRules.filter((c) => RELATIONAL.includes(c.rule.t)).length / allRules.length;
    if (relShare < 0.4) {
      rej('rel');
      continue;
    }

    const { solutions } = countSolutions(rulesOf(), geo, 50);
    const rules = rulesOf();
    const unhappy = (arr: number[]) => {
      const so: number[] = [];
      arr.forEach((gg, s) => (so[gg] = s));
      return rules.filter((rs, gg) => !statusOf(rs, gg, so, geo).ok).length;
    };
    let best: { arr: number[]; d: number; bad: number } | null = null;
    const want = n - 3;
    for (let k = 0; k < 3000; k++) {
      const arr = shuffle(
        riders.map((_, i) => i),
        r,
      );
      const d = Math.min(...solutions.map((s) => swapDistance(arr, s)));
      const bad = unhappy(arr);
      if (bad < Math.ceil(n * 0.6)) continue;
      const score = Math.abs(d - want) * 10 - bad;
      if (!best || score < Math.abs(best.d - want) * 10 - best.bad) best = { arr, d, bad };
    }
    if (!best) {
      rej('start');
      continue;
    }
    const flight: FlightData = {
      title: TITLES[index % TITLES.length]!,
      code: `SC ${String(101 + ((index * 37) % 899)).padStart(3, '0')}`,
      cabin: cabinIndex,
      riders: riders.map((t, i) => ({ type: t.id, rules: chosen[i]!.map((c) => c.rule), lines: chosen[i]!.map((c) => c.line) })),
      start: best.arr,
      optimal: best.d,
      par: best.d + 2,
      solutions: solutions.length,
    };
    return { flight, stats: { attempts: attempt, ms: Date.now() - t0 } };
  }
  throw new Error(`could not generate flight ${index}`);
};
