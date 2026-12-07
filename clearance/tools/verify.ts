/** Library + generator sanity checks: `npm run verify`. */
import { catalog } from '../src/shared/catalog';
import { addSlots, EPOCH } from '../src/shared/dates';
import { generateShift, publicTray, trayHasContraband } from '../src/shared/generator';
import { gradeTray } from '../src/shared/service';
import { TRAY_H, TRAY_W } from '../src/shared/types';

let fails = 0;
const check = (ok: boolean, msg: string) => {
  if (!ok) {
    fails++;
    console.error('FAIL', msg);
  }
};

const cat = catalog();
const names = new Set(cat.items.map((i) => i.name));
console.log(`items: ${cat.items.length} (unique names ${names.size}), bags: ${cat.bags.length}`);
for (const r of [1, 2, 3, 4] as const) console.log(`  rule ${r}: ${cat.contraband[r].length} prohibited, ${cat.decoys[r].length} decoys`);
console.log(`  fillers ${cat.fillers.length}, occluders ${cat.occluders.length}`);
check(cat.items.length >= 1000, 'need 1000+ items');
check(names.size === cat.items.length, 'item names must be unique');
check(cat.bags.length >= 100, 'need 100+ bags');
check(new Set(cat.bags.map((b) => b.id)).size === cat.bags.length, 'bag ids unique');
for (const it of cat.items) {
  check(it.layers.length > 0, `${it.id} has layers`);
  check(it.w > 0 && it.h > 0 && it.w <= 560 && it.h <= 360, `${it.id} size ${it.w}x${it.h}`);
  for (const l of it.layers) check(!/NaN|undefined/.test(l.d) && l.d.length > 0, `${it.id} path ok`);
}

const usedItems = new Set<string>();
const usedBags = new Set<string>();
let bytes = 0;
for (let d = 0; d < 240; d++) {
  const date = addSlots(EPOCH, d);
  const s = generateShift(date);
  check(s.trays.length === 5, `${date} has 5 trays`);
  const contra = s.trays.filter(trayHasContraband).length;
  check(contra === 3, `${date} has 3 contraband trays (got ${contra})`);
  for (const t of s.trays) {
    usedBags.add(t.bag.id);
    const n = t.items.length;
    check(n >= 6 && n <= 10, `${date} tray ${t.index} has 6-10 items (got ${n})`);
    const bad = t.items.filter((p) => p.def.rule !== null).length;
    check(bad === 0 || (bad >= 1 && bad <= 2), `${date} tray ${t.index} 1-2 prohibited (got ${bad})`);
    for (const p of t.items) {
      usedItems.add(p.def.id);
      check(p.x > 0 && p.x < TRAY_W && p.y > 0 && p.y < TRAY_H, `${date} ${p.uid} inside tray`);
    }
    // perfect play is perfect
    const ids = t.items.filter((p) => p.def.rule !== null).map((p) => p.uid);
    const res = gradeTray(t, ids.length ? 'search' : 'clear', ids);
    check(res.status === 'perfect', `${date} tray ${t.index} perfect play grades perfect`);
    const pub = JSON.stringify(publicTray(t));
    bytes += pub.length;
    check(!pub.includes('"rule"') && !pub.includes('"reason"') && !pub.includes('"decoy"'), 'public tray stripped');
  }
  // determinism
  check(JSON.stringify(generateShift(date).trays.map((t) => t.items.map((i) => i.def.id))) === JSON.stringify(s.trays.map((t) => t.items.map((i) => i.def.id))), `${date} deterministic`);
}
console.log(`240 shifts: ${usedItems.size} distinct items and ${usedBags.size} bags appeared; avg payload ${(bytes / 240 / 1024).toFixed(1)} KB/shift`);
const sample = generateShift(EPOCH);
for (const t of sample.trays) console.log(`  #1 tray ${t.index + 1}: ${t.bag.name} | ${t.items.map((i) => (i.def.rule ? `**${i.def.name}**` : i.def.name)).join(', ')}`);
if (fails) {
  console.error(`${fails} failures`);
  process.exit(1);
}
console.log('OK');
