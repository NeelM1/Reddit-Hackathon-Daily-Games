import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import type { PuzzleView } from '../src/shared/game';
import { subreddits } from '../src/shared/subreddits';
import { createApi, handleError } from '../src/server/api';
import { applyAction, demoGuess, demoPuzzle, newProgress, preparePuzzle, readProgress, serialize, type GameStore } from '../src/server/game';
import { stem } from '../src/server/utils/stemmer';
import { playtestBody } from '../src/server/data/playtest';
import { automaticPuzzle } from '../src/server/data/automatic-puzzles';
import { puzzles } from '../src/server/data/puzzles';
import { countPostWords, MIN_POST_WORDS } from '../src/server/source-length';
import { pendingSeriesIds, publicationSlot, publishingCron } from '../src/server/publishing';

test('recurring slots are twelve hours apart and skip published puzzles', () => {
  const midnight = Date.UTC(2026, 10, 21);
  const noon = midnight + 12 * 60 * 60 * 1000;
  assert.equal(publishingCron, '0 0,12 * * *');
  assert.equal(publicationSlot(noon - 1), publicationSlot(midnight));
  assert.equal(publicationSlot(noon), publicationSlot(midnight) + 1);
  assert.deepEqual(pendingSeriesIds([9, 8], new Set([1, 2, 3, 4, 5, 6, 8])), [7, 9]);
  assert.deepEqual(pendingSeriesIds([], new Set([6, 7])), []);
});

test('automatic puzzles supply long and distinct posts without a queue', () => {
  const bodies = new Set<string>();
  const communities = new Set<string>();
  for (let slot = 0; slot < 1_400; slot++) {
    const puzzle = automaticPuzzle(slot, 2026);
    const body = puzzle.body.join('\n\n');
    assert.ok(countPostWords(body) >= MIN_POST_WORDS, puzzle.title);
    assert.ok(!bodies.has(body));
    bodies.add(body);
    communities.add(puzzle.subreddit);
  }
  assert.ok(communities.size >= 10);
});

test('a signed-out preview exposes only the opening puzzle’s answer length', async () => {
  let opening = '1';
  const store: GameStore = {
    async read() { assert.fail('A preview must not load player progress.'); },
    async update() { assert.fail('A preview must not change player progress.'); },
  };
  const app = createApi({ store, player: () => undefined, select: async () => demoPuzzle(opening) });
  app.use(handleError);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/puzzle/preview`;
  try {
    const original = await fetch(url);
    assert.equal(original.headers.get('cache-control'), 'private, no-store');
    assert.deepEqual(await original.json(), { subredditLength: 13 });
    opening = '6';
    assert.deepEqual(await (await fetch(url)).json(), { subredditLength: 3 });
  } finally {
    server.close();
    await once(server, 'close');
  }
});

test('the source minimum applies to the body and the sample threads meet it', () => {
  assert.equal(countPostWords(undefined), 0);
  assert.equal(countPostWords('?! 😺'), 0);
  assert.equal(countPostWords('One, two.\n\nThree!'), 3);
  assert.equal(countPostWords('sample '.repeat(MIN_POST_WORDS)), MIN_POST_WORDS);
  assert.equal(countPostWords('sample '.repeat(MIN_POST_WORDS - 1)), MIN_POST_WORDS - 1);
  assert.ok(countPostWords(playtestBody) >= MIN_POST_WORDS);
  for (const puzzle of puzzles) {
    assert.ok(countPostWords(puzzle.body.join('\n\n')) >= MIN_POST_WORDS, puzzle.title);
  }
});

test('the directory and probe stems support the game rules', () => {
  const names = subreddits.map(sub => sub.name.toLowerCase());
  assert.ok(names.length >= 200);
  assert.equal(new Set(names).size, names.length);
  assert.ok(names.every(name => /^[a-z0-9_]{2,21}$/.test(name)));
  assert.ok(['RUN', 'runs', 'running', 'ran'].every(word => stem(word) === 'run'));
  assert.equal(stem('cats'), stem('cat'));
  const progress = newProgress();
  const selection = demoPuzzle('1');
  const first = applyAction(progress, selection.puzzle, 'probe', 'run');
  const repeat = applyAction(progress, selection.puzzle, 'probe', 'ran');
  assert.equal(first.probe?.revealed[0]?.revealed, true);
  assert.equal(repeat.probe?.duplicate, true);
  assert.deepEqual(progress.probedWords, ['run']);
  const migrated = readProgress(JSON.stringify({ ...progress, probedWords: undefined, score: 100, probes: [{ word: 'run' }] }));
  assert.deepEqual(migrated, progress);
});

test('the Express response redacts private words and shares only completed stats', async () => {
  let saved = newProgress();
  let shared: string | undefined;
  const store: GameStore = {
    async read() { return saved; },
    async update(_id, _player, change) {
      const next = structuredClone(saved);
      change(next);
      saved = next;
      return saved;
    },
  };
  const app = createApi({
    store,
    player: () => 'test-player',
    async findCommunity(name) { return demoGuess(name); },
    canShare: async () => true,
    async share(_id, _player, body) { shared = body; return 'test-comment'; },
  });
  app.use(handleError);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/puzzle/1`;
  const post = (action: string, value?: string) => fetch(`${url}/${action}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ value }),
  });

  try {
    const initial = await fetch(url);
    assert.equal(initial.status, 200);
    assert.equal(initial.headers.get('cache-control'), 'private, no-store');
    const raw = await initial.text();
    assert.doesNotMatch(raw, /AmItheAsshole|garage|sparekeynotes|Not the Asshole/i);
    const view = JSON.parse(raw) as PuzzleView;
    const tokens = [...view.post.title, ...view.post.body.flat(), ...view.comment.tokens, ...view.comment.reply];
    assert.ok(tokens.some(token => !token.revealed));
    assert.ok(tokens.every(token => token.revealed === Object.hasOwn(token, 'text')));
    assert.equal(Object.hasOwn(view.progress, 'score'), false);
    assert.equal(Object.hasOwn(view, 'rank'), false);
    assert.equal((await post('share')).status, 409);
    assert.equal(shared, undefined);

    assert.equal((await post('probe', 'garage')).status, 200);
    assert.equal((await post('hint', 'members')).status, 200);
    assert.equal((await post('hint', 'members')).status, 200);
    assert.equal((await post('guess-sub', 'gaming')).status, 200);
    assert.equal((await post('guess-sub', 'NotInLocalDirectory')).status, 200);
    assert.equal((await post('guess-sub', 'r/AmItheAsshole')).status, 200);
    const won = await (await fetch(url)).json() as PuzzleView;
    assert.equal(won.subreddit.name, 'AmItheAsshole');
    assert.equal(won.progress.guesses.length, 3);
    assert.deepEqual(won.progress.hints, ['members']);
    assert.equal((await post('share')).status, 200);
    assert.match(shared ?? '', /Reddactle #1 · Solved/);
    assert.doesNotMatch(shared ?? '', /AmItheAsshole|garage|gaming|points/i);
  } finally {
    server.close();
    await once(server, 'close');
  }
});

test('a live source exposes its thread link only after the run, even outside the suggestion directory', () => {
  const target = { name: 'TestUnlistedSub', members: 1240 };
  const sourceUrl = 'https://www.reddit.com/comments/123abc/';
  const puzzle = preparePuzzle({
    subreddit: target.name, sourceUrl, author: 'tester', year: 2026, upvotes: 4,
    title: 'An unusually quiet library', flair: '', body: [], comment: '', commentVotes: 0, reply: '',
  }, target);
  const selection = { puzzle, id: 12, dailyId: 12, archive: [3, 12], key: 'test', sample: false };
  const progress = newProgress();
  const before = serialize(selection, progress, false);
  assert.equal(before.sourceUrl, undefined);
  assert.equal(before.subreddit.name, undefined);
  assert.deepEqual(before.availableHints, ['members']);
  applyAction(progress, puzzle, 'guess-sub', target.name.toUpperCase(), target);
  assert.equal(serialize(selection, progress, false).sourceUrl, sourceUrl);
  assert.equal(progress.status, 'won');
});
