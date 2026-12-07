import { useState, type ReactNode } from 'react';
import type { TrayResult } from '../../shared/api';
import { slotLabel } from '../../shared/dates';
import { RULES, STATUS_EMOJI } from '../../shared/rules';

const RULE_ACCENT = ['#FF8C1A', '#3B82F6', '#EF4444', '#22C55E'] as const;

export const RulesList = ({ compact = false }: { compact?: boolean }) => (
  <ol className="flex flex-col gap-2.5">
    {RULES.map((r, i) => (
      <li key={r.id} className="rounded-lg border border-line bg-bezel/60 p-2.5">
        <div className="flex items-center gap-2">
          <span className="grid size-5 shrink-0 place-items-center rounded text-[11px] font-semibold text-bezel" style={{ background: RULE_ACCENT[i] }}>
            {r.id}
          </span>
          <span className="label text-[13px] text-ink">{r.title}</span>
        </div>
        <p className="mt-1.5 text-[11px] leading-snug text-ink">
          <span className="text-alert">✕</span> {r.limit}
        </p>
        <p className="mt-1 text-[11px] leading-snug text-ink-soft">
          <span className="text-inorganic">✓</span> {r.decoys}
        </p>
        {!compact && <p className="mt-1 text-[10.5px] leading-snug text-ink-faint">⌁ {r.tip}</p>}
      </li>
    ))}
  </ol>
);

export const RulesCard = () => {
  const [open, setOpen] = useState(true);
  return (
    <aside className="hidden w-[264px] shrink-0 flex-col rounded-xl border border-line bg-console lg:flex">
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex items-center justify-between px-3 py-2.5 text-left" aria-expanded={open}>
        <span className="label text-[14px] text-amber">TSA Rules</span>
        <span className="text-ink-faint">{open ? '▾' : '▸'}</span>
      </button>
      {open && (
        <div className="max-h-[calc(100vh-150px)] overflow-y-auto px-3 pb-3">
          <RulesList />
        </div>
      )}
    </aside>
  );
};

export const Modal = ({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) => (
  <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-3" onClick={onClose} role="dialog" aria-modal="true" aria-label={title}>
    <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-xl border border-line bg-console p-4 animate-rise" onClick={(e) => e.stopPropagation()}>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="label text-[16px] text-amber">{title}</h2>
        <button type="button" onClick={onClose} className="key px-3 py-1 text-[12px]">
          Close
        </button>
      </div>
      {children}
    </div>
  </div>
);

interface HudProps {
  number: number;
  date: string;
  current: number;
  results: readonly TrayResult[];
  username: string | null;
  streak: number;
  onRules: () => void;
}

export const Hud = ({ number, date, current, results, username, streak, onRules }: HudProps) => (
  <header className="flex items-center gap-2 border-b border-line bg-console px-3 py-2 sm:gap-4">
    <div className="flex items-baseline gap-2">
      <span className="font-display text-[20px] font-bold leading-none tracking-[0.12em] text-ink">
        CLEAR<span className="text-metal">ANCE</span>
      </span>
    </div>
    <div className="hidden flex-col leading-tight sm:flex">
      <span className="label text-[11px] text-ink-soft">Shift #{number}</span>
      <span className="text-[10px] text-ink-faint">{slotLabel(date)} UTC</span>
    </div>
    <ol className="mx-auto flex items-center gap-1" aria-label="Tray progress">
      {Array.from({ length: 5 }, (_, i) => {
        const r = results.find((x) => x.index === i);
        const bg = r ? (r.status === 'perfect' ? 'bg-inorganic' : r.status === 'warning' ? 'bg-amber' : 'bg-alert') : i === current ? 'bg-ink' : 'bg-line';
        return (
          <li key={i} className={`grid h-6 w-7 place-items-center rounded text-[11px] font-semibold ${bg} ${r || i === current ? 'text-bezel' : 'text-ink-faint'} ${i === current && !r ? 'ring-2 ring-metal ring-offset-1 ring-offset-console' : ''}`} title={r ? `${STATUS_EMOJI[r.status]} ${r.explanation}` : `Tray ${i + 1}`}>
            {i + 1}
          </li>
        );
      })}
    </ol>
    <button type="button" onClick={onRules} className="key px-2.5 py-1 text-[11px] lg:hidden">
      <span className="label">Rules</span>
    </button>
    <div className="flex items-center gap-1.5 text-[11px]">
      <span className="hidden max-w-[120px] truncate text-ink-soft sm:inline">{username ? `u/${username}` : 'guest'}</span>
      <span className="rounded bg-bezel px-1.5 py-0.5 text-amber" title="Shift streak">
        🔥{streak}
      </span>
    </div>
  </header>
);
