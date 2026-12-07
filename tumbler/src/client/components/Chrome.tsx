import { ChevronDown, Trophy, Volume2, VolumeX, X } from 'lucide-react';
import type { ReactNode } from 'react';
import type { Attempt } from '../../shared/combo';
import { MAX_TRIES } from '../../shared/combo';
import { artSvg, type Vault } from '../../shared/vaults';

const ICON = { size: 16, strokeWidth: 1.75 } as const;

export const Artifact = ({ vault, size, dim }: { vault: Vault; size: number; dim?: boolean }) => (
  <span
    aria-hidden="true"
    className="block flex-none [&>svg]:h-full [&>svg]:w-full"
    style={{ width: size, height: size, filter: dim ? 'brightness(0) opacity(.22)' : undefined }}
    dangerouslySetInnerHTML={{ __html: artSvg(vault) }}
  />
);

export const Screws = () => (
  <>
    <span className="screw left-1.5 top-1.5" />
    <span className="screw right-1.5 top-1.5" />
    <span className="screw bottom-1.5 left-1.5" />
    <span className="screw bottom-1.5 right-1.5" />
  </>
);

interface HudProps {
  number: number;
  attempts: readonly Attempt[];
  cracked: boolean;
  muted: boolean;
  onArchive: () => void;
  onShelf: () => void;
  onMute: () => void;
}

export const Hud = ({ number, attempts, cracked, muted, onArchive, onShelf, onMute }: HudProps) => {
  const used = attempts.length;
  const showing = Math.min(MAX_TRIES, cracked ? used : used + 1);
  return (
    <header className="relative z-10 flex h-[44px] flex-none items-center gap-2 border-b-[1.5px] border-ink px-3 min-[560px]:px-6">
      <button type="button" onClick={onArchive} className="flex items-center gap-1 rounded-[3px] py-1 pr-1" aria-label={`Vault ${number}. Open archive`}>
        <span className="font-head text-[15px] font-bold tracking-[0.06em]">VAULT #{number}</span>
        <ChevronDown size={14} strokeWidth={1.75} className="text-etch" />
      </button>
      <div className="mx-auto flex items-center gap-2" aria-label={`Try ${showing} of ${MAX_TRIES}`}>
        <span className="font-mono text-[12px] font-bold tabular-nums">
          TRY {showing}/{MAX_TRIES}
        </span>
        <span className="flex gap-[3px]">
          {Array.from({ length: MAX_TRIES }, (_, i) => {
            const a = attempts[i];
            const win = a && a.pins.every((p) => p.status === 'locked');
            return (
              <span
                key={i}
                className="size-[7px] rounded-full border-[1.5px] border-ink"
                style={{ background: win ? '#248F59' : a ? '#1C1E21' : i === used ? '#C89B3C' : 'transparent' }}
              />
            );
          })}
        </span>
      </div>
      <button type="button" className="iconkey" onClick={onShelf} aria-label="Trophy shelf">
        <Trophy {...ICON} />
      </button>
      <button type="button" className="iconkey" onClick={onMute} aria-label={muted ? 'Unmute' : 'Mute'} aria-pressed={muted}>
        {muted ? <VolumeX {...ICON} /> : <Volume2 {...ICON} />}
      </button>
    </header>
  );
};

/* ───────── control bar ───────── */

const Lever = ({ pulled }: { pulled: boolean }) => (
  <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true" className="flex-none">
    <rect x="3" y="17" width="20" height="6" rx="2" fill="#C89B3C" stroke="#E2B54A" strokeWidth="1" />
    <g style={{ transformOrigin: '13px 20px', transform: `rotate(${pulled ? 62 : -28}deg)`, transition: 'transform 220ms cubic-bezier(.5,0,.3,1.4)' }}>
      <rect x="11.5" y="5" width="3" height="15" fill="#E8E5DF" />
      <circle cx="13" cy="5" r="4" fill="#E2B54A" stroke="#1C1E21" strokeWidth="1.2" />
    </g>
  </svg>
);

interface ControlsProps {
  mode: 'set' | 'crack';
  active: number | null;
  busy: boolean;
  disabled: boolean;
  pulled: boolean;
  onNudge: (n: number) => void;
  onPrimary: () => void;
}

export const Controls = ({ mode, active, busy, disabled, pulled, onNudge, onPrimary }: ControlsProps) => {
  const nudge = (n: number, label: string) => (
    <button type="button" className="key h-[42px] w-[46px] flex-none text-[14px]" disabled={disabled} onClick={() => onNudge(n)} aria-label={label}>
      {n > 0 ? `+${n}` : n}
    </button>
  );
  return (
    <div className="relative z-10 h-[56px] flex-none border-t-[1.5px] border-ink px-3 pt-[6px]">
      <div className="mx-auto flex w-full max-w-[460px] items-start gap-1.5">
      {nudge(-5, 'Minus five')}
      {nudge(-1, 'Minus one')}
      <button
        type="button"
        onClick={onPrimary}
        disabled={disabled || busy}
        data-down={pulled}
        className={`key flex h-[42px] min-w-0 flex-1 items-center justify-center gap-2 text-[14px] tracking-[0.12em] ${mode === 'crack' ? 'key-dark' : 'key-brass'}`}
      >
        {mode === 'crack' ? (
          <>
            <Lever pulled={pulled} />
            <span>CRACK</span>
          </>
        ) : (
          <span>SET PIN {active !== null ? active + 1 : ''}</span>
        )}
      </button>
      {nudge(1, 'Plus one')}
      {nudge(5, 'Plus five')}
      </div>
    </div>
  );
};

/* ───────── bottom sheet ───────── */

export const Sheet = ({ title, aside, onClose, children }: { title: string; aside?: ReactNode; onClose: () => void; children: ReactNode }) => (
  <div className="fixed inset-0 z-50 flex flex-col justify-end" role="dialog" aria-label={title}>
    <button type="button" className="fade-in absolute inset-0 bg-[#141517]/60" aria-label="Close" onClick={onClose} />
    <div className="alu sheet-up relative max-h-[94%] rounded-t-[10px] border-t-[1.5px] border-ink px-3 pb-3 pt-2 shadow-[0_-8px_24px_rgb(0_0_0/0.35)]">
      <div className="mx-auto mb-2 h-[4px] w-10 rounded-full bg-[#a39e94]" />
      <div className="mb-2 flex items-center gap-2">
        <h2 className="font-head text-[15px] font-bold tracking-[0.08em]">{title}</h2>
        <span className="engrave text-[10px]">{aside}</span>
        <button type="button" className="iconkey ml-auto" onClick={onClose} aria-label="Close">
          <X size={16} strokeWidth={1.75} />
        </button>
      </div>
      {children}
    </div>
  </div>
);
