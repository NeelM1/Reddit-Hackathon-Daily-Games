import { countSolutions, statusAll, swapDistance } from '../src/shared/puzzle';
import { geometryOf } from '../src/shared/rules';
import { RIDERS } from '../src/shared/riders';
import { FLIGHTS, venueAt } from '../src/shared/venues';

let failed = 0;
const t0 = Date.now();
const types = new Set<string>();
if (RIDERS.length < 50) {
  console.error(`only ${RIDERS.length} rider types (need 50+)`);
  failed++;
}
FLIGHTS.forEach((_, i) => {
  const v = venueAt(i);
  const geo = geometryOf(v.layout);
  const problems: string[] = [];
  const n = v.guests.length;
  if (n < 10 || n > 16) problems.push(`${n} riders (need 10-16)`);
  if (v.layout.seats.length !== n) problems.push('seat count != rider count');
  v.guests.forEach((g) => types.add(g.typeId));
  const { count, solutions } = countSolutions(
    v.guests.map((g) => g.rules),
    geo,
    1000,
  );
  if (count === 0) problems.push('NO SOLUTION');
  if (count !== v.solutionCount) problems.push(`solution count ${count} != stored ${v.solutionCount}`);
  const opt = solutions.length ? Math.min(...solutions.map((s) => swapDistance(v.start, s))) : -1;
  if (opt !== v.optimal) problems.push(`optimal ${opt} != stored ${v.optimal}`);
  const unhappy = statusAll(v, geo, v.start).filter((s) => !s.ok).length;
  if (unhappy < Math.ceil(n * 0.5)) problems.push(`only ${unhappy} unhappy at start`);
  const rules = v.guests.reduce((a, g) => a + g.rules.length, 0);
  console.log(
    `${String(i + 1).padStart(2, '0')} ${v.title.padEnd(36)} riders=${n} rules=${rules} solutions=${count} optimal=${opt} par=${v.par} unhappy=${unhappy}` +
      (problems.length ? `\n     !! ${problems.join('\n     !! ')}` : ''),
  );
  if (problems.length) failed++;
});
console.log(`\n${FLIGHTS.length} flights, ${types.size} of ${RIDERS.length} rider types used, ${failed} with problems, ${Date.now() - t0} ms`);
if (failed) process.exit(1);
