/**
 * npm run verify
 * 1. Determinism + shape of 365 daily combinations.
 * 2. Fairness: with the ▲/▼ + HOT/WARM/COLD rules, the worst case for one pin under an optimal
 *    strategy (pins are independent and searched in parallel) must fit inside MAX_TRIES.
 * 3. Service flow: crack, lock, stats, shelf, streak on an in-memory store.
 */
import { comboFor, DIAL_SIZE, MAX_TRIES, readPin } from '../src/shared/combo';
import { addDays, EPOCH, today } from '../src/shared/dates';
import { applyCrack, buildInit, crackRate, memoryStore, percentile } from '../src/shared/service';
import { VAULTS } from '../src/shared/vaults';

let failures = 0;
const check = (ok: boolean, msg: string) => {
  if (!ok) {
    failures++;
    console.error('FAIL', msg);
  }
};

// 1. combos
const seen = new Set<string>();
for (let i = 0; i < 365; i++) {
  const d = addDays(EPOCH, i);
  const c = comboFor(d);
  check(JSON.stringify(c) === JSON.stringify(comboFor(d)), `deterministic ${d}`);
  check(c.every((n) => Number.isInteger(n) && n >= 1 && n < DIAL_SIZE), `range ${d} ${c}`);
  check(Math.abs(c[0] - c[1]) >= 3 && Math.abs(c[1] - c[2]) >= 3, `spacing ${d} ${c}`);
  seen.add(c.join('-'));
}
check(seen.size > 360, `variety: ${seen.size}/365 unique`);

// 2. minimax over candidate intervals [lo, hi]
const memo = new Map<string, number>();
const worst = (lo: number, hi: number): number => {
  if (lo > hi) return 0;
  const k = `${lo},${hi}`;
  const m = memo.get(k);
  if (m !== undefined) return m;
  let best = Infinity;
  for (let g = 0; g < DIAL_SIZE; g++) {
    const buckets = new Map<string, number[]>();
    for (let t = lo; t <= hi; t++) {
      const r = readPin(g, t);
      const key = `${r.status}${r.dir}`;
      (buckets.get(key) ?? buckets.set(key, []).get(key)!).push(t);
    }
    if (buckets.size === 1 && !buckets.has('locked0')) continue; // no information
    let w = 1;
    for (const [key, ts] of buckets) if (key !== 'locked0') w = Math.max(w, 1 + worst(ts[0]!, ts[ts.length - 1]!));
    best = Math.min(best, w);
  }
  memo.set(k, best);
  return best;
};
const w = worst(1, DIAL_SIZE - 1);
console.log(`worst case per pin with optimal play: ${w} tries (limit ${MAX_TRIES})`);
check(w <= MAX_TRIES - 1, 'solvable with a spare try');

// 3. service
check(VAULTS.length === 30, '30 vaults');
const store = memoryStore();
const d = today();
const combo = comboFor(d);
const a1 = await applyCrack(store, d, 'u1', [20, 20, 20]);
check(a1.ok && a1.res.play.status === 'playing', 'first try playing');
const a2 = await applyCrack(store, d, 'u1', [combo[0], 0, 0]);
check(a2.ok && a2.res.attempt.pins[0].status === 'locked', 'pin locks');
const a3 = await applyCrack(store, d, 'u1', [5, combo[1], combo[2]]);
check(a3.ok && a3.res.play.status === 'cracked', 'locked pin kept + cracked');
check(a3.ok && a3.res.streak.current === 1, 'streak 1');
check(a3.ok && a3.res.shelf.length === 1, 'shelf entry');
const again = await applyCrack(store, d, 'u1', [1, 1, 1]);
check(!again.ok, 'no plays after finish');
for (let i = 0; i < 5; i++) await applyCrack(store, d, 'u2', [0, 0, 0].map((_, j) => (combo[j]! + 10) % 40));
const init = await buildInit(store, d, 'u1', 'me');
check(init.combo !== null && crackRate(init.stats) === 50, `crack rate ${crackRate(init.stats)}`);
check(percentile(init.stats, init.play) === 100, `percentile ${percentile(init.stats, init.play)}`);

if (failures) {
  console.error(`${failures} check(s) failed`);
  process.exit(1);
}
console.log('all checks passed');
