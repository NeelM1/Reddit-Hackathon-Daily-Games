export const MIN_POST_WORDS = 500;

const words = new Intl.Segmenter(undefined, { granularity: 'word' });

export function countPostWords(body: string | undefined): number {
  if (!body) return 0;
  let count = 0;
  for (const token of words.segment(body)) {
    if (token.isWordLike) count++;
  }
  return count;
}
