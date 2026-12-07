/** npx tsx tools/try.ts "<key>" "guess one" "guess two" ...   (key: YYYY-MM-DD or practice-N) */
import { ghostFor, readerCosine, scoreGuess } from '../src/shared/engine';
import { dailyByNumber, puzzleByKey } from '../src/shared/puzzles';
import { normalize } from '../src/shared/text';

const [key, ...guesses] = process.argv.slice(2);
const p = key!.startsWith('#') ? dailyByNumber(Number(key!.slice(1))) : puzzleByKey(key!);
if (!p) throw new Error('no puzzle');
console.log(`${key}: "${p.prompt}" floor ${p.floor}`);
for (const g of guesses) {
  const s = scoreGuess(p, g);
  const anchor = p.semanticAnchors[normalize(g)];
  console.log(`  ${g.padEnd(28)} ${String(s.score).padStart(3)}%  cos~${readerCosine(p, g)?.toFixed(3)}  ${anchor !== undefined ? `anchor ${anchor}` : ''}  ghost: ${ghostFor(p, g).label}`);
}
