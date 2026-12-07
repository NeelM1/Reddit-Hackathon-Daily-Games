import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Flag, Flame, LifeBuoy, Paintbrush, RotateCcw, Trophy, Volume2, VolumeX } from 'lucide-react';
import { formatDayShort, formatDelta, formatTime } from '../../shared/date';
import { GEAR_TOPS, MS_TO_MPH } from '../../shared/tuning';
import type { InputKey } from '../game/input';
import { game } from '../state/game';
import { useStore } from '../state/store';

/** Runs `fn` every animation frame; HUD numbers are written straight to the DOM (no re-render). */
const useFrameLoop = (fn: () => void) => {
  const ref = useRef(fn);
  useLayoutEffect(() => {
    ref.current = fn;
  });
  useEffect(() => {
    let id = 0;
    const tick = () => {
      ref.current();
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, []);
};

const coarsePointer = (): boolean => typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;

/* ───────────────────────── top timer ───────────────────────── */

const Timer = () => {
  const el = useRef<HTMLDivElement>(null);
  const split = useStore(game.store, (s) => s.split);
  const pb = useStore(game.store, (s) => s.pb);
  const phase = useStore(game.store, (s) => s.phase);
  useFrameLoop(() => {
    if (el.current) el.current.textContent = formatTime(game.session.displayMs());
  });
  return (
    <div className="pointer-events-none absolute left-1/2 top-16 flex -translate-x-1/2 flex-col items-center sm:top-3">
      <div
        ref={el}
        className="tabular font-mono text-4xl font-black tracking-tight text-white sm:text-5xl"
        style={{ textShadow: '0 2px 0 rgb(0 0 0 / 0.35), 0 0 18px rgb(0 0 0 / 0.25)' }}
      >
        0:00.000
      </div>
      {pb && (
        <div className="tabular mt-0.5 rounded-full bg-pad px-2.5 py-0.5 font-mono text-[11px] font-bold text-slate-300">
          PB {formatTime(pb.timeMs)} · #{pb.rank}
        </div>
      )}
      {split && phase !== 'grid' && (
        <div
          key={split.id}
          className={`anim-split tabular absolute left-1/2 top-full mt-12 whitespace-nowrap rounded-lg px-3 py-1 font-mono text-lg font-black ${
            split.deltaMs === null ? 'bg-pad text-white' : split.deltaMs <= 0 ? 'bg-go text-ink' : 'bg-rose-500 text-white'
          }`}
        >
          {split.index < 2 ? `S${split.index + 1}` : 'FINISH'} {split.deltaMs === null ? formatTime(split.ms) : formatDelta(split.deltaMs)}
        </div>
      )}
    </div>
  );
};

/* ───────────────────────── input pad ───────────────────────── */

const Key = ({ k, label, className = '', children }: { k: InputKey; label: string; className?: string; children: ReactNode }) => {
  const el = useRef<HTMLButtonElement>(null);
  useFrameLoop(() => {
    const on = game.session.input[k];
    const b = el.current;
    if (b && b.dataset.on !== String(on)) {
      b.dataset.on = String(on);
      b.style.background = on ? '#22c55e' : 'rgb(255 255 255 / 0.08)';
      b.style.color = on ? '#0b1220' : 'rgb(226 232 240 / 0.85)';
      b.style.boxShadow = on ? '0 0 16px rgb(34 197 94 / 0.55)' : 'none';
    }
  });
  const set = (v: boolean) => {
    if (v) game.audio.unlock();
    if (game.store.get().overlay !== 'none') return;
    game.session.input[k] = v;
  };
  return (
    <button
      ref={el}
      type="button"
      aria-label={label}
      className={`flex select-none items-center justify-center rounded-lg font-mono font-black transition-[background,box-shadow] duration-75 ${className}`}
      style={{ background: 'rgb(255 255 255 / 0.08)', color: 'rgb(226 232 240 / 0.85)', touchAction: 'none' }}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        set(true);
      }}
      onPointerUp={() => set(false)}
      onPointerCancel={() => set(false)}
      onLostPointerCapture={() => set(false)}
      onContextMenu={(e) => e.preventDefault()}
    >
      {children}
    </button>
  );
};

/** Desktop: the classic arrow cluster + handbrake bar (lights up as you press keys). */
const TelemetryPad = () => (
  <div className="absolute bottom-3 left-3 rounded-2xl bg-pad p-2.5 shadow-xl backdrop-blur-sm">
    <div className="grid grid-cols-3 gap-1.5">
      <span />
      <Key k="up" label="Accelerate" className="h-11 w-11 text-lg">▲</Key>
      <span />
      <Key k="left" label="Steer left" className="h-11 w-11 text-lg">◄</Key>
      <Key k="down" label="Brake / reverse" className="h-11 w-11 text-lg">▼</Key>
      <Key k="right" label="Steer right" className="h-11 w-11 text-lg">►</Key>
    </div>
    <Key k="brake" label="Handbrake" className="mt-1.5 h-8 w-full text-[11px] tracking-[0.25em]">HANDBRAKE</Key>
  </div>
);

/** Touch: steering under the left thumb, pedals + handbrake under the right. */
const TouchPads = () => (
  <>
    <button
      type="button"
      onClick={() => game.recover()}
      className="absolute bottom-[7.4rem] left-3 flex items-center gap-1.5 rounded-xl bg-pad px-3 py-2 font-display text-[11px] font-bold uppercase tracking-widest text-slate-200 backdrop-blur-sm active:scale-95"
    >
      <LifeBuoy size={14} strokeWidth={2.5} /> Recover
    </button>
    <div className="absolute bottom-3 left-3 flex gap-2 rounded-2xl bg-pad p-2 backdrop-blur-sm">
      <Key k="left" label="Steer left" className="h-20 w-[4.5rem] text-3xl">◄</Key>
      <Key k="right" label="Steer right" className="h-20 w-[4.5rem] text-3xl">►</Key>
    </div>
    <div className="absolute bottom-[9rem] right-3 flex w-[9.5rem] flex-col gap-2 rounded-2xl bg-pad p-2 backdrop-blur-sm">
      <div className="flex gap-2">
        <Key k="down" label="Brake / reverse" className="h-16 flex-1 text-2xl">▼</Key>
        <Key k="up" label="Accelerate" className="h-16 flex-[1.4] text-2xl">▲</Key>
      </div>
      <Key k="brake" label="Handbrake" className="h-11 w-full text-[10px] tracking-[0.18em]">HANDBRAKE</Key>
    </div>
  </>
);

/* ───────────────────────── speedometer ───────────────────────── */

const Speedo = ({ compact }: { compact: boolean }) => {
  const speed = useRef<HTMLSpanElement>(null);
  const gear = useRef<HTMLSpanElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const surface = useRef<HTMLSpanElement>(null);
  const day = useStore(game.store, (s) => s.day);
  useFrameLoop(() => {
    const c = game.session.car;
    const mph = Math.round(Math.hypot(c.vx, c.vz) * MS_TO_MPH);
    if (speed.current) speed.current.textContent = String(mph);
    if (gear.current) gear.current.textContent = c.speed < -0.5 ? 'R' : String(c.gear);
    if (bar.current) {
      const redline = c.rpm > 0.9;
      bar.current.style.width = `${Math.round(c.rpm * 100)}%`;
      bar.current.style.background = redline ? '#f43f5e' : '#22c55e';
    }
    if (surface.current) {
      const label = c.drifting ? 'DRIFT' : c.surface === 'grass' ? 'OFF-ROAD' : c.surface === 'dirt' ? 'DIRT' : c.surface === 'sand' ? 'SAND' : '';
      if (surface.current.textContent !== label) surface.current.textContent = label;
    }
  });
  return (
    <div className="pointer-events-none absolute bottom-3 right-3 flex flex-col items-end gap-1">
      <div className="font-mono text-[10px] font-bold tracking-[0.2em] text-white/80" style={{ textShadow: '0 1px 2px rgb(0 0 0 / 0.5)' }}>
        {formatDayShort(day)} • DOWNSHIFT
      </div>
      <div className={`${compact ? 'w-[9.5rem] px-3 py-2' : 'w-44 px-3.5 py-2.5'} rounded-2xl bg-pad shadow-xl backdrop-blur-sm`}>
        <div className="flex items-baseline justify-between">
          <span className="font-mono text-[10px] font-bold tracking-[0.2em] text-slate-400">SPEED</span>
          <span ref={surface} className="font-mono text-[10px] font-black tracking-[0.15em] text-amber-300" />
        </div>
        <div className="flex items-baseline gap-1.5">
          <span ref={speed} className={`tabular font-mono font-black leading-none text-white ${compact ? 'text-3xl' : 'text-4xl'}`}>0</span>
          <span className="font-mono text-[11px] font-bold text-slate-400">MPH</span>
        </div>
        <div className="mt-2 flex items-center gap-2">
          <span className="font-mono text-[10px] font-bold tracking-[0.2em] text-slate-400">GEAR</span>
          <span ref={gear} className="tabular w-4 font-mono text-lg font-black leading-none text-go">1</span>
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/10">
            <div ref={bar} className="h-full rounded-full" style={{ width: '12%', background: '#22c55e' }} />
          </div>
        </div>
        <div className="mt-1 flex justify-between font-mono text-[9px] text-slate-500">
          {GEAR_TOPS.map((_, i) => (
            <span key={i}>{i + 1}</span>
          ))}
        </div>
      </div>
    </div>
  );
};

/* ───────────────────────── chrome ───────────────────────── */

const IconButton = ({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) => (
  <button
    type="button"
    aria-label={label}
    title={label}
    onClick={onClick}
    className="flex h-10 min-w-10 items-center justify-center gap-1.5 rounded-xl bg-pad px-2.5 font-mono text-xs font-bold text-slate-100 backdrop-blur-sm transition hover:bg-slate-800/90 active:scale-95"
  >
    {children}
  </button>
);

const TopBar = () => {
  const dayNum = useStore(game.store, (s) => s.dayNumber);
  const muted = useStore(game.store, (s) => s.muted);
  const locked = useStore(game.store, (s) => s.locked);
  const streak = useStore(game.store, (s) => s.streak.count);
  const phase = useStore(game.store, (s) => s.phase);
  return (
    <>
      <div className="absolute left-3 top-3 flex items-center gap-2">
        <div className="rounded-xl bg-pad px-3 py-1.5 backdrop-blur-sm">
          <div className="font-display text-base font-bold tracking-[0.12em] text-white">
            DOWNSHIFT <span className="text-arch">#{dayNum}</span>
          </div>
          {(locked || streak > 1) && (
            <div className="font-mono text-[10px] font-bold text-slate-400">
              {locked ? 'ARCHIVED · UNRANKED' : (
                <span className="inline-flex items-center gap-1">
                  <Flame size={11} className="text-orange-400" /> {streak}-DAY STREAK
                </span>
              )}
            </div>
          )}
        </div>
      </div>
      <div className="absolute right-3 top-3 flex gap-2">
        {phase !== 'grid' && (
          <IconButton label="Restart (F)" onClick={() => game.retry()}>
            <RotateCcw size={16} strokeWidth={2.5} /> <span className="hidden sm:inline">RESTART</span>
          </IconButton>
        )}
        <IconButton label="Garage" onClick={() => game.setOverlay('garage')}>
          <Paintbrush size={18} strokeWidth={2.25} />
        </IconButton>
        <IconButton label="Leaderboard" onClick={() => game.setOverlay('board')}>
          <Trophy size={18} strokeWidth={2.25} />
        </IconButton>
        <IconButton label={muted ? 'Unmute' : 'Mute'} onClick={() => game.toggleMute()}>
          {muted ? <VolumeX size={18} strokeWidth={2.25} /> : <Volume2 size={18} strokeWidth={2.25} />}
        </IconButton>
      </div>
    </>
  );
};

/** Swervle-style key legend chips. */
const LEGEND: Array<[string, string]> = [
  ['W ▲', 'Throttle'],
  ['A D', 'Steer'],
  ['SPACE', 'Handbrake'],
  ['R', 'Recover'],
  ['F', 'Restart'],
  ['C', 'Camera'],
  ['G', 'Ghosts'],
];

const GridHint = () => {
  const phase = useStore(game.store, (s) => s.phase);
  const overlay = useStore(game.store, (s) => s.overlay);
  const ghosts = useStore(game.store, (s) => s.ghostsVersion);
  const total = useStore(game.store, (s) => s.total);
  const [touch] = useState(coarsePointer);
  if (phase !== 'grid' || overlay !== 'none') return null;
  return (
    <div className="pointer-events-none absolute inset-x-0 top-[30%] flex flex-col items-center gap-2.5 px-4 text-center">
      <div className="anim-pulse rounded-2xl bg-pad px-5 py-2.5 font-display text-base font-bold uppercase tracking-[0.2em] text-white backdrop-blur-sm sm:text-lg">
        {touch ? 'Tap ▲ to launch' : 'Press W to launch'}
      </div>
      <div className="font-mono text-[11px] font-bold text-white/90" style={{ textShadow: '0 1px 3px rgb(0 0 0 / 0.6)' }}>
        {ghosts > 0 && game.ghosts.length > 0
          ? `${game.ghosts.length} ghost${game.ghosts.length > 1 ? 's' : ''} on the grid · ${total} drifter${total === 1 ? '' : 's'} today`
          : 'Be the first ghost on today’s track'}
      </div>
      {!touch && (
        <div className="mt-1 flex max-w-xl flex-wrap justify-center gap-1.5">
          {LEGEND.map(([key, action]) => (
            <span key={key} className="flex items-center gap-1.5 rounded-lg bg-pad py-1 pl-1 pr-2 backdrop-blur-sm">
              <kbd className="rounded-md bg-white/90 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-ink">{key}</kbd>
              <span className="font-display text-[11px] font-semibold uppercase tracking-wider text-slate-200">{action}</span>
            </span>
          ))}
        </div>
      )}
    </div>
  );
};

/**
 * PolyTrack-style run bar: your progress along today's road with checkpoint ticks, and live
 * markers for your PB ghost and the day's leader.
 */
const ProgressBar = () => {
  const you = useRef<HTMLDivElement>(null);
  const pbEl = useRef<HTMLDivElement>(null);
  const leadEl = useRef<HTMLDivElement>(null);
  const cp = useRef<HTMLSpanElement>(null);
  const hints = useRef({ pb: -1, lead: -1 });
  const phase = useStore(game.store, (s) => s.phase);
  useFrameLoop(() => {
    const s = game.session;
    const t = s.track;
    const span = t.finishS - t.startS;
    const frac = (v: number) => `${Math.max(0, Math.min(1, (v - t.startS) / span)) * 100}%`;
    if (you.current) you.current.style.left = frac(s.car.s);
    const place = (el: HTMLDivElement | null, rank: 'pb' | 'lead') => {
      if (!el) return;
      const g = game.ghosts.find((x) => (rank === 'pb' ? x.entry.self : x.entry.rank === 1 && !x.entry.self));
      if (!g || !game.store.get().ghostsVisible) {
        el.style.display = 'none';
        return;
      }
      const loc = s.locator.locate(g.pose.x, g.pose.z, hints.current[rank]);
      hints.current[rank] = loc.index;
      el.style.display = 'block';
      el.style.left = frac(loc.s);
    };
    place(pbEl.current, 'pb');
    place(leadEl.current, 'lead');
    if (cp.current) cp.current.textContent = `CP ${Math.min(2, s.splitsMs.length)}/2`;
  });
  if (phase === 'grid') return null;
  const t = game.session.track;
  const tick = (v: number) => `${((v - t.startS) / (t.finishS - t.startS)) * 100}%`;
  return (
    <div className="pointer-events-none absolute left-1/2 top-[8.6rem] flex w-64 -translate-x-1/2 items-center gap-2 sm:top-[5.6rem] sm:w-80">
      <span ref={cp} className="tabular rounded-md bg-pad px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-slate-200">
        CP 0/2
      </span>
      <div className="relative h-1.5 flex-1 rounded-full bg-black/35">
        {t.splitS.map((v, i) => (
          <div key={i} className="absolute top-1/2 h-3 w-0.5 -translate-y-1/2 bg-white/70" style={{ left: tick(v) }} />
        ))}
        <div ref={leadEl} className="absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-yellow-400 ring-2 ring-black/40" title="Leader" />
        <div ref={pbEl} className="absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-transparent" title="Your PB" />
        <div ref={you} className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-arch shadow-[0_0_10px_#22d3ee] ring-2 ring-white" />
      </div>
      <Flag size={14} strokeWidth={2.5} className="text-white/85" />
    </div>
  );
};

export const Hud = () => {
  const overlay = useStore(game.store, (s) => s.overlay);
  const [touch] = useState(coarsePointer);
  const hidden = overlay === 'garage' || overlay === 'paddock';
  return (
    <div className={`absolute inset-0 transition-opacity duration-200 ${hidden ? 'pointer-events-none opacity-0' : 'opacity-100'}`}>
      <Timer />
      <ProgressBar />
      <TopBar />
      <GridHint />
      {touch ? <TouchPads /> : <TelemetryPad />}
      <Speedo compact={touch} />
    </div>
  );
};
