import { useMemo, useState, type MouseEvent } from 'react';
import type { PlayStatus, ShelfEntry } from '../../shared/api';
import { MAX_TRIES } from '../../shared/combo';
import { addDays, dayLabel, dayRange, EPOCH, vaultNumber, type DayKey } from '../../shared/dates';
import { formatValue, VAULT_COUNT, VAULTS } from '../../shared/vaults';
import { Artifact, Sheet } from './Chrome';

export const TrophyShelf = ({ shelf, todayKey, onClose }: { shelf: ShelfEntry[]; todayKey: DayKey; onClose: () => void }) => {
  const byVault = useMemo(() => {
    const m = new Map<number, ShelfEntry[]>();
    for (const e of shelf) m.set(e.vaultId, [...(m.get(e.vaultId) ?? []), e]);
    return m;
  }, [shelf]);
  const [sel, setSel] = useState<number>(shelf[shelf.length - 1]?.vaultId ?? 0);
  const v = VAULTS[sel]!;
  const got = byVault.get(sel);
  const first = got?.[0];
  // Vault numbers that hold this artifact, so an empty cubby says where to find it.
  // Prefer the most recent vault still in the 35-day archive; otherwise the next one to come.
  const nextNumber = (() => {
    const t = vaultNumber(todayKey);
    let n = sel + 1;
    while (n + VAULT_COUNT <= t) n += VAULT_COUNT;
    return n <= t && n >= t - 34 ? n : n <= t ? n + VAULT_COUNT : n;
  })();

  return (
    <Sheet title="TROPHY SHELF" aside={`${byVault.size}/${VAULT_COUNT} RECOVERED`} onClose={onClose}>
      <div className="well mb-2.5 flex h-[86px] items-center gap-3 rounded-[4px] px-3">
        <span className="grid size-[68px] flex-none place-items-center rounded-[3px] bg-felt">
          <Artifact vault={v} size={60} dim={!got} />
        </span>
        <span className="min-w-0">
          <span className="block truncate font-head text-[15px] font-bold text-plate">{got ? v.name : 'Not recovered'}</span>
          <span className="block font-mono text-[11px] font-bold text-brass-hi">{got ? `EST. VALUE ${formatValue(v.value)}` : `CODENAME ${v.codename}`}</span>
          <span className="mt-0.5 block truncate text-[12px] text-[#a9adb3]">
            {got && first
              ? `${v.flavor}`
              : nextNumber <= vaultNumber(todayKey)
                ? `Sits in vault #${nextNumber}. Find it in the archive.`
                : `Arrives in vault #${nextNumber}.`}
          </span>
          {got && first && (
            <span className="block font-mono text-[9.5px] tracking-wider text-[#8a8f96]">
              CRACKED {dayLabel(first.date)} IN {first.tries}/{MAX_TRIES}
              {got.length > 1 ? `, x${got.length}` : ''}
            </span>
          )}
        </span>
      </div>
      <div className="grid grid-cols-6 gap-1.5">
        {VAULTS.map((vault) => {
          const has = byVault.has(vault.id);
          const on = vault.id === sel;
          return (
            <button
              key={vault.id}
              type="button"
              onClick={() => setSel(vault.id)}
              aria-label={has ? vault.name : `Artifact ${vault.id + 1}, not recovered`}
              aria-pressed={on}
              className="relative grid aspect-square place-items-center rounded-[3px] border-[1.5px] border-ink"
              style={{
                background: has ? '#2c4a3c' : 'linear-gradient(180deg,#cfcbc3,#dcd8d0)',
                boxShadow: on ? '0 0 0 2px #C89B3C, inset 0 2px 4px rgb(0 0 0 / .4)' : 'inset 0 2px 4px rgb(0 0 0 / .3)',
              }}
            >
              {has ? (
                <Artifact vault={vault} size={40} />
              ) : (
                <span className="font-mono text-[11px] font-bold text-[#8f8a80]">{String(vault.id + 1).padStart(2, '0')}</span>
              )}
            </button>
          );
        })}
      </div>
    </Sheet>
  );
};

const STATUS_LED: Record<PlayStatus, string | undefined> = { cracked: 'locked', locked: 'cold', playing: 'hot' };

export const Archive = ({
  todayKey,
  current,
  history,
  onPick,
  onClose,
}: {
  todayKey: DayKey;
  current: DayKey;
  history: Record<DayKey, PlayStatus>;
  onPick: (d: DayKey, e: MouseEvent<HTMLButtonElement>) => void;
  onClose: () => void;
}) => {
  const from = addDays(todayKey, -34) < EPOCH ? EPOCH : addDays(todayKey, -34);
  const days = dayRange(from, todayKey).reverse();
  const cracked = Object.values(history).filter((s) => s === 'cracked').length;
  return (
    <Sheet title="ARCHIVE" aside={`${cracked} CRACKED`} onClose={onClose}>
      <p className="mb-2 text-[12.5px] leading-snug text-etch">Every past vault stays open. Archive cracks fill your shelf. Only today's vault builds your streak.</p>
      <div className="grid grid-cols-5 gap-1.5 min-[420px]:grid-cols-7">
        {days.map((d) => {
          const s = history[d];
          const on = d === current;
          return (
            <button
              key={d}
              type="button"
              onClick={(e) => onPick(d, e)}
              aria-current={on}
              aria-label={`Vault ${vaultNumber(d)}, ${dayLabel(d)}${s ? `, ${s}` : ''}`}
              className="key relative flex h-[50px] flex-col items-center justify-center gap-0.5 !rounded-[4px] px-0"
              style={on ? { borderColor: '#8e6a22', background: 'linear-gradient(180deg,#f3dfa8,#e2c37a)' } : undefined}
            >
              <span className="text-[13px] leading-none tabular-nums">#{vaultNumber(d)}</span>
              <span className="text-[8.5px] font-medium leading-none tracking-wider text-etch">{d === todayKey ? 'TODAY' : dayLabel(d)}</span>
              {s && <span className="led absolute right-1 top-1 !size-[7px]" data-s={STATUS_LED[s]} />}
            </button>
          );
        })}
      </div>
    </Sheet>
  );
};
