/** Small seeded helpers. Everything an artifact shows comes from one integer seed. */

export type Rng = {
  (): number;
  int(lo: number, hi: number): number;
  pick<T>(xs: readonly T[]): T;
  chance(p: number): boolean;
  shuffle<T>(xs: readonly T[]): T[];
  range(lo: number, hi: number): number;
};

export function hash(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 13;
  h = Math.imul(h, 0x5bd1e995);
  h ^= h >>> 15;
  return h >>> 0;
}

export function rng(seed: number | string): Rng {
  let a = (typeof seed === 'string' ? hash(seed) : seed >>> 0) || 0x9e3779b9;
  const next = (() => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }) as Rng;
  next.int = (lo, hi) => lo + Math.floor(next() * (hi - lo + 1));
  next.pick = (xs) => xs[Math.floor(next() * xs.length)]!;
  next.chance = (p) => next() < p;
  next.range = (lo, hi) => lo + next() * (hi - lo);
  next.shuffle = (xs) => {
    const out = [...xs];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(next() * (i + 1));
      [out[i], out[j]] = [out[j]!, out[i]!];
    }
    return out;
  };
  return next;
}

/** Swaps two neighbouring letters (never the first), or replaces a vowel, so the word stays plausible. */
export function misspell(word: string, r: Rng): string {
  const letters = [...word];
  const idx = letters.map((c, i) => (i > 0 && /[A-Za-z]/.test(c) && /[A-Za-z]/.test(letters[i + 1] ?? '') && c !== letters[i + 1] ? i : -1)).filter((i) => i > 0);
  if (idx.length && r.chance(0.6)) {
    const i = r.pick(idx);
    [letters[i], letters[i + 1]] = [letters[i + 1]!, letters[i]!];
    return letters.join('');
  }
  const vowels = letters.map((c, i) => (i > 0 && /[AEIOUaeiou]/.test(c) ? i : -1)).filter((i) => i > 0);
  if (!vowels.length) return word + word[word.length - 1];
  const i = r.pick(vowels);
  const up = letters[i] === letters[i]!.toUpperCase();
  const pool = 'AEIOU'.replace(letters[i]!.toUpperCase(), '');
  const v = r.pick([...pool]);
  letters[i] = up ? v : v.toLowerCase();
  return letters.join('');
}
