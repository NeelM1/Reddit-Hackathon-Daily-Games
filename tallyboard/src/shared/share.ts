import type { PlayRecord } from './api';
import { TIERS, type Tier } from './puzzle';
import type { Step } from './solver';

/** How a sign is written on the board (a proper minus, not a hyphen). */
export const glyph = (op: Step['op']) => (op === '-' ? '−' : op);

export const stepText = (s: Step) => `${s.a} ${glyph(s.op)} ${s.b} = ${s.r}`;

export const clockText = (ms: number) => {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** Comment posted to the day's thread. Workings sit behind spoiler tags. */
export const shareMarkdown = (o: { number: number; tier: Tier; target: number; play: PlayRecord; streak: number }) => {
  const { play } = o;
  const head =
    play.distance === 0
      ? `**Tallyboard #${o.number}: dead on ${o.target}** in ${clockText(play.ms)} for 10 points`
      : `**Tallyboard #${o.number}: declared ${play.distance} away** for ${play.points} points`;
  const lines = play.steps.length ? play.steps.map((s) => `>!${stepText(s)}!<`) : [`>!Just the ${play.declared} tile!<`];
  return [head, '', `${TIERS[o.tier].name} board, ${play.steps.length} step${play.steps.length === 1 ? '' : 's'}, ${o.streak} day streak.`, '', ...lines.flatMap((l) => [l, ''])].join('\n').trim();
};
