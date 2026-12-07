import { generateCourse, practiceCourse } from '../../src/shared/course';
import { addDays, EPOCH_DAY } from '../../src/shared/date';
import { botRound, buildDistanceField } from '../../src/shared/sim/bot';
import { simulateRound, ticksToMs } from '../../src/shared/sim/physics';
import { buildTrack, decodeShots, encodeShots } from '../../src/shared/sim/track';

const days = Number(process.argv[2] ?? 20);
const courses = [practiceCourse(), ...Array.from({ length: days }, (_, i) => generateCourse(addDays(EPOCH_DAY, i)))];
let fails = 0;
for (const c of courses) {
  const t0 = performance.now();
  const field = buildDistanceField(c);
  const res: string[] = [];
  for (const skill of [0.95, 0.7, 0.4]) {
    const shots = botRound(c, { skill, seed: 7 + skill * 100, think: 1.5 });
    const enc = encodeShots(shots);
    const dec = decodeShots(enc)!;
    const r = simulateRound(c, dec);
    const tr = buildTrack(c, dec);
    if (!r.ok || !r.sunk) fails++;
    res.push(`${r.sunk ? r.strokes : 'X' + r.strokes}@${(ticksToMs(r.endTick) / 1000).toFixed(1)}s${tr.result.strokes === r.strokes ? '' : '!'}`);
  }
  const feats = [c.windmill ? 'mill' : '', c.water.length ? 'brook' : '', c.sand.length ? `sand${c.sand.length}` : '', c.bumpers.length ? `bump${c.bumpers.length}` : '', c.mounds.length > 1 ? 'mound' : ''].filter(Boolean).join(' ');
  console.log(`${c.key.padEnd(22)} ${c.name.padEnd(18)} par ${c.par} cells ${String(c.cells.length).padStart(2)} walls ${String(c.walls.length).padStart(2)} [${feats}] bots ${res.join(' ')} ${(performance.now() - t0).toFixed(0)}ms`);
}
console.log('unsunk', fails);
