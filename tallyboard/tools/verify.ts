/**
 * npm run verify
 * 1. A year of boards: legal tiles, target in range, exactly reachable, and the shortest working
 *    length matches the day's rule (reports any day that had to relax by a tile).
 * 2. The board's own solution replays through the player rules and lands on the target.
 * 3. Brute-force cross-check of the subset solver against a plain recursive search.
 * 4. Service flow: declare, double-declare refusal, illegal moves, stats, scoring.
 */
import { addDays, EPOCH } from '../src/shared/dates';
import { applyMove, pointsFor, puzzleFor, replay, TIERS, type Move, type Slots } from '../src/shared/puzzle';
import { applyDeclare, buildInit, memoryStore } from '../src/shared/service';
import { applyOp, minTiles, OPS, solve } from '../src/shared/solver';

let failures = 0;
const check = (ok: boolean, msg: string) => {
  if (!ok) {
    failures++;
    console.error('FAIL', msg);
  }
};

/** Turn a solution (values) into slot moves by finding the slots that hold each operand. */
const toMoves = (tiles: number[], steps: { a: number; op: Move['op']; b: number }[]): Move[] | null => {
  let slots: Slots = [...tiles];
  const out: Move[] = [];
  for (const s of steps) {
    const a = slots.findIndex((v) => v === s.a);
    const b = slots.findIndex((v, i) => v === s.b && i !== a);
    if (a < 0 || b < 0) return null;
    const m: Move = { a, op: s.op, b };
    const r = applyMove(slots, m);
    if (!r.ok) return null;
    slots = r.slots;
    out.push(m);
  }
  return out;
};

// 1 + 2
const t0 = performance.now();
let relaxed = 0;
const seen = new Set<string>();
for (let i = 0; i < 365; i++) {
  const d = addDays(EPOCH, i);
  const p = puzzleFor(d);
  const info = TIERS[p.tier];
  check(p.tiles.length === 6, `${d} six tiles`);
  check(p.target >= 101 && p.target <= 999, `${d} target range ${p.target}`);
  const len = p.solution.length + 1;
  if (len < info.min) relaxed++;
  check(len <= info.max && len >= info.min - 1, `${d} ${p.tier} working length ${len}`);
  check(minTiles(solve(p.tiles), p.target) === len, `${d} solution is shortest`);
  const moves = toMoves(p.tiles, p.solution);
  check(moves !== null, `${d} solution replays`);
  if (moves) {
    const r = replay(p.tiles, moves);
    check(r.ok && r.slots.includes(p.target), `${d} solution lands`);
  }
  if (p.tier === 'oddbigs') check(p.tiles.some((t) => [12, 37, 62, 87].includes(t)), `${d} odd bigs present`);
  seen.add(`${p.tiles.join(',')}>${p.target}`);
}
console.log(`365 boards in ${((performance.now() - t0) / 1000).toFixed(1)}s, ${relaxed} relaxed a tile, ${seen.size} unique`);
check(seen.size === 365, 'every board unique');

// 3. brute force
const brute = (nums: number[], out = new Set<number>()): Set<number> => {
  for (const n of nums) out.add(n);
  for (let i = 0; i < nums.length; i++)
    for (let j = 0; j < nums.length; j++) {
      if (i === j) continue;
      for (const op of OPS) {
        const r = applyOp(nums[i]!, op, nums[j]!);
        if (r === null || r <= 0) continue;
        brute([...nums.filter((_, k) => k !== i && k !== j), r], out);
      }
    }
  return out;
};
for (const tiles of [
  [5, 2, 3, 10, 6],
  [100, 7, 3, 1, 9],
  [75, 50, 2, 4, 8],
]) {
  const b = brute(tiles);
  const reach = solve(tiles);
  const s = new Set<number>();
  for (const m of reach.sets) for (const v of m.keys()) s.add(v);
  check(b.size === s.size && [...b].every((v) => s.has(v)), `solver matches brute force for ${tiles.join(' ')}`);
}
check(minTiles(solve([5, 2, 3, 10, 6, 4]), 609) === 6, '609 from 5 2 3 10 6 4 needs all six');

// 4. service
const st = memoryStore();
const d = addDays(EPOCH, 6);
const p = puzzleFor(d);
const moves = toMoves(p.tiles, p.solution)!;
const bad = await applyDeclare(st, d, 'u1', [{ a: 0, op: '÷', b: 0 }], 0, 1000);
check(!bad.ok, 'same tile twice refused');
const ok = await applyDeclare(st, d, 'u1', moves, moves[moves.length - 1]!.a, 42_000);
check(ok.ok && ok.res.play.points === 10 && ok.res.play.distance === 0, 'exact declare scores 10');
const again = await applyDeclare(st, d, 'u1', moves, 0, 1);
check(!again.ok, 'second declare refused');
const miss = await applyDeclare(st, d, 'u2', [], 0, 5000);
check(miss.ok && miss.res.play.points === pointsFor(Math.abs(p.tiles[0]! - p.target)), 'bare tile declare scored');
const init = await buildInit(st, d, 'u1', 'me');
check(init.stats.players === 2 && init.solution !== null, 'stats + solution after declare');
check(pointsFor(0) === 10 && pointsFor(5) === 7 && pointsFor(6) === 5 && pointsFor(10) === 5 && pointsFor(11) === 0, 'scoring bands');

if (failures) {
  console.error(`${failures} failure(s)`);
  process.exit(1);
}
console.log('verify: all good');
