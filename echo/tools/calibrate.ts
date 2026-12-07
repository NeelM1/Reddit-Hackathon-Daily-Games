/**
 * Calibrates each room's hidden target and writes src/shared/targets.json.
 *   npm run calibrate
 * A target must sit on open floor (>= 20 units from any solid), be fully hidden from the room centre
 * (the naive first ping), and be in line of sight of 8–28% of the floor so it's findable but earned.
 */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { clearance, FIGURE_R, isFloor, lineOfSight, segmentsOf, type Pt } from '../src/shared/geometry';
import { ROOM_DEFS } from '../src/shared/rooms';
import { buildScene, castPing } from '../src/client/game/raycast';
import { naiveSpot, floorSamples, hiddenFromNaive, rng } from './roomcheck';

const out: Record<string, Pt> = {};

for (const def of ROOM_DEFS) {
  const segs = segmentsOf(def);
  const samples = floorSamples(def);
  const naive = naiveSpot(def);
  const cands: { p: Pt; frac: number }[] = [];
  for (let y = 30; y <= 570; y += 10) {
    for (let x = 30; x <= 570; x += 10) {
      if (clearance(def, x, y) < FIGURE_R + 6) continue;
      const p = { x, y };
      if (Math.hypot(x - naive.x, y - naive.y) < 140) continue;
      if (!hiddenFromNaive(def, segs, naive, p)) continue;
      let seen = 0;
      for (const s of samples) if (lineOfSight(def, segs, s, p)) seen++;
      const frac = seen / samples.length;
      if (frac < 0.06 || frac > 0.3) continue;
      cands.push({ p, frac });
    }
  }
  // Keep those that a real ping can light up, then pick one deterministically.
  const ok = cands.filter(({ p }) => {
    const scene = buildScene(def, p);
    return samples.some((s) => isFloor(def, s.x, s.y, 6) && castPing(scene, s.x, s.y).filter((h) => h.kind === 'target').length >= 2);
  });
  ok.sort((a, b) => a.frac - b.frac || a.p.y - b.p.y || a.p.x - b.p.x);
  if (!ok.length) {
    console.log(`${def.code} ${def.name}: NO CANDIDATE`);
    continue;
  }
  const r = rng(Number(def.code) * 7919);
  const pickFrom = ok.slice(0, Math.max(1, Math.ceil(ok.length * 0.6)));
  const pick = pickFrom[Math.floor(r() * pickFrom.length)]!;
  out[def.code] = pick.p;
  console.log(`${def.code} ${def.name.padEnd(16)} target ${pick.p.x},${pick.p.y}  seen ${(pick.frac * 100).toFixed(1)}%  (${ok.length} candidates)`);
}

writeFileSync(fileURLToPath(new URL('../src/shared/targets.json', import.meta.url)), JSON.stringify(out, null, 2) + '\n');
