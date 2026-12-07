import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { canRunAsUser } from '@devvit/web/client';
import { Eye, EyeOff } from 'lucide-react';
import type { ArchiveEntry, DayResponse } from '../shared/api';
import { BLUEPRINTS } from '../shared/blueprints';
import { isDayKey, type DayKey } from '../shared/dates';
import type { PlacedBlock } from '../shared/shapes';
import { sfx } from './game/audio';
import { BUILD_SECONDS, Game, type GameView } from './game/engine';
import { api, takeHandoff } from './lib/api';
import { ArchiveDrawer, EndCard, FailSlip, StartCard, useToast, type EndData } from './ui/Cards';
import { ControlBar, Hud } from './ui/Hud';

/** Acting as the player needs Reddit's consent prompt first; the local harness has no prompt to show. */
const askRunAsUser = async (e: MouseEvent): Promise<boolean> => {
  try {
    return await canRunAsUser(e);
  } catch {
    return typeof (window as unknown as { devvit?: unknown }).devvit === 'undefined';
  }
};

type Screen = 'loading' | 'start' | 'play' | 'end' | 'error';

const IDLE_VIEW: GameView = {
  phase: 'idle',
  peak: 0,
  placed: 0,
  total: 7,
  timeLeft: BUILD_SECONDS,
  checkLeft: 3,
  angleDeg: 0,
  canDrop: false,
  canLock: false,
  failReason: null,
  lockedHeight: null,
  queueIndex: 0,
};

const SEEN_KEY = 'cantilever:seen';
const seenBefore = (): boolean => {
  try {
    return localStorage.getItem(SEEN_KEY) === '1';
  } catch {
    return true;
  }
};

const noop = () => () => undefined;

export const App = () => {
  const handoff = useMemo(() => takeHandoff(), []);
  const [date, setDate] = useState<DayKey | undefined>(() => {
    const q = new URLSearchParams(location.search).get('date');
    return isDayKey(q) ? q : handoff?.date;
  });
  const [data, setData] = useState<DayResponse | null>(null);
  const [screen, setScreen] = useState<Screen>('loading');
  const [end, setEnd] = useState<EndData | null>(null);
  const [silhouette, setSilhouette] = useState(false);
  const [archive, setArchive] = useState<ArchiveEntry[] | null | false>(false);
  const [muted, setMuted] = useState(sfx.muted);
  const [attempts, setAttempts] = useState(0);
  const [shared, setShared] = useState(false);
  const [hint, setHint] = useState(!seenBefore());
  const [touch] = useState(() => matchMedia('(pointer: coarse)').matches);
  const toast = useToast();

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [game, setGame] = useState<Game | null>(null);
  const dataRef = useRef(data);
  dataRef.current = data;
  const autoplay = useRef(Boolean(handoff?.play) || new URLSearchParams(location.search).has('play'));

  const view = useSyncExternalStore(game?.subscribe ?? noop, game?.getView ?? (() => IDLE_VIEW));
  const bp = data ? BLUEPRINTS[data.bp]! : null;

  /* load the day */
  useEffect(() => {
    let live = true;
    setScreen('loading');
    api
      .day(date)
      .then((d) => {
        if (!live) return;
        setData(d);
        setAttempts(d.me.attempts);
        setShared(d.me.shared);
        if (handoff?.archive) {
          handoff.archive = false;
          void openArchive();
        }
      })
      .catch((e: unknown) => {
        if (!live) return;
        console.error(e);
        setScreen('error');
      });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date]);

  /* one Game per blueprint */
  const lockedRef = useRef<(blocks: PlacedBlock[], h: number) => void>(() => undefined);
  const failedRef = useRef<(reason: string) => void>(() => undefined);
  useEffect(() => {
    if (!bp || !canvasRef.current) return;
    const g = new Game(canvasRef.current, bp, {
      onLocked: (b, h) => lockedRef.current(b, h),
      onFailed: (r) => failedRef.current(r),
    });
    setGame(g);
    if (import.meta.env.DEV) (window as unknown as { __game?: Game }).__game = g;
    return () => {
      g.destroy();
      setGame(null);
    };
  }, [bp]);

  /* once both exist, decide the opening screen */
  useEffect(() => {
    if (!game || !data) return;
    game.setRecord(data.record);
    if (autoplay.current) {
      autoplay.current = false;
      play();
      return;
    }
    if (data.me.best !== null && data.me.blocks) {
      game.showTower(data.me.blocks, data.me.best);
      setEnd({
        height: data.me.best,
        fresh: false,
        res: {
          best: data.me.best,
          isBest: true,
          isRecord: false,
          rank: data.rank,
          players: data.players,
          percentile: data.rank === null ? null : data.players <= 1 ? null : Math.round((100 * (data.players - 1 - data.rank)) / (data.players - 1)),
          record: data.record,
          attempts: data.me.attempts,
          saved: data.username !== null,
          flair: null,
          streak: data.streak,
        },
      });
      setSilhouette(true);
      game.setSilhouette(true);
      setScreen('end');
    } else {
      setScreen('start');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game, data?.date]);

  const play = useCallback(() => {
    if (!game) return;
    sfx.unlock();
    sfx.click();
    game.start();
    setEnd(null);
    setScreen('play');
  }, [game]);

  failedRef.current = () => {
    const d = dataRef.current;
    setAttempts((a) => a + 1);
    if (d) void api.attempt(d.date).catch(() => undefined);
  };

  lockedRef.current = (blocks, height) => {
    const d = dataRef.current;
    if (!d) return;
    const shown = Date.now();
    const reveal = (e: EndData) => {
      window.setTimeout(
        () => {
          setEnd(e);
          setSilhouette(true);
          game?.setSilhouette(true);
          setScreen('end');
        },
        Math.max(0, 1100 - (Date.now() - shown)),
      );
    };
    api
      .lock(d.date, blocks)
      .then((res) => {
        setAttempts(res.attempts);
        setData({ ...d, record: res.record, me: { ...d.me, best: res.best, attempts: res.attempts, blocks: res.isBest ? blocks : d.me.blocks }, players: res.players, rank: res.rank, streak: res.streak });
        game?.setRecord(res.record);
        reveal({ height: res.height, res, fresh: true });
      })
      .catch((e: unknown) => {
        toast.show(e instanceof Error ? e.message : 'Could not save that tower');
        reveal({
          height,
          fresh: true,
          res: { best: height, isBest: true, isRecord: false, rank: null, players: d.players, percentile: null, record: d.record, attempts: attempts + 1, saved: false, flair: null, streak: d.streak },
        });
      });
  };

  /* hints fade after the first couple of drops */
  useEffect(() => {
    if (hint && view.placed >= 2) {
      setHint(false);
      try {
        localStorage.setItem(SEEN_KEY, '1');
      } catch {
        /* ignore */
      }
    }
  }, [hint, view.placed]);

  const reset = () => {
    if (!game || !data) return;
    if (view.placed > 0 && (view.phase === 'build' || view.phase === 'settle' || view.phase === 'check')) {
      setAttempts((a) => a + 1);
      void api.attempt(data.date).catch(() => undefined);
    }
    play();
  };

  const toggleSilhouette = () => {
    const v = !silhouette;
    setSilhouette(v);
    game?.setSilhouette(v);
  };

  const openArchive = async () => {
    setArchive(null);
    try {
      setArchive((await api.archive()).days);
    } catch {
      setArchive(false);
      toast.show('Could not load the archive');
    }
  };

  const pickDay = (d: DayKey) => {
    setArchive(false);
    if (d === data?.date) return;
    setEnd(null);
    setSilhouette(false);
    setData(null);
    setDate(d);
  };

  const share = async (e: MouseEvent) => {
    if (!data) return;
    if (!(await askRunAsUser(e))) {
      toast.show('Reddit needs your OK to post a comment');
      return;
    }
    try {
      const r = await api.share(data.date);
      setShared(true);
      toast.show(r.message);
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Could not post');
    }
  };

  const subscribe = async (e: MouseEvent) => {
    if (!(await askRunAsUser(e))) {
      toast.show('Reddit needs your OK to subscribe');
      return;
    }
    try {
      toast.show((await api.subscribe()).message);
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Could not subscribe');
    }
  };

  const onEndHeight = useCallback((px: number) => game?.setBottomInset(px), [game]);

  const playing = screen === 'play';
  const isToday = data ? data.date === data.today : true;

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden">
      {bp && data ? (
        <Hud
          bp={bp}
          day={data.day}
          view={view}
          muted={muted}
          onMute={() => {
            sfx.unlock();
            sfx.setMuted(!muted);
            setMuted(!muted);
          }}
          onReset={reset}
        />
      ) : (
        <div className="h-[44px] shrink-0 border-b-[1.5px] border-ink bg-sheet" />
      )}

      <main className="relative min-h-0 flex-1">
        <canvas ref={canvasRef} className="absolute inset-0 h-full w-full touch-none select-none" style={{ cursor: playing && view.phase === 'build' ? 'grab' : 'default' }} />

        {/* silhouette toggle on the canvas while building */}
        {playing && data && data.record.blocks.length > 0 && (
          <button type="button" className="btn absolute right-2 top-2 z-10 !min-h-[34px] !px-2 text-[12px]" onClick={toggleSilhouette} aria-pressed={silhouette}>
            {silhouette ? <EyeOff size={15} strokeWidth={1.75} /> : <Eye size={15} strokeWidth={1.75} />}
            #1
          </button>
        )}

        {!isToday && data && (playing || screen === 'start') && (
          <div className="num pointer-events-none absolute left-[42px] top-2 z-10 text-[10px] text-ink-faint">archive drawing: no flair or streak</div>
        )}

        {playing && hint && view.phase === 'build' && (
          <div className="pointer-events-none absolute inset-x-0 top-[52px] z-10 flex justify-center px-4">
            <div className="slip px-3 py-2 text-center text-[13px] leading-snug">
              {touch ? 'Drag to aim, let go to drop. Tap to turn 15°.' : 'Move to aim, click to drop. Q / E or right-click to turn 15°.'}
              <span className="block text-ink-soft">Then survive the 3-second shake test.</span>
            </div>
          </div>
        )}

        {screen === 'start' && bp && data && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-[rgba(244,241,234,0.62)] p-4">
            <StartCard bp={bp} day={data.day} date={data.date} record={data.record} best={data.me.best} onPlay={play} onArchive={() => void openArchive()} />
          </div>
        )}

        {playing && view.phase === 'failed' && (
          <div className="absolute inset-0 z-20 flex items-center justify-center">
            <FailSlip
              reason={view.failReason ?? 'The tower fell'}
              attempts={attempts}
              onRetry={play}
              onShowEnd={
                end || data?.me.best !== null
                  ? () => {
                      if (!data || data.me.best === null) return;
                      game?.showTower(data.me.blocks, data.me.best);
                      setEnd(
                        end ?? {
                          height: data.me.best,
                          fresh: false,
                          res: { best: data.me.best, isBest: true, isRecord: false, rank: data.rank, players: data.players, percentile: null, record: data.record, attempts, saved: true, flair: null, streak: data.streak },
                        },
                      );
                      setScreen('end');
                    }
                  : null
              }
            />
          </div>
        )}

        {screen === 'end' && end && bp && data && (
          <EndCard
            bp={bp}
            day={data.day}
            data={{ ...end, res: { ...end.res, attempts: Math.max(end.res.attempts, attempts) } }}
            par={data.par}
            silhouette={silhouette}
            loggedIn={data.username !== null}
            shared={shared}
            onToggleSilhouette={toggleSilhouette}
            onRetry={play}
            onShare={(e) => void share(e)}
            onSubscribe={(e) => void subscribe(e)}
            onArchive={() => void openArchive()}
            onHeight={onEndHeight}
          />
        )}

        {screen === 'loading' && <div className="num absolute inset-0 z-30 flex items-center justify-center text-[12px] text-ink-faint">unrolling today's drawing…</div>}
        {screen === 'error' && (
          <div className="absolute inset-0 z-30 flex items-center justify-center p-6">
            <div className="slip px-4 py-3 text-center text-[14px]">
              Couldn't load the drawing.
              <button type="button" className="btn mt-3 w-full" onClick={() => location.reload()}>
                Try again
              </button>
            </div>
          </div>
        )}

        {archive !== false && data && <ArchiveDrawer days={archive} current={data.date} onPick={pickDay} onClose={() => setArchive(false)} />}
        {toast.node}
      </main>

      {screen === 'end' ? null : bp ? (
        <ControlBar bp={bp} view={view} onRotate={(d) => game?.rotate(d)} onDrop={() => game?.drop()} onLock={() => game?.lockIn()} />
      ) : (
        <div className="h-[56px] shrink-0 border-t-[1.5px] border-ink bg-sheet" />
      )}
    </div>
  );
};
