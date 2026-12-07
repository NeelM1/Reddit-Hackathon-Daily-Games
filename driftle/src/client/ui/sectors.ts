export type SectorTone = 'green' | 'yellow' | 'red';

const toSectors = (splits: readonly number[]): [number, number, number] => [
  splits[0] ?? 0,
  (splits[1] ?? 0) - (splits[0] ?? 0),
  (splits[2] ?? 0) - (splits[1] ?? 0),
];

/** Each sector vs a reference run: within 2% green, within 7% yellow, else red. */
export const sectorTones = (mine: readonly number[], ref: readonly number[] | null): SectorTone[] => {
  const m = toSectors(mine);
  if (!ref) return ['green', 'green', 'green'];
  const r = toSectors(ref);
  return m.map((v, i) => {
    const best = r[i] ?? v;
    const ratio = best > 0 ? v / best : 1;
    return ratio <= 1.02 ? 'green' : ratio <= 1.07 ? 'yellow' : 'red';
  });
};

export const sectorTimes = (splits: readonly number[]): [number, number, number] => toSectors(splits);

const EMOJI: Record<SectorTone, string> = { green: '🟩', yellow: '🟨', red: '🟥' };
export const sectorEmoji = (tones: SectorTone[]): string => tones.map((t) => EMOJI[t]).join('');

export const TONE_CLASS: Record<SectorTone, string> = {
  green: 'bg-go/90 text-ink',
  yellow: 'bg-yellow-400/90 text-ink',
  red: 'bg-rose-500/90 text-white',
};
