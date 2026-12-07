import type { PlayRecord } from './api';

const block = (score: number) => (score >= 95 ? '🟩' : score >= 80 ? '🟦' : score >= 45 ? '🟨' : '⬜');

/** The comment a player posts: their scores, never their guesses. */
export const shareMarkdown = ({ number, play, streak }: { number: number; play: PlayRecord; streak: number }): string => {
  const head =
    play.status === 'won' ? `Unprompt #${String(number).padStart(3, '0')}: ${play.guesses.length}/5` : `Unprompt #${String(number).padStart(3, '0')}: X/5`;
  const rows = play.guesses.map((g) => `${block(g.score)} ${String(g.score).padStart(3, ' ')}%`).join('  \n');
  const hints = [play.hints.words && 'word count', play.hints.ink && 'ink structure'].filter(Boolean).join(' + ');
  return [head, '', rows, '', hints ? `Hints: ${hints}` : 'No hints', streak > 0 ? `Streak: ${streak}` : ''].filter((l, i, a) => l || a[i - 1]).join('\n');
};
