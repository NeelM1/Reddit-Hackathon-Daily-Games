import { useCallback, useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { Crosshair, Radio, Volume2, VolumeX } from 'lucide-react';
import type { DayResponse, P, PlayRecord, StreakInfo } from '../shared/api';
import { ROOMS, type Room } from '../shared/rooms';
import { MAX_PINGS } from '../shared/scoring';
import { isMuted, playClick, playLock, playPing, playThud, setMuted, unlockAudio } from './game/audio';
import { World, type Hud } from './game/world';
import { ArchiveDrawer, DoneBar, EndCard, StartOverlay } from './components/Panels';
import { Compass, Joystick } from './components/Controls';
import { loadDay, share, submitPlay, subscribe } from './lib/api';

type Phase = 'loading' | 'error' | 'start' | 'play' | 'locking' | 'reveal' | 'done';

export interface Result {
  record: PlayRecord;
  streak: StreakInfo;
  percentile: number | null;
  players: number;
  heat: P[][];
}

const ICON = { size: 15, strokeWidth: 1.75 } as const;
const coarse = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;

export const App = () => {
  const [day, setDay] = useState<DayResponse | null>(null);
  const [phase, setPhase] = useState<Phase>('loading');
  const [error, setError] = useState('');
  const [pings, setPings] = useState<P[]>([]);
  const [pinMode, setPinMode] = useState(false);
  const [pin, setPin] = useState<P | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [showHeat, setShowHeat] = useState(true);
  const [cardOpen, setCardOpen] = useState(true);
  const [archive, setArchive] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [muted, setMutedState] = useState(isMuted());
  const [subscribed, setSubscribed] = useState(false);
  const [shared, setShared] = useState(false);
  const [busy, setBusy] = useState<'share' | 'sub' | null>(null);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const labelRef = useRef<HTMLDivElement>(null);
  const worldRef = useRef<World | null>(null);
  const hudRef = useRef<(h: Hud) => void>(() => undefined);
  const toastTimer = useRef<number>(0);
  const drag = useRef<{ id: number; x: number; y: number; moved: number; t: number } | null>(null);

  const room: Room | null = day ? ROOMS[day.roomIndex]! : null;

  const say = useCallback((msg: string) => {
    setToast(msg);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  /* ───── world lifecycle ───── */

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    const label = labelRef.current;
    if (!canvas || !wrap || !label) return;
    const w = new World(canvas, label);
    worldRef.current = w;
    if (import.meta.env.DEV) Reflect.set(window, '__echo', w);
    w.onHud = (h) => hudRef.current(h);
    const fit = () => {
      const r = wrap.getBoundingClientRect();
      w.resize(Math.max(100, Math.floor(r.width)), Math.max(100, Math.floor(r.height)));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(wrap);
    return () => {
      ro.disconnect();
      w.destroy();
      worldRef.current = null;
    };
  }, []);

  const open = useCallback(async (date?: string) => {
    setPhase('loading');
    try {
      const d = await loadDay(date);
      setDay(d);
      setSubscribed(d.subscribed);
      setShared(d.record?.shared ?? false);
      setPings([]);
      setPin(null);
      setPinMode(false);
      setResult(d.record ? { record: d.record, streak: d.streak, percentile: d.percentile, players: d.players, heat: d.heat ?? [] } : null);
      const w = worldRef.current;
      if (w) {
        w.setRoom(ROOMS[d.roomIndex]!);
        w.setMode('demo');
      }
      setPhase('start');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load today’s room.');
      setPhase('error');
    }
  }, []);

  useEffect(() => {
    void open();
  }, [open]);

  useEffect(() => {
    worldRef.current?.setFocusTop(phase === 'done' && cardOpen);
  }, [phase, cardOpen]);

  useEffect(() => {
    worldRef.current?.setHeat(result?.heat ?? null, showHeat && (phase === 'done' || phase === 'reveal'));
  }, [result, showHeat, phase]);

  /* ───── actions ───── */

  const start = () => {
    unlockAudio();
    playClick();
    const w = worldRef.current;
    if (!w || !room) return;
    w.setRoom(room);
    w.setMode('play');
    if (result) {
      // Replay a finished day straight to the lit blueprint.
      result.record.pings.forEach((p) => w.ping(p, true));
      w.setPin(result.record.pin);
      w.reveal(true);
      setPings(result.record.pings);
      setPin(result.record.pin);
      setCardOpen(true);
      setPhase('done');
      return;
    }
    setPhase('play');
  };

  const firePing = useCallback(() => {
    const w = worldRef.current;
    if (!w || phase !== 'play') return;
    if (pings.length >= MAX_PINGS) {
      setPinMode(true);
      say('Out of pings. Drop your pin.');
      return;
    }
    unlockAudio();
    w.ping();
    playPing();
    const next = [...pings, { x: Math.round(w.x * 10) / 10, y: Math.round(w.z * 10) / 10 }];
    setPings(next);
    if (next.length >= MAX_PINGS) window.setTimeout(() => setPinMode(true), 1600);
  }, [phase, pings, say]);

  const placePin = (clientX: number, clientY: number) => {
    const w = worldRef.current;
    if (!w) return;
    if (!pings.length) {
      say('Fire at least one ping first');
      playThud();
      return;
    }
    const p = w.pick(clientX, clientY);
    if (!p) return;
    setPin(p);
    w.setPin(p);
    playClick();
  };

  const tap = (clientX: number, clientY: number) => {
    if (phase !== 'play') return;
    unlockAudio();
    if (pinMode) placePin(clientX, clientY);
    else firePing();
  };

  /* pointer: drag = look (or orbit after the reveal), short tap = ping / pin */
  const pointerDown = (e: RPointerEvent<HTMLCanvasElement>) => {
    if (drag.current || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0, t: performance.now() };
  };
  const pointerMove = (e: RPointerEvent<HTMLCanvasElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    d.moved += Math.abs(dx) + Math.abs(dy);
    d.x = e.clientX;
    d.y = e.clientY;
    worldRef.current?.look(dx, dy);
  };
  const pointerUp = (e: RPointerEvent<HTMLCanvasElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    if (d.moved < 10 && performance.now() - d.t < 500) tap(e.clientX, e.clientY);
  };

  const lockIn = useCallback(async () => {
    if (!day || !pin || phase !== 'play') return;
    setPhase('locking');
    playLock();
    try {
      const r = await submitPlay(day.date, pings, pin);
      const w = worldRef.current;
      setResult({ record: r.record, streak: r.streak, percentile: r.percentile, players: r.players, heat: r.heat });
      if (w) {
        w.setPin(r.record.pin);
        w.reveal();
      }
      setPhase('reveal');
      if (r.flair) window.setTimeout(() => say(r.record.score >= 900 ? 'Flair updated: Echolocation Master' : 'Flair updated: Sonar Scout'), 2000);
      window.setTimeout(() => {
        setCardOpen(true);
        setPhase('done');
      }, 1900);
    } catch (e) {
      say(e instanceof Error ? e.message : 'Could not lock in. Try again.');
      setPhase('play');
    }
  }, [day, pin, phase, pings, say]);

  /* keyboard: WASD / arrows move, Space pings, Q toggles mode, Enter locks in */
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLButtonElement && (e.code === 'Space' || e.code === 'Enter')) return;
      worldRef.current?.key(e.code, true);
      if (phase !== 'play') return;
      if (e.code === 'Space') {
        e.preventDefault();
        if (!e.repeat) firePing();
      } else if (e.code === 'KeyQ' || e.code === 'Tab') {
        e.preventDefault();
        playClick();
        setPinMode((m) => !m);
      } else if (e.code === 'Enter' && pin) void lockIn();
      if (e.code.startsWith('Arrow')) e.preventDefault();
    };
    const up = (e: KeyboardEvent) => worldRef.current?.key(e.code, false);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, [phase, firePing, pin, lockIn]);

  const doShare = async () => {
    if (!day || busy) return;
    setBusy('share');
    try {
      const r = await share(day.date);
      setShared(true);
      say(r.message);
    } catch (e) {
      say(e instanceof Error ? e.message : 'Could not post.');
    } finally {
      setBusy(null);
    }
  };

  const doSubscribe = async () => {
    if (busy) return;
    setBusy('sub');
    try {
      const r = await subscribe();
      setSubscribed(true);
      say(r.message);
    } catch (e) {
      say(e instanceof Error ? e.message : 'Could not subscribe.');
    } finally {
      setBusy(null);
    }
  };

  const toggleMute = () => {
    unlockAudio();
    setMuted(!muted);
    setMutedState(!muted);
  };

  const pickArchive = (date: string) => {
    setArchive(false);
    void open(date);
  };

  /* ───── render ───── */

  const left = MAX_PINGS - pings.length;
  const playing = phase === 'play' || phase === 'locking';
  const sector = day ? `SECTOR ${String(day.day).padStart(2, '0')}` : 'SECTOR --';
  const hint = coarse ? 'Drag to look · stick to move · tap to ping' : 'WASD move · drag to look · click or Space to ping';

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-void">
      {/* Top HUD */}
      <header className="flex h-[44px] shrink-0 items-center gap-3 border-b border-edge px-3">
        <div className="flex min-w-0 flex-1 items-baseline gap-2 overflow-hidden whitespace-nowrap">
          <span className="lbl text-ice">{sector}</span>
          <span className="lbl text-ink-faint">//</span>
          <span className="lbl truncate text-ink-soft">{room ? room.name : '······'}</span>
        </div>
        <div className="flex shrink-0 items-center gap-2" aria-label={`${left} of ${MAX_PINGS} pings left`}>
          <span className="lbl hidden text-ink-faint min-[400px]:inline">PINGS</span>
          <div className="flex gap-[3px]">
            {Array.from({ length: MAX_PINGS }, (_, i) => (
              <span key={i} className={`h-[12px] w-[5px] ${i < left ? 'bg-ice' : 'border border-edge-hi'}`} />
            ))}
          </div>
          <span className="w-[26px] text-right font-mono text-[12px] text-ice tabular-nums">
            {left}/{MAX_PINGS}
          </span>
        </div>
        <button type="button" onClick={toggleMute} className="key grid h-[30px] w-[30px] shrink-0 place-items-center" aria-label={muted ? 'Unmute' : 'Mute'}>
          {muted ? <VolumeX {...ICON} /> : <Volume2 {...ICON} />}
        </button>
      </header>

      {/* 3D view */}
      <main className="relative min-h-0 flex-1 overflow-hidden">
        <div ref={wrapRef} className="absolute inset-0">
          <canvas
            ref={canvasRef}
            onPointerDown={pointerDown}
            onPointerMove={pointerMove}
            onPointerUp={pointerUp}
            onPointerCancel={() => (drag.current = null)}
            onContextMenu={(e) => e.preventDefault()}
            className={`block touch-none ${playing ? (pinMode ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing') : phase === 'done' ? 'cursor-grab' : ''}`}
          />
        </div>
        <div
          ref={labelRef}
          className="pointer-events-none absolute hidden -translate-x-1/2 border border-edge bg-void/90 px-1.5 py-0.5 font-mono text-[11px] text-ice data-[hit='1']:text-amber"
        />

        {playing && (
          <>
            <Compass hudRef={hudRef} />
            <div className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2" aria-hidden>
              {pinMode ? (
                <div className="relative h-[26px] w-[26px] border border-ice/80">
                  <span className="absolute top-1/2 left-1/2 h-[3px] w-[3px] -translate-x-1/2 -translate-y-1/2 bg-ice" />
                </div>
              ) : (
                <div className="relative h-[18px] w-[18px]">
                  <span className="absolute top-1/2 left-0 h-px w-[6px] bg-ice/70" />
                  <span className="absolute top-1/2 right-0 h-px w-[6px] bg-ice/70" />
                  <span className="absolute top-0 left-1/2 h-[6px] w-px bg-ice/70" />
                  <span className="absolute bottom-0 left-1/2 h-[6px] w-px bg-ice/70" />
                </div>
              )}
            </div>
            {coarse && <Joystick onMove={(x, y) => worldRef.current?.setJoy(x, y)} />}
          </>
        )}

        {phase === 'loading' && (
          <div className="absolute inset-0 grid place-items-center">
            <span className="lbl text-ink-faint">
              ACQUIRING SIGNAL<span className="animate-blink">_</span>
            </span>
          </div>
        )}
        {phase === 'error' && (
          <div className="absolute inset-0 grid place-items-center px-6 text-center">
            <div className="flex flex-col items-center gap-3">
              <span className="lbl text-ink-soft">{error}</span>
              <button type="button" className="key lbl px-4 py-2" onClick={() => void open()}>
                RETRY
              </button>
            </div>
          </div>
        )}
        {phase === 'start' && day && room && <StartOverlay day={day} room={room} result={result} onPlay={start} onArchive={() => setArchive(true)} />}
        {phase === 'done' && day && room && result && (
          <EndCard
            day={day}
            room={room}
            result={result}
            open={cardOpen}
            onToggle={() => setCardOpen((o) => !o)}
            showHeat={showHeat}
            onHeat={() => setShowHeat((h) => !h)}
            loggedIn={day.username !== null}
            shared={shared}
            subscribed={subscribed}
            busy={busy}
            onShare={() => void doShare()}
            onSubscribe={() => void doSubscribe()}
            onArchive={() => setArchive(true)}
          />
        )}
        {archive && day && <ArchiveDrawer day={day} onPick={pickArchive} onClose={() => setArchive(false)} />}
        {toast && (
          <div className="pointer-events-none absolute inset-x-0 top-9 flex justify-center px-3">
            <span className="lbl animate-fade-in border border-edge bg-void px-3 py-1.5 text-ice">{toast}</span>
          </div>
        )}
      </main>

      {/* Bottom control bar */}
      <footer className="flex h-[56px] shrink-0 items-center gap-2 border-t border-edge px-3">
        {phase === 'done' || phase === 'reveal' ? (
          <DoneBar isToday={day?.date === day?.today} />
        ) : (
          <>
            <div className="flex shrink-0" role="group" aria-label="Mode">
              <button
                type="button"
                className="key lbl flex h-[36px] items-center gap-1.5 px-2.5 min-[400px]:px-3"
                aria-pressed={!pinMode}
                disabled={!playing}
                onClick={() => {
                  playClick();
                  setPinMode(false);
                }}
              >
                <Radio {...ICON} />
                SONAR PING
              </button>
              <button
                type="button"
                className="key lbl -ml-px flex h-[36px] items-center gap-1.5 px-2.5 min-[400px]:px-3"
                aria-pressed={pinMode}
                disabled={!playing}
                onClick={() => {
                  playClick();
                  setPinMode(true);
                }}
              >
                <Crosshair {...ICON} />
                DROP PIN
              </button>
            </div>
            <div className="flex min-w-0 flex-1 items-center justify-end">
              {playing && pin && pinMode ? (
                <button type="button" className="key lbl h-[36px] border-ice px-3 text-ice" onClick={() => void lockIn()} disabled={phase === 'locking'}>
                  {phase === 'locking' ? 'LOCKING…' : 'LOCK IN'}
                </button>
              ) : playing && pings.length === 0 ? (
                <span className="text-right font-mono text-[10px] leading-tight text-ink-faint">{hint}</span>
              ) : playing && pinMode ? (
                <span className="text-right font-mono text-[10px] leading-tight text-ink-faint">Tap the spot where the signal is</span>
              ) : null}
            </div>
          </>
        )}
      </footer>
    </div>
  );
};
