/**
 * Scoring and ghost strokes.
 *
 * Similarity is PenGPT's own notion of meaning: the drawing model is steered by a SigLIP 2 text
 * vector, and its browser demo reads typed words with TinyCLIP tuned to that vector. The game ships
 * a compressed copy of that reader's geometry (gen/simfit.py):
 *   1. exact normalised match                      -> 100
 *   2. same content words, any small words between  -> 97 ("whale with wheels" for "a whale on wheels")
 *   3. a semantic anchor measured offline           -> that value
 *   4. otherwise features over the int8 word table, combined with weights fitted to the reader's
 *      true cosine, then mapped to 0..100 between the puzzle's floor and 1.
 */
import { GHOST_LABELS, GHOST_NORMS, GHOST_INKS, GHOST_VECS } from './data/ghosts.data';
import { K, SIM_MLP, WORD_KEYS, WORD_TABLE } from './data/wordtable.data';
import { decodeInk, firstStrokes } from './ink';
import type { PuzzleExtra } from './puzzles';
import { contentWords, normalize, STOP, tokens } from './text';
import type { DailyPuzzle, StrokePoint } from './types';
import { b64ToInt8, dot, row, unit } from './vec';

type Puzzle = DailyPuzzle & PuzzleExtra;

let words: Map<string, number> | null = null;
let table: Int8Array | null = null;
let ghostVecs: Int8Array | null = null;

const ensure = () => {
  if (!words) {
    words = new Map(WORD_KEYS.split(' ').map((w, i) => [w, i]));
    table = b64ToInt8(WORD_TABLE);
    ghostVecs = b64ToInt8(GHOST_VECS);
  }
};

const wordVec = (w: string): Float32Array | null => {
  ensure();
  const i = words!.get(w);
  return i === undefined ? null : row(table!, K, i);
};

const known = (text: string): string[] => tokens(text).filter((t) => wordVec(t) !== null);

/** Unit sum of the unit vectors of a phrase's content words (falls back to all known words). */
export const composeVec = (text: string): Float32Array | null => {
  const ts = known(text);
  const cs = ts.filter((t) => !STOP.has(t));
  const use = cs.length ? cs : ts;
  if (!use.length) return null;
  const acc = new Float32Array(K);
  for (const t of use) {
    const v = wordVec(t)!;
    for (let i = 0; i < K; i++) acc[i]! += v[i]!;
  }
  return unit(acc);
};

const puzzleVec = (p: Puzzle): Float32Array => unit(Float32Array.from(b64ToInt8(p.vec)));

const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;

const mlp = (f: number[]): number => {
  let x = f.map((v, i) => (v - SIM_MLP.xm[i]!) / SIM_MLP.xs[i]!);
  SIM_MLP.layers.forEach((L, li) => {
    const y = L.b.map((b, r) => b + L.w[r]!.reduce((s, w, c) => s + w * x[c]!, 0));
    x = li < SIM_MLP.layers.length - 1 ? y.map(Math.tanh) : y;
  });
  return x[0]!;
};

/** Fitted estimate of the reader's (centred) cosine between the puzzle prompt and a guess. */
export const readerCosine = (p: Puzzle, guess: string): number | null => {
  const gt = known(guess);
  const tt = known(p.prompt);
  const gc0 = gt.filter((t) => !STOP.has(t));
  const tc0 = tt.filter((t) => !STOP.has(t));
  const gc = gc0.length ? gc0 : gt;
  const tc = tc0.length ? tc0 : tt;
  if (!gc.length || !tc.length) return null;
  const G = gc.map((t) => wordVec(t)!);
  const T = tc.map((t) => wordVec(t)!);
  const tv = puzzleVec(p);
  const sumUnit = (vs: Float32Array[]) => {
    const acc = new Float32Array(K);
    for (const v of vs) for (let i = 0; i < K; i++) acc[i]! += v[i]!;
    return unit(acc);
  };
  const comp = sumUnit(G);
  const tcomp = sumUnit(T);
  const bestT = T.map((t) => Math.max(...G.map((g) => dot(t, g))));
  const bestG = G.map((g) => Math.max(...T.map((t) => dot(t, g))));
  const tset = new Set(tc);
  const gset = new Set(gc);
  const overlap = [...tset].filter((t) => gset.has(t)).length / tset.size;
  const gtv = G.map((g) => dot(g, tv));
  return mlp([
    dot(comp, tv),
    dot(comp, tcomp),
    mean(bestT),
    Math.min(...bestT),
    mean(bestG),
    Math.min(...bestG),
    overlap,
    Math.max(...gtv),
    mean(gtv),
    1 / tc.length,
    1 / gc.length,
  ]);
};

export const toPercent = (cos: number, floor: number): number => {
  const x = Math.max(0, Math.min(1, (cos - floor) / (1 - floor)));
  return Math.round(100 * x ** 0.85);
};

const sameContent = (a: string, b: string): boolean => {
  const x = contentWords(a).sort().join(' ');
  return x.length > 0 && x === contentWords(b).sort().join(' ');
};

export interface Score {
  score: number;
  exact: boolean;
}

export const scoreGuess = (p: Puzzle, guess: string): Score => {
  const norm = normalize(guess);
  if (norm === normalize(p.prompt)) return { score: 100, exact: true };
  if (sameContent(guess, p.prompt)) return { score: 97, exact: false };
  const anchor = p.semanticAnchors[norm];
  if (anchor !== undefined) return { score: Math.min(94, anchor), exact: false };
  const cos = readerCosine(p, guess);
  if (cos === null) return { score: 0, exact: false };
  // Only an exact match, the same content words or an anchor can win; the estimate tops out below 95.
  const est = Math.min(94, toPercent(cos, p.floor));
  // Every word of the answer plus a modifier or two ("an electric guitar" for "a guitar") is a near miss.
  const tc = new Set(contentWords(p.prompt));
  const gc = new Set(contentWords(guess));
  const extra = [...gc].filter((w) => !tc.has(w)).length;
  if (tc.size && [...tc].every((w) => gc.has(w)) && extra <= 2) return { score: Math.max(est, 90 - 6 * extra), exact: false };
  return { score: est, exact: false };
};

export interface Ghost {
  ink: StrokePoint[];
  label: string;
}

const GHOST_STROKES = 4;

/** The first strokes PenGPT drew for the guess, or for the nearest concept it has drawn. */
export const ghostFor = (p: Puzzle, guess: string): Ghost => {
  ensure();
  const norm = normalize(guess);
  const preset = p.ghostPresets[norm];
  if (preset) return { ink: firstStrokes(preset, GHOST_STROKES), label: guess };
  const target = normalize(p.prompt);
  if (norm === target) return { ink: [], label: '' }; // solved: the target itself is the answer
  const direct = GHOST_NORMS.indexOf(norm);
  if (direct >= 0) return { ink: firstStrokes(decodeInk(GHOST_INKS[direct]!), GHOST_STROKES), label: GHOST_LABELS[direct]! };
  const g = composeVec(guess);
  if (!g) return { ink: [], label: '' };
  let best = -1;
  let bestSim = -2;
  for (let i = 0; i < GHOST_NORMS.length; i++) {
    if (GHOST_NORMS[i] === target) continue; // never hand back the answer's own pen path for a near miss
    const s = dot(g, row(ghostVecs!, K, i));
    if (s > bestSim) [best, bestSim] = [i, s];
  }
  if (best < 0) return { ink: [], label: '' };
  return { ink: firstStrokes(decodeInk(GHOST_INKS[best]!), GHOST_STROKES), label: GHOST_LABELS[best]! };
};
