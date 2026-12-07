import { TARGET } from './ladder';

/** Spoiler-free result grid: 🟧 = letter already where it sits in REDDIT. */
export const resultGrid = (start: string, guesses: string[]): string =>
  [start, ...guesses].map((w) => [...w].map((c, i) => (c === TARGET[i] ? '🟧' : '⬜')).join('')).join('\n');

export const shareText = (num: number, start: string, best: number, guesses: string[]): string =>
  `Reddle #${num}\n${start} → ${TARGET}: ${guesses.length} guesses (best ${best})\n${resultGrid(start, guesses)}`;

/** Reddit Markdown needs a blank line or two trailing spaces for line breaks. */
export const shareMarkdown = (num: number, start: string, best: number, guesses: string[]): string =>
  `**Reddle #${num}**: ${start} → ${TARGET} in **${guesses.length}** (best ${best})\n\n` +
  resultGrid(start, guesses).split('\n').join('  \n');
