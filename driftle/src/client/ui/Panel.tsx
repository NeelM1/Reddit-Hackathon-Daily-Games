import type { MouseEvent, ReactNode } from 'react';
import { game } from '../state/game';

export const Btn = ({
  children,
  onClick,
  tone = 'ghost',
  disabled = false,
  className = '',
  title,
}: {
  children: ReactNode;
  onClick: (e: MouseEvent<HTMLButtonElement>) => void;
  tone?: 'go' | 'ghost' | 'arch';
  disabled?: boolean;
  className?: string;
  title?: string;
}) => {
  const tones = {
    go: 'bg-go text-ink hover:bg-green-400 shadow-[0_0_24px_rgb(34_197_94/0.35)]',
    arch: 'bg-arch text-ink hover:bg-cyan-300',
    ghost: 'bg-white/10 text-white hover:bg-white/15',
  };
  return (
    <button
      type="button"
      title={title}
      disabled={disabled}
      onClick={(e) => {
        game.audio.cue('ui-click');
        onClick(e);
      }}
      className={`flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 font-mono text-[13px] font-black tracking-wide transition active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-45 ${tones[tone]} ${className}`}
    >
      {children}
    </button>
  );
};

/** Translucent full-viewport scrim with a centered card. */
export const Modal = ({ children, onClose, wide = false }: { children: ReactNode; onClose?: () => void; wide?: boolean }) => (
  <div
    className="absolute inset-0 z-20 flex items-center justify-center bg-slate-950/45 p-3 backdrop-blur-[3px]"
    onPointerDown={(e) => {
      if (e.target === e.currentTarget) onClose?.();
    }}
  >
    <div
      className={`anim-pop flex max-h-full w-full flex-col overflow-hidden rounded-3xl border border-white/10 bg-[rgb(9_13_24/0.9)] shadow-2xl ${
        wide ? 'max-w-2xl' : 'max-w-md'
      }`}
    >
      {children}
    </div>
  </div>
);

export const Tabs = <T extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: ReadonlyArray<{ id: T; label: string }>;
  value: T;
  onChange: (id: T) => void;
}) => (
  <div className="flex gap-1 rounded-xl bg-white/[0.06] p-1">
    {tabs.map((t) => (
      <button
        key={t.id}
        type="button"
        onClick={() => onChange(t.id)}
        className={`flex-1 rounded-lg py-1.5 font-mono text-xs font-black tracking-wider transition ${
          value === t.id ? 'bg-white text-ink' : 'text-slate-300 hover:text-white'
        }`}
      >
        {t.label}
      </button>
    ))}
  </div>
);
