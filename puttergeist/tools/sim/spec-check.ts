import { builderPar, buildCourse, validateSpec } from '../../src/shared/course';
import { simulateRound } from '../../src/shared/sim/physics';
import { botRound } from '../../src/shared/sim/bot';

const base = { v: 1, name: 'Test', theme: 'meadow', par: 2, cupShift: 0, cupSand: 0, path: [[0, 0], [1, 0], [2, 0]], feats: [null, null, null] };
const cases: Array<[string, unknown]> = [
  ['ok', base],
  ['crossing', { ...base, path: [[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]], feats: [null, null, null, null, null] }],
  ['gap', { ...base, path: [[0, 0], [2, 0], [3, 0]] }],
  ['off island', { ...base, path: [[4, 0], [5, 0], [6, 0]] }],
  ['too short', { ...base, path: [[0, 0], [1, 0]], feats: [null, null] }],
  ['sand on straight', { ...base, feats: [null, { k: 'sand' }, null] }],
  ['mill on tee', { ...base, feats: [{ k: 'windmill' }, null, null] }],
  ['two mills', { ...base, path: [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0]], feats: [null, { k: 'windmill' }, null, { k: 'windmill' }, null] }],
  ['brook offset out of range', { ...base, feats: [null, { k: 'brook', o: 3 }, null] }],
  ['NaN mound', { ...base, feats: [null, { k: 'mound', dx: Number.NaN, dz: 0 }, null] }],
  ['bad theme', { ...base, theme: 'lava' }],
  ['name junk', { ...base, name: '  <script>alert(1)</script>   Super   Long Name That Goes On And On ' }],
  ['empty name', { ...base, name: '***' }],
  ['par 9', { ...base, par: 9 }],
];
for (const [label, raw] of cases) {
  const r = validateSpec(raw);
  console.log(label.padEnd(26), r.ok ? `OK name="${r.spec.name}" par=${r.spec.par} builderPar=${builderPar(r.spec)}` : `REJECT ${r.reason}`);
}
// a long winding builder hole is still finishable by the bot
const snake = { ...base, name: 'Snake', path: [[0,0],[1,0],[2,0],[3,0],[4,0],[5,0],[5,1],[4,1],[3,1],[2,1],[1,1],[0,1],[0,2],[1,2],[2,2],[3,2],[4,2],[5,2],[5,3],[4,3],[3,3],[2,3],[1,3],[0,3],[0,4],[1,4],[2,4],[3,4],[4,4],[5,4]] as Array<[number, number]> };
const feats = snake.path.map(() => null) as Array<unknown>;
feats[2] = { k: 'windmill' }; feats[8] = { k: 'brook', o: 0 }; feats[14] = { k: 'bumpers', l: 2 }; feats[5] = { k: 'sand' }; feats[21] = { k: 'mound', dx: 0, dz: 0 };
const v = validateSpec({ ...snake, feats, par: 0 });
const fixed = validateSpec({ ...snake, feats, par: builderPar({ path: snake.path, feats: feats as never }) });
console.log('snake par0', v.ok ? 'OK?!' : `REJECT ${v.reason}`);
if (fixed.ok) {
  const c = buildCourse(fixed.spec, 'h-test');
  for (const skill of [0.95, 0.6]) {
    const shots = botRound(c, { skill, seed: 9, think: 1.5 });
    const r = simulateRound(c, shots);
    console.log(`snake 30 tiles par ${c.par} bot ${skill}: ${r.sunk ? 'sunk' : 'NOT sunk'} in ${r.strokes}`);
  }
}
