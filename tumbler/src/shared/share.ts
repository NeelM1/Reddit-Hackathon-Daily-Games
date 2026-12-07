import type { PlayRecord } from './api';
import { MAX_TRIES, type PinReading } from './combo';
import type { Vault } from './vaults';
import { formatValue } from './vaults';

const SQUARE: Record<PinReading['status'], string> = { locked: '🟩', hot: '🟧', warm: '🟨', cold: '⬜' };
const ARROW = (p: PinReading) => (p.dir > 0 ? '⬆️' : p.dir < 0 ? '⬇️' : '✅');

/** One line per try, no numbers: safe to post without spoiling the combination. */
export const shareGrid = (play: PlayRecord): string =>
  play.attempts.map((a) => a.pins.map((p) => `${SQUARE[p.status]}${p.status === 'locked' ? '' : ARROW(p)}`).join(' ')).join('\n\n');

export const shareMarkdown = (o: { number: number; play: PlayRecord; vault: Vault; streak: number }): string => {
  const cracked = o.play.status === 'cracked';
  const head = cracked
    ? `**Tumbler Vault #${o.number}: cracked in ${o.play.attempts.length}/${MAX_TRIES}** 🔓`
    : `**Tumbler Vault #${o.number}: still locked (X/${MAX_TRIES})** 🔒`;
  const loot = cracked ? `Recovered: *${o.vault.name}* (est. ${formatValue(o.vault.value)})` : 'The vault keeps its secrets today.';
  return [head, '', shareGrid(o.play), '', loot, '', `🔥 Streak: ${o.streak}`].join('\n');
};
