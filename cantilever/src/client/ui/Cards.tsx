import { useEffect, useRef, useState, type ReactNode } from 'react';
import { BellPlus, Eye, EyeOff, FolderOpen, MessageSquare, X } from 'lucide-react';
import type { ArchiveEntry, LockResponse, RecordInfo, StreakInfo } from '../../shared/api';
import { BLUEPRINTS, type Blueprint } from '../../shared/blueprints';
import { shortDate, type DayKey } from '../../shared/dates';
import { Cell, ShapeIcon, recordHolder } from './bits';

const SW = 1.75;

/* ───────── start ───────── */

export const StartCard = ({
  bp,
  day,
  date,
  record,
  best,
  onPlay,
  onArchive,
  compact = false,
}: {
  bp: Blueprint;
  day: number;
  date: DayKey;
  record: RecordInfo | null;
  best: number | null;
  onPlay: (e: React.MouseEvent<HTMLButtonElement>) => void;
  onArchive: (e: React.MouseEvent<HTMLButtonElement>) => void;
  compact?: boolean;
}) => (
  <div className="titleblock sheet-up w-full max-w-[340px]">
    <div className="px-4 pb-3 pt-3">
      <div className="flex items-baseline justify-between gap-2">
        <h1 className="text-[30px] font-bold leading-none tracking-[0.06em]">CANTILEVER</h1>
        <span className="num text-[10px] text-ink-faint">{shortDate(date)}</span>
      </div>
      <div className="num mt-2 text-[12px] font-semibold">
        DAY {day} // {bp.name.toUpperCase()}
      </div>
      <p className="mt-2 text-[15px] leading-snug">Stack 7 blocks. Survive 3 seconds. Beat the record.</p>
      {!compact && <p className="mt-1 text-[13px] leading-snug text-ink-soft">{bp.brief}</p>}
    </div>
    <div className="tb-grid grid-cols-2 border-t-[1.5px] border-ink">
      <Cell label="record">
        <span className="num">{record ? `${record.height.toFixed(1)}m` : '--'}</span>
        <span className="block truncate text-[11px] font-medium text-ink-soft">by {recordHolder(record?.username ?? null)}</span>
      </Cell>
      <Cell label={best !== null ? 'your best' : 'par'}>
        <span className="num">{(best ?? bp.par).toFixed(1)}m</span>
        <span className="flex gap-[1px] pt-[2px]">
          {bp.queue.map((q, i) => (
            <ShapeIcon key={i} s={q.s} m={q.m} size={14} />
          ))}
        </span>
      </Cell>
    </div>
    <div className="flex items-center gap-2 border-t-[1.5px] border-ink p-3">
      <button type="button" className="btn btn-terra h-[48px] flex-1 text-[17px] tracking-[0.04em]" onClick={onPlay} autoFocus>
        {best !== null ? 'Retry for higher' : 'Play'}
      </button>
      <button type="button" className="btn h-[48px] !px-3" onClick={(e) => onArchive(e)} aria-label="Archive">
        <FolderOpen size={18} strokeWidth={SW} />
      </button>
    </div>
  </div>
);

/* ───────── fail ───────── */

export const FailSlip = ({ reason, attempts, onRetry, onShowEnd }: { reason: string; attempts: number; onRetry: () => void; onShowEnd: (() => void) | null }) => (
  <div className="slip sheet-up mx-4 w-full max-w-[300px] px-4 pb-3 pt-4 text-center">
    <div className="text-[18px] font-bold">Collapsed</div>
    <p className="mt-1 text-[14px] text-ink-soft">{reason}.</p>
    <p className="num mt-1 text-[11px] text-ink-faint">attempt {attempts}</p>
    <div className="mt-3 flex gap-2">
      <button type="button" className="btn btn-terra flex-1" onClick={onRetry} autoFocus>
        Retry
      </button>
      {onShowEnd && (
        <button type="button" className="btn flex-1" onClick={onShowEnd}>
          My best
        </button>
      )}
    </div>
  </div>
);

/* ───────── end ───────── */

export interface EndData {
  height: number;
  res: Pick<LockResponse, 'best' | 'isBest' | 'isRecord' | 'rank' | 'players' | 'percentile' | 'record' | 'attempts' | 'saved' | 'flair'> & { streak: StreakInfo };
  fresh: boolean;
}

const tierOf = (flair: string | null): string | null => (flair ? flair.replace(/^\P{L}+/u, '').replace(/\s[\d.]+m$/, '') : null);

export const EndCard = ({
  bp,
  day,
  data,
  par,
  silhouette,
  loggedIn,
  shared,
  onToggleSilhouette,
  onRetry,
  onShare,
  onSubscribe,
  onArchive,
  onHeight,
}: {
  bp: Blueprint;
  day: number;
  data: EndData;
  par: number;
  silhouette: boolean;
  loggedIn: boolean;
  shared: boolean;
  onToggleSilhouette: () => void;
  onRetry: () => void;
  onShare: (e: MouseEvent) => void;
  onSubscribe: (e: MouseEvent) => void;
  onArchive: () => void;
  onHeight: (px: number) => void;
}) => {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => onHeight(el.getBoundingClientRect().height + 8));
    ro.observe(el);
    onHeight(el.getBoundingClientRect().height + 8);
    return () => {
      ro.disconnect();
      onHeight(0);
    };
  }, [onHeight]);

  const { res, height } = data;
  const rec = res.record;
  const beatPar = res.best >= par;
  const holder = res.saved && (res.isRecord || (rec.username !== null && res.rank === 0 && res.best >= rec.height));
  const gap = Math.max(0, rec.height - res.best);
  const stamp = holder ? 'Daily record' : beatPar ? 'Approved' : 'Load tested';
  const stampColor = holder ? 'var(--color-brass)' : beatPar ? 'var(--color-sage)' : 'var(--color-slate)';
  const tier = tierOf(res.flair);

  const rank: ReactNode = !res.saved ? (
    <span className="text-[13px]">Log in</span>
  ) : res.percentile === null ? (
    <span className="text-[13px]">First up</span>
  ) : (
    <span>
      <span className="num">{res.percentile}%</span>
      <span className="block truncate text-[11px] font-medium text-ink-soft">beaten</span>
    </span>
  );

  return (
    <div ref={ref} className="titleblock sheet-up absolute inset-x-2 bottom-2 z-20 mx-auto max-w-[640px]">
      <div className="flex items-center justify-between border-b-[1.5px] border-ink px-3 py-[6px]">
        <span className="num truncate text-[11px] font-semibold">
          CANTILEVER / DAY {day} // {bp.name.toUpperCase()}
        </span>
        <button type="button" className="btn btn-flat !min-h-[28px] !min-w-[28px] !px-0" onClick={onArchive} aria-label="Archive">
          <FolderOpen size={16} strokeWidth={SW} />
        </button>
      </div>
      <div className="flex items-center gap-3 px-3 py-[6px]">
        <div className="min-w-0">
          <span className="tb-label">{data.fresh ? 'final height' : 'best today'}</span>
          <div className="num text-[36px] font-semibold leading-[1]">
            {height.toFixed(1)}
            <span className="text-[20px]">m</span>
          </div>
          <div className="num mt-[2px] text-[11px] text-ink-soft">
            {data.fresh && !res.isBest ? `best today ${res.best.toFixed(1)}m` : `par ${par.toFixed(1)}m`}
            {tier ? `, flair: ${tier}` : ''}
          </div>
        </div>
        <div className="ml-auto pr-1" style={{ color: stampColor }}>
          <span className="stamp" key={stamp}>
            {stamp}
          </span>
        </div>
      </div>
      <div className="tb-grid grid-cols-4 border-t-[1.5px] border-ink">
        <Cell label="record">
          {res.isRecord && res.saved ? (
            <span className="text-[13px]">Yours</span>
          ) : (
            <span>
              <span className="num">{rec.height.toFixed(1)}m</span>
              <span className="block truncate text-[11px] font-medium text-ink-soft">{gap > 0 ? `${gap.toFixed(1)}m to go` : 'beaten'}</span>
            </span>
          )}
        </Cell>
        <Cell label="community">{rank}</Cell>
        <Cell label="streak">
          {res.saved ? (
            <span>
              <span className="num">{res.streak.current}</span>
              <span className="block text-[11px] font-medium text-ink-soft">day{res.streak.current === 1 ? '' : 's'}</span>
            </span>
          ) : (
            <span className="num">--</span>
          )}
        </Cell>
        <Cell label="tries">
          <span className="num">{res.attempts}</span>
        </Cell>
      </div>
      <div className="grid grid-cols-2 gap-2 border-t-[1.5px] border-ink p-2 min-[600px]:grid-cols-4">
        <button type="button" className="btn btn-terra" onClick={onRetry} autoFocus>
          Retry for higher
        </button>
        <button type="button" className="btn" onClick={onToggleSilhouette} aria-pressed={silhouette}>
          {silhouette ? <EyeOff size={17} strokeWidth={SW} /> : <Eye size={17} strokeWidth={SW} />}
          {silhouette ? 'Hide #1' : 'Show #1'}
        </button>
        <button type="button" className="btn" onClick={(e) => onShare(e.nativeEvent)} disabled={!loggedIn || shared || !res.saved}>
          <MessageSquare size={17} strokeWidth={SW} />
          {shared ? 'Posted' : 'Share'}
        </button>
        <button type="button" className="btn btn-slate" onClick={(e) => onSubscribe(e.nativeEvent)} disabled={!loggedIn}>
          <BellPlus size={17} strokeWidth={SW} />
          Subscribe
        </button>
      </div>
    </div>
  );
};

/* ───────── archive ───────── */

export const ArchiveDrawer = ({
  days,
  current,
  onPick,
  onClose,
}: {
  days: ArchiveEntry[] | null;
  current: DayKey;
  onPick: (d: DayKey) => void;
  onClose: () => void;
}) => (
  <div className="absolute inset-0 z-40 flex items-end justify-center bg-[rgba(244,241,234,0.7)]" onClick={onClose}>
    <div className="titleblock sheet-up m-2 flex max-h-[min(78%,520px)] w-full max-w-[420px] flex-col" onClick={(e) => e.stopPropagation()}>
      <div className="flex items-center justify-between border-b-[1.5px] border-ink py-1 pl-3 pr-1">
        <span className="text-[15px] font-semibold">Drawing archive</span>
        <button type="button" className="btn btn-flat !px-0" onClick={onClose} aria-label="Close archive">
          <X size={18} strokeWidth={SW} />
        </button>
      </div>
      <ul className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {!days && <li className="px-3 py-4 text-[13px] text-ink-soft">Fetching drawings…</li>}
        {days?.map((d) => {
          const b = BLUEPRINTS[d.bp]!;
          const on = d.date === current;
          return (
            <li key={d.date} className="border-b border-rule last:border-b-0">
              <button
                type="button"
                className={`flex min-h-[48px] w-full items-center gap-3 px-3 text-left ${on ? 'bg-[rgba(201,162,39,0.18)]' : 'active:bg-[rgba(30,30,30,0.05)]'}`}
                onClick={() => onPick(d.date)}
              >
                <span className="num w-[52px] shrink-0 text-[11px] text-ink-faint">Day {d.day}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-semibold">
                    {String(b.no).padStart(2, '0')} // {b.name}
                  </span>
                  <span className="num block text-[10px] text-ink-faint">{shortDate(d.date)}</span>
                </span>
                <span className="num shrink-0 text-[13px] font-semibold">{d.best !== null ? `${d.best.toFixed(1)}m` : <span className="text-ink-faint">--</span>}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  </div>
);

/* ───────── toast ───────── */

export const useToast = () => {
  const [msg, setMsg] = useState<string | null>(null);
  const t = useRef<number>(0);
  const show = (m: string) => {
    setMsg(m);
    window.clearTimeout(t.current);
    t.current = window.setTimeout(() => setMsg(null), 2600);
  };
  const node = msg ? (
    <div className="pointer-events-none absolute inset-x-0 top-3 z-50 flex justify-center px-4" role="status">
      <div className="slip sheet-up px-4 py-2 text-[14px] font-medium">{msg}</div>
    </div>
  ) : null;
  return { show, node };
};
