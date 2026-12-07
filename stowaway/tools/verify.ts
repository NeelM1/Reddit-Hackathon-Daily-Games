/**
 * Generates 50 consecutive daily puzzles and proves each one is valid and solvable:
 *  - 7–9 distinct items, 19–23 cells, 6–7 rules starting with "everything goes in"
 *  - the generator's layout is in bounds, overlap-free, gap-free and passes every rule
 *  - an independent solver (which never sees that layout) also finds a passing pack
 *  - generation is deterministic (same date → same puzzle)
 */
import { describe, plainText, verifyPack } from '../src/shared/engine/constraints';
import { addSlots, currentSlot } from '../src/shared/engine/dates';
import { generatePuzzle } from '../src/shared/engine/generator';
import { buildBoard, sealedGaps } from '../src/shared/engine/geometry';
import { solve } from '../src/shared/engine/solver';

const start = process.argv[2] ?? currentSlot();
const days = Number(process.argv[3] ?? 50);
let failures = 0;
const typeCount = new Map<string, number>();
const t0 = performance.now();

for (let d = 0; d < days; d++) {
  const date = addSlots(start, d);
  const p = generatePuzzle(date);
  const errs: string[] = [];
  const cells = p.items.reduce((s, i) => s + i.shape.length, 0);
  if (p.items.length < 7 || p.items.length > 9) errs.push(`${p.items.length} items`);
  if (new Set(p.items.map((i) => i.id)).size !== p.items.length) errs.push('duplicate items');
  if (cells < 19 || cells > 23) errs.push(`${cells} cells`);
  if (p.constraints.length < 6 || p.constraints.length > 7) errs.push(`${p.constraints.length} rules`);
  if (p.constraints[0]?.type !== 'ALL_PLACED') errs.push('first rule is not ALL_PLACED');
  const built = buildBoard(p.items, p.solution);
  if (built.invalid.length) errs.push(`layout invalid: ${built.invalid.join(',')}`);
  if (sealedGaps(built.board).length) errs.push('layout has sealed gaps');
  if (!verifyPack(p.items, p.constraints, p.solution).passed) errs.push('layout fails its own rules');
  const s = solve(p.items, p.constraints);
  if (!s.solution) errs.push(`solver found no solution (${s.nodes} nodes)`);
  else if (!verifyPack(p.items, p.constraints, s.solution).passed) errs.push('solver solution fails');
  if (JSON.stringify(generatePuzzle(date)) !== JSON.stringify(p)) errs.push('not deterministic');
  for (const c of p.constraints) typeCount.set(c.type, (typeCount.get(c.type) ?? 0) + 1);

  const status = errs.length ? `FAIL ${errs.join('; ')}` : 'ok';
  if (errs.length) failures++;
  console.log(
    `#${String(p.number).padStart(3)} ${date}  ${p.items.length} items/${cells} cells  ${p.constraints.length} rules  loose ${(p.looseness * 100).toFixed(1).padStart(4)}%  solver ${String(s.nodes).padStart(6)} nodes  ${status}`,
  );
  if (d === 0) {
    console.log('   items: ' + p.items.map((i) => i.name).join(', '));
    for (const c of p.constraints) console.log('   - ' + plainText(describe(c, p.items).rule));
  }
}

console.log(`\nrule mix: ${[...typeCount].map(([k, v]) => `${k}×${v}`).join('  ')}`);
console.log(`${days - failures}/${days} puzzles valid and solvable in ${((performance.now() - t0) / 1000).toFixed(1)}s`);
process.exit(failures ? 1 : 0);
