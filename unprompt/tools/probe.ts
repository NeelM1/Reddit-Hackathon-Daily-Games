import { GHOST_LABELS, GHOST_VECS } from '../src/shared/data/ghosts.data';
import { K } from '../src/shared/data/wordtable.data';
import { composeVec } from '../src/shared/engine';
import { b64ToInt8, dot, row } from '../src/shared/vec';
const gv = b64ToInt8(GHOST_VECS);
for (const q of process.argv.slice(2)) {
  const v = composeVec(q)!;
  const sims = GHOST_LABELS.map((l, i) => [l, dot(v, row(gv, K, i))] as const).sort((a, b) => b[1] - a[1]);
  console.log(q, sims.slice(0, 4).map(([l, s]) => `${l} ${s.toFixed(3)}`).join(' | '), ' ... last', sims.at(-1));
}
