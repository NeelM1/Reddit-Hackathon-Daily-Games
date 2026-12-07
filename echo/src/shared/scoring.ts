/**
 * Score = accuracy (max 750) + efficiency (50 per unused ping, max 250; the first ping is free).
 * Both parts scale with accuracy, so a blind guess can't bank the efficiency bonus.
 */
export const MAX_PINGS = 5;
export const DIRECT_HIT = 18;
export const ZERO_AT = 120;
export const CLOSE_AT = 70;

export type Badge = 'DIRECT HIT' | 'CLOSE' | 'SIGNAL LOST';

export const accuracyOf = (offset: number): number => {
  if (offset <= DIRECT_HIT) return 1;
  if (offset >= ZERO_AT) return 0;
  const t = (offset - DIRECT_HIT) / (ZERO_AT - DIRECT_HIT);
  return 0.5 * (1 + Math.cos(Math.PI * t));
};

export const badgeOf = (offset: number): Badge => (offset <= DIRECT_HIT ? 'DIRECT HIT' : offset <= CLOSE_AT ? 'CLOSE' : 'SIGNAL LOST');

export interface ScoreParts {
  accuracy: number;
  accuracyPts: number;
  efficiencyPts: number;
  total: number;
  badge: Badge;
}

export const scoreOf = (offset: number, pingsUsed: number): ScoreParts => {
  const acc = accuracyOf(offset);
  const unused = Math.max(0, MAX_PINGS - Math.max(1, pingsUsed) + 1);
  const accuracyPts = Math.round(750 * acc);
  const efficiencyPts = Math.round(50 * unused * acc);
  return { accuracy: acc, accuracyPts, efficiencyPts, total: accuracyPts + efficiencyPts, badge: badgeOf(offset) };
};

export const fmtOffset = (offset: number): string => `${offset < 100 ? offset.toFixed(1) : Math.round(offset)} cm`;
