import { useEffect, useState } from 'react';
import { Archive, ChevronDown, ChevronUp, MessageSquare, Radar, Rss, X } from 'lucide-react';
import type { DayResponse } from '../../shared/api';
import { msOf, shortDate } from '../../shared/dates';
import { ROOMS, type Room } from '../../shared/rooms';
import { fmtOffset, MAX_PINGS, type Badge } from '../../shared/scoring';
import type { Result } from '../App';

const ICON = { size: 14, strokeWidth: 1.75 } as const;

const BADGE_CLS: Record<Badge, string> = {
  'DIRECT HIT': 'border-amber text-amber',
  CLOSE: 'border-ice text-ice',
  'SIGNAL LOST': 'border-edge-hi text-ink-faint',
};

const useCountdown = () => {
  const calc = () => {
    const now = Date.now();
    const next = msOf(new Date(now).toISOString().slice(0, 10)) + 86_400_000;
    const s = Math.max(0, Math.floor((next - now) / 1000));
    return `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  };
  const [t, setT] = useState(calc);
  useEffect(() => {
    const id = window.setInterval(() => setT(calc()), 1000);
    return () => window.clearInterval(id);
  }, []);
  return t;
};

/* ───────── Start overlay ───────── */

export const StartOverlay = ({ day, room, result, onPlay, onArchive }: { day: DayResponse; room: Room; result: Result | null; onPlay: () => void; onArchive: () => void }) => {
  const isToday = day.date === day.today;
  return (
    <div className="absolute inset-0 flex animate-fade-in flex-col items-center justify-center gap-4 px-6 text-center">
      <div className="flex flex-col items-center gap-2">
        <h1 className="pl-[0.42em] font-display text-[56px] leading-none font-bold tracking-[0.42em] text-ice">ECHO</h1>
        <p className="lbl text-ink-soft">
          DAY {String(day.day).padStart(2, '0')} <span className="text-ink-faint">//</span> {room.name.toUpperCase()}
        </p>
        <p className="lbl text-ink-faint">
          {shortDate(day.date)}
          {!isToday && ' · ARCHIVE'}
        </p>
      </div>
      <p className="max-w-[300px] font-display text-[15px] leading-snug text-ink">5 LiDAR pings. Map the dark room. Find what's standing in it.</p>
      <button type="button" onClick={onPlay} className="key lbl h-[46px] min-w-[180px] border-ice bg-ice px-8 text-[13px] font-semibold text-void hover:bg-white">
        {result ? `VIEW RESULT · ${result.record.score}` : 'PLAY'}
      </button>
      <div className="flex items-center gap-3">
        <span className="lbl text-ink-faint">
          {day.players > 0 ? `${day.players} ${day.players === 1 ? 'OPERATOR' : 'OPERATORS'} PINGED ${isToday ? 'TODAY' : 'THIS ROOM'}` : 'BE THE FIRST TO PING'}
        </span>
        <span className="h-3 w-px bg-edge" />
        <button type="button" onClick={onArchive} className="lbl flex items-center gap-1 text-ink-soft hover:text-ice">
          <Archive {...ICON} size={12} /> ARCHIVE
        </button>
      </div>
    </div>
  );
};

/* ───────── End card ───────── */

interface EndProps {
  day: DayResponse;
  room: Room;
  result: Result;
  open: boolean;
  onToggle: () => void;
  showHeat: boolean;
  onHeat: () => void;
  loggedIn: boolean;
  shared: boolean;
  subscribed: boolean;
  busy: 'share' | 'sub' | null;
  onShare: () => void;
  onSubscribe: () => void;
  onArchive: () => void;
}

const Stat = ({ k, v, accent }: { k: string; v: string; accent?: boolean }) => (
  <div className="flex min-w-0 flex-col gap-1 px-2.5 py-2">
    <span className="lbl truncate text-[9px] text-ink-faint">{k}</span>
    <span className={`truncate font-mono text-[15px] font-semibold tabular-nums ${accent ? 'text-amber' : 'text-ice'}`}>{v}</span>
  </div>
);

export const EndCard = (p: EndProps) => {
  const r = p.result.record;
  const pct = p.result.percentile;

  if (!p.open) {
    return (
      <button type="button" onClick={p.onToggle} className="absolute inset-x-0 bottom-0 flex h-[40px] animate-fade-in items-center gap-3 border-t border-edge bg-panel px-3 text-left">
        <span className="font-mono text-[14px] font-semibold text-ice tabular-nums">
          {r.score}
          <span className="text-ink-faint"> / 1000</span>
        </span>
        <span className={`lbl border px-1.5 py-0.5 text-[9px] ${BADGE_CLS[r.badge]}`}>{r.badge}</span>
        <span className="flex-1" />
        <span className="lbl flex items-center gap-1 text-ink-soft">
          RESULT <ChevronUp {...ICON} />
        </span>
      </button>
    );
  }

  return (
    <section className="absolute inset-x-0 bottom-0 max-h-full animate-sheet-up overflow-hidden border-t border-edge bg-panel" aria-label="Result">
      <div className="mx-auto flex max-w-[520px] flex-col">
        {/* header row */}
        <div className="flex h-[34px] items-center gap-2 border-b border-tick px-3">
          <span className={`lbl border px-1.5 py-0.5 text-[9px] font-semibold ${BADGE_CLS[r.badge]}`}>{r.badge}</span>
          <span className="lbl truncate text-[9px] text-ink-faint">
            DAY {String(p.day.day).padStart(2, '0')} // {p.room.name.toUpperCase()}
          </span>
          <span className="flex-1" />
          <button type="button" onClick={p.onToggle} className="lbl flex items-center gap-1 text-ink-soft hover:text-ice" aria-label="Show board">
            BOARD <ChevronDown {...ICON} />
          </button>
        </div>

        {/* score */}
        <div className="flex items-end justify-between gap-3 px-3 pt-2.5 pb-2">
          <div className="flex items-baseline gap-1.5">
            <span className="font-display text-[44px] leading-none font-bold text-ice tabular-nums">{r.score}</span>
            <span className="font-mono text-[13px] text-ink-faint">/ 1000</span>
          </div>
          <div className="flex flex-col items-end gap-0.5 pb-1 font-mono text-[10px] text-ink-faint tabular-nums">
            <span>
              ACCURACY <span className="text-ink">{r.accuracyPts}</span>
            </span>
            <span>
              UNUSED PINGS <span className="text-ink">+{r.efficiencyPts}</span>
            </span>
          </div>
        </div>

        {/* stats */}
        <div className="mx-3 grid grid-cols-4 divide-x divide-edge border border-edge">
          <Stat k="PINGS" v={`${r.pings.length}/${MAX_PINGS}`} />
          <Stat k="OFFSET" v={fmtOffset(r.offset)} accent={r.badge === 'DIRECT HIT'} />
          <Stat k="BEAT" v={pct === null ? '--' : `${pct}%`} />
          <Stat k="STREAK" v={`${p.result.streak.current}`} />
        </div>

        {/* actions */}
        <div className="grid grid-cols-3 gap-2 px-3 pt-2.5">
          <button type="button" onClick={p.onHeat} aria-pressed={p.showHeat} className="key lbl flex h-[36px] items-center justify-center gap-1.5 text-[9px]">
            <Radar {...ICON} /> HEATMAP
          </button>
          <button
            type="button"
            onClick={p.onShare}
            disabled={!p.loggedIn || p.shared || p.busy !== null}
            className="key lbl flex h-[36px] items-center justify-center gap-1.5 text-[9px]"
            title={p.loggedIn ? '' : 'Log in to share'}
          >
            <MessageSquare {...ICON} /> {p.shared ? 'SHARED' : p.busy === 'share' ? 'POSTING' : 'SHARE'}
          </button>
          <button
            type="button"
            onClick={p.onSubscribe}
            disabled={!p.loggedIn || p.subscribed || p.busy !== null}
            className="key lbl flex h-[36px] items-center justify-center gap-1.5 text-[9px]"
          >
            <Rss {...ICON} /> {p.subscribed ? 'JOINED' : 'SUBSCRIBE'}
          </button>
        </div>

        <div className="flex h-[34px] items-center justify-between px-3">
          <span className="font-mono text-[10px] text-ink-faint">
            {p.showHeat ? `Rings: where the last ${p.result.heat.length} players pinged` : 'Heatmap hidden'}
          </span>
          <button type="button" onClick={p.onArchive} className="lbl flex items-center gap-1 text-ink-soft hover:text-ice">
            <Archive {...ICON} size={12} /> ARCHIVE
          </button>
        </div>
      </div>
    </section>
  );
};

/* ───────── Footer after the reveal ───────── */

export const DoneBar = ({ isToday }: { isToday: boolean }) => {
  const countdown = useCountdown();
  return (
    <div className="flex w-full items-center justify-between">
      <span className="lbl text-ink-faint">SIGNAL LOCKED</span>
      <span className="font-mono text-[11px] text-ink-soft tabular-nums">{isToday ? <>NEXT ROOM IN <span className="text-ice">{countdown}</span></> : 'ARCHIVE ROOM'}</span>
    </div>
  );
};

/* ───────── Archive drawer ───────── */

export const ArchiveDrawer = ({ day, onPick, onClose }: { day: DayResponse; onPick: (date: string) => void; onClose: () => void }) => (
  <div className="absolute inset-0 z-10 flex animate-fade-in flex-col bg-void">
    <div className="flex h-[38px] shrink-0 items-center justify-between border-b border-edge px-3">
      <span className="lbl text-ice">ARCHIVE</span>
      <button type="button" onClick={onClose} className="key grid h-[28px] w-[28px] place-items-center" aria-label="Close archive">
        <X {...ICON} />
      </button>
    </div>
    <ul className="scrollbar-none min-h-0 flex-1 overflow-y-auto">
      {day.archive.map((a) => {
        const room = ROOMS[a.roomIndex]!;
        const current = a.date === day.date;
        return (
          <li key={a.date}>
            <button
              type="button"
              onClick={() => onPick(a.date)}
              className={`grid h-[40px] w-full grid-cols-[52px_56px_1fr_auto] items-center gap-2 border-b border-tick px-3 text-left hover:bg-panel-hi ${current ? 'bg-panel' : ''}`}
            >
              <span className="lbl text-ice">D{String(a.day).padStart(2, '0')}</span>
              <span className="lbl text-ink-faint">{shortDate(a.date)}</span>
              <span className="lbl truncate text-ink-soft">{room.name}</span>
              <span className={`font-mono text-[12px] tabular-nums ${a.score === null ? 'text-ink-faint' : 'text-ice'}`}>
                {a.date === day.today && a.score === null ? 'TODAY' : a.score === null ? '----' : a.score}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  </div>
);
