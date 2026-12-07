import type { Token } from '../../shared/game';

const stopwords = new Set(
  'the a an and or but in on at to for of with by from is are was were be been being have has had do does did it its i my me we you your they their he she this that these those as if not no so up out about into over after'.split(' '),
);

const irregulars = new Map(Object.entries({
  ran: 'run', went: 'go', gone: 'go', goes: 'go', came: 'come',
  saw: 'see', seen: 'see', took: 'take', taken: 'take',
  gave: 'give', given: 'give', made: 'make', said: 'say',
  found: 'find', kept: 'keep', left: 'leave', brought: 'bring',
  bought: 'buy', taught: 'teach', knew: 'know', known: 'know',
  thought: 'think', told: 'tell', got: 'get', gotten: 'get',
  wrote: 'write', written: 'write', drew: 'draw', drawn: 'draw',
  put: 'put', putting: 'put', cut: 'cut', cutting: 'cut',
  children: 'child', people: 'person', men: 'man', women: 'woman',
  mice: 'mouse', feet: 'foot', teeth: 'tooth', geese: 'goose',
}));

export const wordPattern = /^[\p{L}\p{N}][\p{L}\p{M}\p{N}]*$/u;

// A small English stemmer. Stripping final silent e folds code/coding and
// change/changed; the doubled-consonant rule folds run/running and stop/stopped.
export function stem(input: string): string {
  const word = input.normalize('NFC').toLowerCase();
  let root = irregulars.get(word) ?? word;
  if (root.length < 4 || !/^[a-z]+$/.test(root) || stopwords.has(root)) return root;

  if (root.endsWith('ies') && root.length > 4) root = root.slice(0, -3) + 'y';
  else if (/(?:[sxz]|ch|sh)es$/.test(root)) root = root.slice(0, -2);
  else if (/[^suia]s$/.test(root)) root = root.slice(0, -1);

  const inflection = /^(.{3,}?)(ing|ied|ed)$/.exec(root);
  if (inflection && /[aeiouy]/.test(inflection[1])) {
    root = inflection[1] + (inflection[2] === 'ied' ? 'y' : '');
    root = root.replace(/([bdfgmnprt])\1$/, '$1');
  }
  if (root.length > 3) root = root.replace(/e$/, '');
  return root;
}

type SourceToken = { id: string; length: number; isWord: boolean; text: string; visible: boolean };

export function tokenize(text: string, prefix: string): SourceToken[] {
  return (text.match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}]*|[^\p{L}\p{N}]+/gu) ?? []).map((part, index) => {
    const isWord = wordPattern.test(part);
    return {
      id: `${prefix}-${index}`,
      length: [...part].length,
      isWord,
      text: part,
      visible: !isWord || stopwords.has(part.toLowerCase()),
    };
  });
}

export function publicTokens(source: SourceToken[], all: boolean, revealed: ReadonlySet<string>): Token[] {
  return source.map(({ id, length, isWord, text, visible }) =>
    all || visible || revealed.has(id)
      ? { id, length, isWord, revealed: true, text }
      : { id, length, isWord, revealed: false },
  );
}
