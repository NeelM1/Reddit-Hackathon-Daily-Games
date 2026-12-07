import { Archive as ArchiveIcon, BellPlus, MessageSquare, Trophy } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { MessageResponse, PlayRecord, Stats, StreakInfo } from '../../shared/api';
import { MAX_TRIES, type Combo } from '../../shared/combo';
import { dayLabel, msUntilNextDay, type DayKey } from '../../shared/dates';
import { crackRate, percentile } from '../../shared/service';
import { formatValue, type Vault } from '../../shared/vaults';
import { Artifact, Screws } from './Chrome';

const ICON = { size: 15, strokeWidth: 1.75 } as const;
const pad = (n: number) => String(n).padStart(2, '0');

const useCountdown = (enabled: boolean) => {
  const [ms, setMs] = useState(msUntilNextDay());
  useEffect(() => {
    if (!enabled) return;
    const t = setInterval(() => setMs(msUntilNextDay()), 1000);
    return () => clearInterval(t);
  }, [enabled]);
  const s = Math.floor(ms / 1000);
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
};

const Readout = ({ label, value }: { label: string; value: string }) => (
  <div className="flex min-w-0 flex-1 flex-col items-center gap-1">
    <span className="text-[11px] font-medium text-etch">{label}</span>
    <span className="well w-full rounded-[3px] py-1 text-center font-mono text-[17px] font-bold tabular-nums text-plate">{value}</span>
  </div>
);

interface Props {
  date: DayKey;
  todayKey: DayKey;
  number: number;
  vault: Vault;
  play: PlayRecord;
  combo: Combo | null;
  stats: Stats;
  streak: StreakInfo;
  flair: string | null;
  onShare: () => Promise<MessageResponse>;
  onSubscribe: () => Promise<MessageResponse>;
  onShelf: () => void;
  onArchive: () => void;
}

export const EndCard = ({ date, todayKey, number, vault, play, combo, stats, streak, flair, onShare, onSubscribe, onShelf, onArchive }: Props) => {
  const cracked = play.status === 'cracked';
  const isToday = date === todayKey;
  const countdown = useCountdown(isToday);
  const pct = percentile(stats, play);
  const rate = crackRate(stats);
  const [note, setNote] = useState<string | null>(null);
  const [shared, setShared] = useState(play.shared);
  const [busy, setBusy] = useState<'share' | 'sub' | null>(null);
  const [subbed, setSubbed] = useState(false);

  const run = async (k: 'share' | 'sub') => {
    setBusy(k);
    const m = k === 'share' ? await onShare() : await onSubscribe();
    setBusy(null);
    setNote(m.message);
    // A failed call must leave the button live, not claim success.
    if (!m.ok) return;
    if (k === 'share') setShared(true);
    else setSubbed(true);
  };

  return (
    <div className="alu card-up relative mx-auto flex w-full max-w-[380px] flex-col gap-2.5 rounded-[6px] border-[1.5px] border-ink px-4 pb-3.5 pt-4 shadow-[0_18px_40px_rgb(0_0_0/0.45)]">
      <Screws />
      <div className="flex items-baseline justify-between px-1">
        <h2 className="font-head text-[19px] font-bold leading-none">{cracked ? `Vault #${number} is open` : `Vault #${number} held`}</h2>
        <span className="dymo" data-tilt="r">{dayLabel(date)}</span>
      </div>

      {cracked ? (
        <div className="flex gap-3">
          <div className="relative grid size-[112px] flex-none place-items-center rounded-[4px] border-[1.5px] border-ink bg-felt shadow-[inset_0_3px_8px_rgb(0_0_0/0.55)]">
            <Artifact vault={vault} size={96} />
            <span className="stamp absolute -bottom-2 -right-3 bg-[#eef5ee] text-[14px] text-[#1d6e45]" style={{ ['--rot' as string]: '-9deg' }}>
              CRACKED
            </span>
          </div>
          <div className="flex min-w-0 flex-col justify-center gap-1.5">
            <p className="font-head text-[19px] font-bold leading-[1.1]">{vault.name}</p>
            <span
              className="relative self-start rounded-[2px] border-[1.5px] border-ink bg-tag py-0.5 pl-4 pr-2 font-mono text-[11.5px] font-bold"
              style={{ clipPath: 'polygon(9px 0, 100% 0, 100% 100%, 9px 100%, 0 50%)' }}
            >
              <span className="absolute left-[7px] top-1/2 size-[5px] -translate-y-1/2 rounded-full border border-ink bg-plate" />
              EST. VALUE {formatValue(vault.value)}
            </span>
            <p className="text-[12.5px] leading-snug text-etch">{vault.flavor}</p>
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-3">
          <div className="relative grid size-[84px] flex-none place-items-center rounded-[4px] border-[1.5px] border-ink bg-bezel shadow-[inset_0_3px_8px_rgb(0_0_0/0.55)]">
            <Artifact vault={vault} size={66} dim />
            <span className="stamp absolute -bottom-2 -right-2 bg-[#f6ebe7] text-[13px] text-[#8a2e22]" style={{ ['--rot' as string]: '8deg' }}>
              SEALED
            </span>
          </div>
          <div className="min-w-0">
            <p className="text-[12px] font-medium text-etch">The combination was</p>
            <div className="mt-1 flex gap-1.5">
              {(combo ?? [0, 0, 0]).map((n, i) => (
                <span key={i} className="well rounded-[3px] px-2 py-0.5 font-mono text-[22px] font-bold tabular-nums text-plate">
                  {pad(n)}
                </span>
              ))}
            </div>
            <p className="mt-1 text-[12px] leading-snug text-etch">Codename {vault.codename} stays inside. A fresh lock opens every day.</p>
          </div>
        </div>
      )}

      <div className="flex gap-2">
        <Readout label="Tries" value={cracked ? `${play.attempts.length}/${MAX_TRIES}` : `X/${MAX_TRIES}`} />
        <Readout label={pct === null ? 'Crack rate' : 'You beat'} value={pct === null ? (rate === null ? '--' : `${rate}%`) : `${pct}%`} />
        <Readout label="Streak" value={String(streak.current)} />
      </div>

      {flair && <p className="text-center text-[12px] text-etch">Your flair is now {flair.replace(/\p{Extended_Pictographic}️?/gu, '').replace(/\s+/g, ' ').trim()}</p>}

      <button type="button" onClick={() => void run('share')} disabled={busy !== null || shared} className="key key-brass flex h-[42px] items-center justify-center gap-2 text-[13px] tracking-[0.1em]">
        <MessageSquare {...ICON} />
        {shared ? 'POSTED TO COMMENTS' : busy === 'share' ? 'POSTING' : 'SHARE TO COMMENTS'}
      </button>
      <div className="flex gap-2">
        <button type="button" onClick={() => void run('sub')} disabled={busy !== null || subbed} className="key flex h-[38px] flex-1 items-center justify-center gap-1.5 text-[11.5px] tracking-[0.08em]">
          <BellPlus {...ICON} />
          {subbed ? 'SUBSCRIBED' : 'SUBSCRIBE'}
        </button>
        <button type="button" onClick={onShelf} className="key flex h-[38px] flex-1 items-center justify-center gap-1.5 text-[11.5px] tracking-[0.08em]">
          <Trophy {...ICON} />
          SHELF
        </button>
        <button type="button" onClick={onArchive} className="key flex h-[38px] w-[44px] flex-none items-center justify-center" aria-label="Archive">
          <ArchiveIcon {...ICON} />
        </button>
      </div>

      <p className="min-h-[14px] text-center text-[12px] tabular-nums text-etch" aria-live="polite">
        {note ?? (isToday ? `Next vault in ${countdown}` : `This is an archive vault. Today's is #${number + Math.round((Date.parse(todayKey) - Date.parse(date)) / 86_400_000)}`)}
      </p>
    </div>
  );
};
