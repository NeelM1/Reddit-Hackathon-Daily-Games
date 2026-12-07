/**
 * Content + scoring checks. `npm run verify`
 *  - 30 rooms, unique codes/names, 3–7 interior solids
 *  - every target on open floor, fully hidden from the naive centre ping (real raycast, all fan offsets)
 *  - every target lit by at least 2 rays from some floor spot, and seen from 6–30% of the floor
 *  - daily rotation covers all 30 rooms over 30 days; seeds are valid floor points
 *  - scoring endpoints
 */
import { isFloor, lineOfSight, segmentsOf, FIGURE_R, clearance } from '../src/shared/geometry';
import { ROOMS } from '../src/shared/rooms';
import { addDays, roomIndexFor, todayKey } from '../src/shared/dates';
import { scoreOf } from '../src/shared/scoring';
import { seedPings } from '../src/shared/seed';
import { buildScene, castPing, pingOffset } from '../src/client/game/raycast';
import { floorSamples, naiveSpot } from './roomcheck';

let fails = 0;
const check = (ok: boolean, msg: string) => {
  if (!ok) {
    fails++;
    console.log('FAIL', msg);
  }
};

check(ROOMS.length === 30, `expected 30 rooms, got ${ROOMS.length}`);
check(new Set(ROOMS.map((r) => r.code)).size === 30 && new Set(ROOMS.map((r) => r.name)).size === 30, 'room codes and names must be unique');

for (const room of ROOMS) {
  const tag = `${room.code} ${room.name}`;
  const n = room.polys.length + room.circles.length;
  check(n >= 3 && n <= 7, `${tag}: ${n} interior solids`);
  check(clearance(room, room.target.x, room.target.y) >= FIGURE_R + 4, `${tag}: target overlaps a solid`);
  const scene = buildScene(room, room.target);
  const naive = naiveSpot(room);
  for (let k = 0; k < 5; k++) {
    const lit = castPing(scene, naive.x, naive.y, pingOffset(k)).filter((h) => h.kind === 'target').length;
    check(lit === 0, `${tag}: centre ping #${k + 1} lights the target (${lit} rays)`);
  }
  const samples = floorSamples(room);
  const segs = segmentsOf(room);
  const best = Math.max(...samples.map((s) => castPing(scene, s.x, s.y).filter((h) => h.kind === 'target').length));
  const seen = samples.filter((s) => lineOfSight(room, segs, s, room.target)).length / samples.length;
  check(best >= 2, `${tag}: no ping lights the target with 2+ rays`);
  check(seen >= 0.06 && seen <= 0.3, `${tag}: seen from ${(seen * 100).toFixed(1)}% of floor`);
  for (const set of seedPings(room, '2026-11-28')) for (const p of set) check(isFloor(room, p.x, p.y, 0), `${tag}: seed ping in a wall`);
  console.log(`${tag.padEnd(20)} solids ${n}  seen ${(seen * 100).toFixed(1).padStart(4)}%  best ${best} rays`);
}

const t = todayKey();
const idx = new Set(Array.from({ length: 30 }, (_, i) => roomIndexFor(addDays(t, i))));
check(idx.size === 30, 'rotation must cover 30 rooms in 30 days');

check(scoreOf(0, 1).total === 1000, 'perfect 1-ping score is 1000');
check(scoreOf(18, 5).total === 800, 'direct hit with 5 pings is 800');
check(scoreOf(120, 1).total === 0, '120+ offset scores 0');
check(scoreOf(69, 3).badge === 'CLOSE' && scoreOf(80, 3).badge === 'SIGNAL LOST', 'badges');

console.log(fails ? `\n${fails} failure(s)` : '\nall checks passed');
process.exit(fails ? 1 : 0);
