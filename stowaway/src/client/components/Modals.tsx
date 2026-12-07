import { useEffect, type ReactNode } from 'react';
import { Shuffle, X } from 'lucide-react';
import { addSlots, currentSlot, EPOCH, puzzleNumber, slotLabel, type SlotKey } from '../../shared/engine/dates';
import type { PackItem } from '../../shared/items';
import { SHAPES, TONES } from '../../shared/items';
import { Piece } from './Piece';

const Modal = ({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) => {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div
      className="fixed inset-0 z-[60] grid place-items-center bg-ink/35 p-4 backdrop-blur-[2px]"
      onPointerDown={(e) => e.target === e.currentTarget && onClose()}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="relative max-h-[88vh] w-full max-w-[460px] animate-rise overflow-y-auto rounded-[24px] bg-cream p-6 shadow-2xl">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute right-4 top-4 grid size-8 place-items-center rounded-full text-ink-soft hover:bg-panel hover:text-ink"
        >
          <X size={18} />
        </button>
        <h2 className="mb-4 font-serif text-[26px] font-semibold leading-tight">{title}</h2>
        {children}
      </div>
    </div>
  );
};

const demo = (id: string, name: string, icon: string, color: string, shape: PackItem['shape']): PackItem => ({
  id,
  name,
  category: 'Travel & Luggage',
  icon: `openmoji:${icon}`,
  color,
  shape,
});

export const HowToPlay = ({ onClose }: { onClose: () => void }) => (
  <Modal title="How to pack" onClose={onClose}>
    <div className="mb-5 flex items-end justify-center gap-4 rounded-2xl bg-panel px-4 py-5">
      <Piece item={demo('d1', 'Boots', 'womans-boot', TONES.clay, SHAPES.L_TET)} rot={0} cell={34} gap={4} />
      <Piece item={demo('d2', 'Umbrella', 'closed-umbrella', TONES.terracotta, SHAPES.I3_V)} rot={0} cell={34} gap={4} />
      <Piece item={demo('d3', 'Compass', 'compass', TONES.ochre, SHAPES.MONO)} rot={0} cell={34} gap={4} />
    </div>
    <ol className="flex flex-col gap-3 text-[15px] leading-snug text-ink-soft">
      <li>
        <strong className="text-ink">Fit every item into the 5×5 case.</strong> Drag them in, or tap an item and then tap a spot.
      </li>
      <li>
        <strong className="text-ink">Rotate</strong> with <kbd className="rounded border px-1 font-mono text-[12px]">R</kbd>,
        a right-click, or the ↻ Rotate button.
      </li>
      <li>
        <strong className="text-ink">Follow every rule.</strong> Each rule ticks green when it holds and turns red when it
        breaks. Tap <span className="font-mono">?</span> next to a rule for the exact geometry.
      </li>
      <li>
        <strong className="text-ink">Touching means sharing a side.</strong> Corners meeting diagonally never count.
      </li>
      <li>
        <strong className="text-ink">You only get one PACK per case,</strong> so double-check before you commit. A new
        case arrives every 12 hours, at 00:00 and 12:00 UTC.
      </li>
    </ol>
    <button
      type="button"
      onClick={onClose}
      className="mt-6 h-12 w-full rounded-2xl bg-forest font-mono text-[14px] tracking-[0.25em] text-cream hover:brightness-110"
    >
      START PACKING
    </button>
  </Modal>
);

export const Archive = ({ onPick, onClose }: { onPick: (date: SlotKey) => void; onClose: () => void }) => {
  const today = currentSlot();
  const days: SlotKey[] = [];
  for (let d = addSlots(today, -1); d >= EPOCH && days.length < 60; d = addSlots(d, -1)) days.push(d);
  const random = () => {
    const pick = days[Math.floor(Math.random() * days.length)];
    if (pick) onPick(pick);
  };
  return (
    <Modal title="Archive & practice" onClose={onClose}>
      <p className="mb-4 text-[14px] text-ink-soft">
        Replay any past case. Practice packs don&rsquo;t touch your streak, and you can retry as often as you like.
      </p>
      <button
        type="button"
        onClick={random}
        disabled={!days.length}
        className="mb-4 flex h-11 w-full items-center justify-center gap-2 rounded-2xl bg-ink font-mono text-[13px] tracking-[0.2em] text-cream hover:bg-ink/90"
      >
        <Shuffle size={15} /> RANDOM CASE
      </button>
      <ul className="grid grid-cols-3 gap-2">
        {days.map((d) => (
          <li key={d}>
            <button
              type="button"
              onClick={() => onPick(d)}
              className="flex w-full flex-col items-center rounded-xl bg-panel px-2 py-2.5 transition-colors hover:bg-slot"
            >
              <span className="font-serif text-[18px] font-semibold">#{puzzleNumber(d)}</span>
              <span className="font-mono text-[10px] text-ink-faint">{slotLabel(d)}</span>
            </button>
          </li>
        ))}
      </ul>
      {!days.length && <p className="text-center text-[14px] text-ink-faint">No past cases yet. Come back tomorrow.</p>}
    </Modal>
  );
};
