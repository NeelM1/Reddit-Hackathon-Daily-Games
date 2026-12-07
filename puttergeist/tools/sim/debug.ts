import { generateCourse } from '../../src/shared/course';
import { botRound, buildDistanceField, fieldDistance } from '../../src/shared/sim/bot';
import { simulateRound } from '../../src/shared/sim/physics';
const c = generateCourse(process.argv[2] ?? '2026-11-29');
const f = buildDistanceField(c);
console.log('tee', c.tee, 'cup', c.cup, 'dTee', fieldDistance(f, c.tee.x, c.tee.z), 'dCup', fieldDistance(f, c.cup.x, c.cup.z));
console.log(c.cells.map((x) => `${x.gx},${x.gz}:${x.toPrev}>${x.toNext}`).join(' '));
const shots = botRound(c, { skill: 1, seed: 1, think: 1 });
console.log(shots.slice(0, 4));
const r = simulateRound(c, shots);
console.log(r.outcomes.slice(0, 4));
let row = '';
for (let j = 0; j < f.h; j += 2) { row = ''; for (let i = 0; i < f.w; i += 1) { const d = f.dist[j * f.w + i]; row += Number.isFinite(d) ? String(Math.min(9, Math.floor(d / 3))) : '.'; } console.log(row); }
import { cellAt } from '../../src/shared/course';
console.log('---cells');
for (let j = 0; j < f.h; j += 2) { let s = ''; for (let i = 0; i < f.w; i++) { const k = cellAt(c, f.minX + i * 0.25, f.minZ + j * 0.25); s += k < 0 ? '.' : k.toString(36); } console.log(s); }
