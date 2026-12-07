const TONES = [
  'bg-gradient-to-b from-yellow-300 to-amber-500 text-amber-950',
  'bg-gradient-to-b from-slate-100 to-slate-400 text-slate-800',
  'bg-gradient-to-b from-orange-300 to-orange-600 text-orange-950',
];

/** Gold / silver / bronze rank chip (plain number past the podium). */
export const RankBadge = ({ rank, className = '' }: { rank: number; className?: string }) => {
  const tone = TONES[rank - 1];
  return (
    <span
      className={`tabular inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full px-1.5 font-mono text-[11px] font-extrabold ${
        tone ?? 'bg-white/10 text-slate-300'
      } ${className}`}
    >
      {rank}
    </span>
  );
};
