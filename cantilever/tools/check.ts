/**
 * Sanity checks over content + service:
 *  - every blueprint has 7 blocks and a seeded record that the server's validator accepts
 *  - re-measuring the seeded blocks gives the seeded height
 *  - par sits below the record
 *  - a lock-in through the service updates best, board, record and flair
 *
 *   npx tsx tools/check.ts
 */
import { BLUEPRINTS } from '../src/shared/blueprints';
import { addDays, blueprintIndex, todayKey } from '../src/shared/dates';
import { memoryStore } from '../src/shared/memory';
import { buildDay, lockIn, measure, validateBlocks } from '../src/shared/service';

let bad = 0;
const fail = (m: string) => {
  bad++;
  console.log(`  FAIL ${m}`);
};

for (const bp of BLUEPRINTS) {
  if (bp.queue.length !== 7) fail(`#${bp.no} queue has ${bp.queue.length} blocks`);
  if (!bp.record) {
    fail(`#${bp.no} ${bp.name} has no seeded record`);
    continue;
  }
  const v = validateBlocks(bp, bp.record.blocks);
  if (!v) fail(`#${bp.no} seeded record rejected by validator`);
  else if (Math.abs(measure(v) - bp.record.height) > 0.11) fail(`#${bp.no} re-measured ${measure(v)} vs seeded ${bp.record.height}`);
  if (bp.par >= bp.record.height) fail(`#${bp.no} par ${bp.par} >= record ${bp.record.height}`);
  console.log(`#${String(bp.no).padStart(2)} ${bp.name.padEnd(15)} record ${bp.record.height.toFixed(1).padStart(5)}m  par ${bp.par.toFixed(1).padStart(4)}m  blocks ${bp.record.blocks.length}`);
}

const store = memoryStore();
const today = todayKey();
const bp = BLUEPRINTS[blueprintIndex(today)]!;
const rec = bp.record!;
const out = await lockIn(store, today, 't2_a', 'alice', rec.blocks);
if (!out.ok) fail(`lockIn rejected seeded tower: ${out.message}`);
else {
  if (out.res.best !== rec.height) fail(`best ${out.res.best} != ${rec.height}`);
  if (!out.flair) fail('no flair for today');
  console.log(`lockIn: best ${out.res.best} flair "${out.flair}" isRecord ${out.res.isRecord}`);
}
const tampered = rec.blocks.map((b, i) => (i === 0 ? { ...b, s: b.s === 'cube' ? ('slab' as const) : ('cube' as const) } : b));
const t = await lockIn(store, today, 't2_b', 'bob', tampered);
if (t.ok) fail('tampered queue accepted');
const day = await buildDay(store, today, 't2_a', 'alice');
if (day.me.best !== rec.height || day.rank !== 0) fail(`buildDay best ${day.me.best} rank ${day.rank}`);
const old = await lockIn(store, addDays(today, -3), 't2_a', 'alice', BLUEPRINTS[blueprintIndex(addDays(today, -3))]!.record!.blocks);
if (!old.ok || old.flair !== null) fail('archive lock should save without flair');

console.log(bad ? `\n${bad} problem(s)` : '\nall checks passed');
process.exit(bad ? 1 : 0);
