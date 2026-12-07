/** Prompt text handling. Must match gen/common.py (normalize, tokens, STOP). */

export const ARTICLES = new Set(['a', 'an', 'the']);
export const STOP = new Set([
  ...ARTICLES,
  'of', 'on', 'in', 'with', 'and', 'over', 'under', 'into', 'at', 'to', 'by', 'for', 'its', 'his', 'her', 'their', 'some',
]);

export const singular = (w: string): string => {
  if (w.length > 3 && w.endsWith('ies')) return `${w.slice(0, -3)}y`;
  if (w.length > 3 && w.endsWith('es') && 'sxz'.includes(w[w.length - 3]!)) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') && !w.endsWith('us')) return w.slice(0, -1);
  return w;
};

/** Raw lowercase words, punctuation stripped, articles kept. */
export const rawWords = (text: string): string[] =>
  text
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

export const tokens = (text: string): string[] => rawWords(text).filter((w) => !ARTICLES.has(w)).map(singular);

export const normalize = (text: string): string => tokens(text).join(' ');

export const contentWords = (text: string): string[] => tokens(text).filter((w) => !STOP.has(w));

export const wordCount = (text: string): number => rawWords(text).length;

/** "a whale on wheels" -> "a _ _ _ _ _   o _   w _ _ _ _ _" style blanks, one group per word. */
export const blanks = (text: string): string[] =>
  rawWords(text).map((w) => [w[0]!, ...Array.from({ length: w.length - 1 }, () => '_')].join(' '));

export const MIN_WORDS = 1;
export const MAX_WORDS = 6;
export const MAX_CHARS = 48;

/** Returns an error message or null when the guess is acceptable. */
export const checkGuess = (text: string): string | null => {
  const t = text.trim();
  if (!t) return 'Type a prompt first.';
  if (t.length > MAX_CHARS) return 'Keep it short: prompts are a few words.';
  const n = wordCount(t);
  if (n < MIN_WORDS || !tokens(t).length) return 'Type a prompt first.';
  if (n > MAX_WORDS) return 'Prompts are 2–5 words. Trim it down.';
  return null;
};
