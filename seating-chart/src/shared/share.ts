import { BADGE_LABEL, fmtTime, type SolveRecord } from './api';
import { plainRule } from './rules';
import type { Venue } from './puzzle';

export const shareMarkdown = (venue: Venue, day: number, record: SolveRecord, streak: number, percentile: number): string => {
  const n = venue.guests.length;
  const swapsBar = Array.from({ length: Math.max(record.swaps, venue.par) }, (_, i) =>
    i < record.swaps ? (i < venue.par ? '🟩' : '🟨') : '⬜',
  ).join('');
  return [
    `**Seating Chart · Day ${day} · ${venue.title}**`,
    '',
    `${BADGE_LABEL[record.result]}: ${n}/${n} passengers seated in **${record.swaps} swaps** (par ${venue.par}) · ${fmtTime(record.ms)}`,
    '',
    swapsBar,
    '',
    `Better than ${percentile}% of hosts${streak > 1 ? ` · ${streak}-day streak` : ''}`,
  ].join('\n');
};

export const textFallback = (venue: Venue, day: number): string => {
  const names = venue.guests.map((g) => g.name);
  return [
    `**Seating Chart, Day ${day}: ${venue.code} ${venue.title}**`,
    '',
    `Seat ${venue.guests.length} picky passengers so every one of them is happy. Fewest swaps wins (par ${venue.par}).`,
    '',
    ...venue.guests.flatMap((g) => g.rules.map((r) => `- ${plainRule(g.name, r, names)}`)),
    '',
    'Open this post on new Reddit or in the Reddit app to play. A new venue opens every day at 00:00 UTC.',
  ].join('\n');
};
