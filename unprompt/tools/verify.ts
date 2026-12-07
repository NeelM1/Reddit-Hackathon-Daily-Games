/**
 * npm run verify: sanity checks over the packed puzzles, the schedule and the engine.
 */
import { DAILY, PRACTICE } from '../src/shared/data/puzzles.data';
import { EPOCH } from '../src/shared/dates';
import { ghostFor, scoreGuess } from '../src/shared/engine';
import { strokeCount } from '../src/shared/ink';
import { dailyByNumber, practiceKeys, puzzleByKey } from '../src/shared/puzzles';
import { applyGuess, applyHint, buildInit, memoryStore } from '../src/shared/service';
import { blanks, normalize } from '../src/shared/text';

let failures = 0;
const check = (ok: boolean, what: string) => {
  if (!ok) {
    failures++;
    console.error(`FAIL ${what}`);
  }
};

const seen = new Set<string>();
for (const key of [...practiceKeys(), ...Array.from({ length: DAILY.length }, (_, i) => `#${i + 1}`)]) {
  const p = key.startsWith('#') ? dailyByNumber(Number(key.slice(1))) : puzzleByKey(key);
  check(!!p, `${key} resolves`);
  if (!p) continue;
  check(!seen.has(p.prompt), `${key} prompt "${p.prompt}" is unique`);
  seen.add(p.prompt);
  check(p.strokes.length > 3 && strokeCount(p.strokes) >= 1, `${key} has ink`);
  check(p.strokes.every((s) => s.x >= 0 && s.x <= 1 && s.y >= 0 && s.y <= 1), `${key} ink is in the unit square`);
  check(scoreGuess(p, p.prompt).score === 100, `${key} exact prompt scores 100`);
  check(scoreGuess(p, p.prompt.toUpperCase().replace(/^an? /, 'the ')).exact, `${key} normalised prompt is exact`);
  check(blanks(p.prompt).length === p.prompt.split(' ').length, `${key} blanks per word`);
  const wrong = scoreGuess(p, 'a refrigerator full of spreadsheets');
  check(wrong.score < 60 && !wrong.exact, `${key} nonsense guess stays low (${wrong.score})`);
  check(ghostFor(p, 'a house').ink.length > 0, `${key} ghost for "a house"`);
  check(Object.values(p.semanticAnchors).every((v) => v >= 0 && v <= 100), `${key} anchors in range`);
}
console.log(`${seen.size} puzzles (${DAILY.length} daily, ${PRACTICE.length} practice)`);

// a full play through the service: 5 misses, hints, loss, then no more guesses
const store = memoryStore();
const key = EPOCH;
const p = puzzleByKey(key)!;
const guesses = ['a toaster', 'a small dog', 'a big ship', 'a tree', 'a house'].filter((g) => normalize(g) !== normalize(p.prompt));
let last = null as Awaited<ReturnType<typeof applyGuess>> | null;
for (const [i, g] of guesses.entries()) {
  last = await applyGuess(store, key, 'u1', g);
  check(last.ok, `guess ${i + 1} accepted`);
  if (i === 1) check((await applyHint(store, key, 'u1', 'words')).ok, 'word hint after guess 2');
  if (i === 0) check(!(await applyHint(store, key, 'u1', 'ink')).ok, 'ink hint locked after guess 1');
}
check(last?.ok === true && last.res.play.status === 'lost' && last.res.reveal === p.prompt, 'five misses lose and reveal');
check(!(await applyGuess(store, key, 'u1', 'another')).ok, 'no sixth guess');
const win = await applyGuess(store, key, 'u2', p.prompt);
check(win.ok && win.res.play.status === 'won' && win.res.streak.current === 1, 'exact guess wins and starts a streak');
const init = await buildInit(store, key, 'u2', 'someone');
check(init.stats.players === 2 && init.stats.wins === 1 && init.stats.dist[0] === 1, 'stats count players and wins');
check(!JSON.stringify(await buildInit(store, key, 'u3', null)).includes(`"${p.prompt}"`), 'unplayed init never contains the prompt');

console.log(failures ? `${failures} failures` : 'all checks passed');
process.exit(failures ? 1 : 0);
