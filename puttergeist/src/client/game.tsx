import './index.css';
import { StrictMode, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { context, navigateTo } from '@devvit/web/client';
import { formatClock } from '../shared/date';
import { buildCourse, generateCourse, practiceCourse, type Course, type HoleSpec } from '../shared/course';
import type { GhostEntry, InitResponse, RoundFinishResponse } from '../shared/api';
import { simulateRound, scoreTerm } from '../shared/sim/physics';
import { encodeShots } from '../shared/sim/track';
import { api } from './state/api';
import { Round, type FinishInfo, type HudState } from './game/Round';
import { Sfx } from './game/audio';
import { Scorecard, type CardMode, type RoundSummary } from './ui/Scorecard';
import { Builder } from './ui/Builder';
import { DRAFT_KEY, loadDraft, type Draft } from './game/draft';
import { Leaderboard } from './ui/Leaderboard';
import { Close, Expand, GhostIcon, Minus, Plus, Speaker, Trophy } from './ui/icons';

const sfx = new Sfx();
const store = {
  get: (k: string) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k: string, v: string) => {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* private mode */
    }
  },
};

type Toast = { id: number; node: ReactNode };
type Accepted = Extract<RoundFinishResponse, { accepted: true }>;

type TestRun = { spec: HoleSpec; onEdit: () => void };

const subredditName = (): string | null => {
  try {
    return context.subredditName ?? null;
  } catch {
    return null;
  }
};

const Game = ({ init, test, onBuild }: { init: InitResponse; test: TestRun | null; onBuild: () => void }) => {
  const [practiceState, setPractice] = useState(() => new URLSearchParams(location.search).has('practice'));
  const testing = test !== null;
  const practice = practiceState && !testing;
  /** practice and test putts never touch the server */
  const offline = practice || testing;
  const testSpec = test?.spec ?? null;
  const course: Course = useMemo(
    () => (testSpec ? buildCourse(testSpec, 'draft') : practice ? practiceCourse() : init.hole ? buildCourse(init.hole.spec, init.board) : generateCourse(init.day)),
    [testSpec, practice, init.hole, init.board, init.day]
  );
  const mode: CardMode = testing ? 'test' : practice ? 'practice' : init.hole ? 'hole' : 'daily';
  const [publishing, setPublishing] = useState(false);
  const [publishMsg, setPublishMsg] = useState<string | null>(null);
  const [buildsLeft, setBuildsLeft] = useState(init.buildsLeft);
  const proofRef = useRef<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const inputRef = useRef<HTMLDivElement>(null);
  const tagRef = useRef<HTMLDivElement>(null);
  const roundRef = useRef<Round | null>(null);

  const [hud, setHud] = useState<HudState>({ strokes: 0, ms: 0, phase: 'ready', started: false, idle: 0 });
  const [summary, setSummary] = useState<RoundSummary | null>(null);
  const [server, setServer] = useState<Accepted | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [board, setBoard] = useState(false);
  const [top, setTop] = useState(init.top);
  const [rivals, setRivals] = useState(init.rivals);
  const [total, setTotal] = useState(init.total);
  const [stats, setStats] = useState(init.stats);
  const [streak, setStreak] = useState(init.streak);
  const [shared, setShared] = useState(init.shared);
  const [shareMsg, setShareMsg] = useState<string | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [callout, setCallout] = useState<{ id: number; text: string } | null>(null);
  const [ghostsOn, setGhostsOn] = useState(true);
  const [muted, setMuted] = useState(store.get('pg.muted') === '1');
  const [zoom, setZoom] = useState(1);
  const [tutored, setTutored] = useState(store.get('pg.tutored') === '1');
  const ghostsRef = useRef<GhostEntry[]>(offline ? [] : init.ghosts);
  const toastId = useRef(0);
  const othersCount = useMemo(() => init.ghosts.filter((g) => !g.self).length, [init.ghosts]);

  const toast = useCallback((node: ReactNode) => {
    const id = ++toastId.current;
    setToasts((t) => [...t.slice(-2), { id, node }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 2700);
  }, []);

  useEffect(() => {
    sfx.muted = muted;
  }, [muted]);

  const onFinish = useCallback(
    (f: FinishInfo) => {
      const result = simulateRound(course, f.shots);
      const marks = result.outcomes.map((o) => (o.sunk ? 'in' : o.splash ? 'wet' : 'ok') as 'in' | 'wet' | 'ok');
      if (f.sunk) {
        const text = scoreTerm(f.strokes, course.par);
        setCallout({ id: Date.now(), text: f.strokes === 1 ? 'Hole in one!' : `${text}!` });
        sfx.fanfare(f.strokes <= course.par);
      }
      if (!tutored) {
        store.set('pg.tutored', '1');
        setTutored(true);
      }
      setServer(null);
      setError(null);
      setShareMsg(null);
      setPublishMsg(null);
      window.setTimeout(() => setSummary({ strokes: f.strokes, ms: f.ms, sunk: f.sunk, marks }), f.sunk ? 1100 : 300);
      if (testing) {
        // the builder's proof: the latest round that dropped
        if (f.sunk) proofRef.current = encodeShots(f.shots);
        return;
      }
      if (practice) return;
      setPending(true);
      api
        .finish(init.board, encodeShots(f.shots))
        .then((res) => {
          if (!res.accepted) {
            setError("That round didn't check out with the clubhouse. Try again?");
            return;
          }
          setServer(res);
          setTop(res.top);
          setRivals(res.rivals);
          setTotal(res.total);
          setStats(res.stats);
          setStreak(res.streak);
          if (res.isPB && res.rank > 0) {
            // put your new best into the swarm so the next round races it
            const mine: GhostEntry = { userId: init.userId ?? 'me', username: init.username ?? 'you', rank: res.rank, strokes: res.strokes, timeMs: res.timeMs, shots: encodeShots(f.shots), self: true };
            ghostsRef.current = [...ghostsRef.current.filter((g) => !g.self), mine];
          }
        })
        .catch(() => setError('Could not reach the clubhouse. Your round is not saved.'))
        .finally(() => setPending(false));
    },
    [course, practice, testing, init.board, init.userId, init.username, tutored]
  );

  const onGhostSink = useCallback(
    (g: GhostEntry) => {
      if (g.self) toast(<>Your best ghost holed out in <b>{g.strokes}</b></>);
      else if (g.rank <= 3 || Math.random() < 0.35) toast(<><b>{g.username}</b> holed out in {g.strokes}</>);
    },
    [toast]
  );

  // build the round once per course
  useEffect(() => {
    const canvas = canvasRef.current;
    const input = inputRef.current;
    const tags = tagRef.current;
    if (!canvas || !input || !tags) return;
    const round = new Round({
      canvas,
      input,
      tagLayer: tags,
      course,
      ghosts: offline ? [] : ghostsRef.current,
      sfx,
      onHud: setHud,
      onStart: () => {
        if (!offline) void api.start(init.board).catch(() => undefined);
      },
      onFinish,
      onGhostSink,
    });
    roundRef.current = round;
    if (import.meta.env.DEV) Reflect.set(window, '__pg', { round, course });
    return () => {
      round.destroy();
      roundRef.current = null;
    };
    // onFinish/onGhostSink are stable per course; rebuilding the world on every callback change would reset play
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [course]);

  // keep callbacks fresh without rebuilding the scene
  useEffect(() => {
    roundRef.current?.setHandlers({ onFinish, onGhostSink });
  }, [onFinish, onGhostSink]);

  const again = () => {
    setSummary(null);
    setServer(null);
    setShareMsg(null);
    setCallout(null);
    setPublishMsg(null);
    roundRef.current?.reset(offline ? [] : ghostsRef.current);
  };

  const share = () => {
    setShareMsg('Posting…');
    api
      .share(init.board)
      .then((r) => {
        setShareMsg(r.message);
        if (r.commentPosted) setShared(true);
      })
      .catch((e: unknown) => setShareMsg(e instanceof Error ? e.message : 'Could not post right now'));
  };

  const post = () => {
    const shots = proofRef.current;
    if (!testSpec || !shots) return;
    setPublishing(true);
    setPublishMsg(null);
    api
      .publish(testSpec, shots)
      .then((r) => {
        setBuildsLeft(r.buildsLeft);
        setPublishMsg('Posted! Opening your hole…');
        try {
          localStorage.removeItem(DRAFT_KEY);
        } catch {
          /* private mode */
        }
        window.setTimeout(() => navigateTo(r.url), 700);
      })
      .catch((e: unknown) => {
        setPublishMsg(e instanceof Error ? e.message : 'Could not post right now. Try again in a minute.');
        setPublishing(false);
      });
  };

  const switchTo = (toPractice: boolean) => {
    setSummary(null);
    setServer(null);
    setCallout(null);
    setPractice(toPractice);
  };

  const fsOk = typeof document !== 'undefined' && document.fullscreenEnabled;
  const toggleFs = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen().catch(() => undefined);
  };

  const over = hud.strokes > course.par;
  const showHint = !summary && hud.phase === 'ready' && ((!hud.started && hud.strokes === 0) || hud.idle > 9);
  const ghostCount = offline ? 0 : othersCount;
  const locked = init.locked && !offline;
  const eyebrow = testing
    ? `Test putt · par ${course.par}`
    : practice
      ? `Practice · par ${course.par}`
      : init.hole
        ? `Par ${course.par} · u/${init.hole.author}`
        : `${locked ? `#${init.dayNumber} · closed` : `Hole #${init.dayNumber}`} · par ${course.par}`;

  return (
    <div className="stage">
      <canvas ref={canvasRef} />
      <div className="input-layer" ref={inputRef} />
      <div className="tag-layer" ref={tagRef} />

      <div className="hud">
        <div className="hole-plate">
          <div className="plate title">
            <div className="eyebrow">{eyebrow}</div>
            <div className="hole-name">{course.name}</div>
          </div>
          <div className="plate score-plate num">
            <div>
              <div className="label">Strokes</div>
              <div className={`value${over ? ' over' : ''}`}>{hud.strokes}</div>
            </div>
            <div className="rule" />
            <div>
              <div className="label">Time</div>
              <div className="value">{formatClock(hud.ms)}</div>
            </div>
          </div>
        </div>

        <div className="top-right">
          {init.username && (
            <div className="plate user-pill">
              {init.snoovatar ? <img src={init.snoovatar} alt="" /> : <span className="avatar" />}
              <span>u/{init.username}</span>
            </div>
          )}
          {!offline && (
            <button className="coin" onClick={() => setBoard(true)} aria-label="Leaderboard">
              <Trophy />
            </button>
          )}
          {offline && (
            <button
              className="coin"
              style={{ background: '#fff' }}
              onClick={() => (test ? test.onEdit() : switchTo(false))}
              aria-label={testing ? 'Back to the builder' : "Back to today's hole"}
            >
              <span style={{ color: 'var(--ink)', display: 'grid' }}>
                <Close />
              </span>
            </button>
          )}
        </div>

        <div className="tool-stack">
          {!offline && ghostCount > 0 && (
            <button
              className="plate tool tool-single"
              aria-label={ghostsOn ? 'Hide ghosts' : 'Show ghosts'}
              onClick={() => setGhostsOn(roundRef.current?.toggleGhosts() ?? true)}
            >
              <GhostIcon off={!ghostsOn} />
            </button>
          )}
          <button
            className="plate tool tool-single"
            aria-label={muted ? 'Sound on' : 'Sound off'}
            onClick={() => {
              const m = !muted;
              setMuted(m);
              store.set('pg.muted', m ? '1' : '0');
            }}
          >
            <Speaker off={muted} />
          </button>
          <div className="plate zoom">
            <button
              className="tool"
              aria-label="Zoom in"
              disabled={zoom >= 2.79}
              onClick={() => {
                roundRef.current?.zoom(1.4);
                setZoom(roundRef.current?.world.zoom ?? 1);
              }}
            >
              <Plus />
            </button>
            <button
              className="tool"
              aria-label="Zoom out"
              disabled={zoom <= 1}
              onClick={() => {
                roundRef.current?.zoom(1 / 1.4);
                setZoom(roundRef.current?.world.zoom ?? 1);
              }}
            >
              <Minus />
            </button>
          </div>
          {fsOk && (
            <button className="plate tool tool-single" aria-label="Fullscreen" onClick={toggleFs}>
              <Expand />
            </button>
          )}
        </div>

        {showHint && (
          <div className="plate hint">
            Press anywhere, pull back, release to putt
            {!hud.started && ghostCount > 0 && (
              <div style={{ fontSize: 12, color: 'var(--ink-soft)', marginTop: 3 }}>
                {ghostCount} ghost{ghostCount === 1 ? '' : 's'} tee off when you do
              </div>
            )}
            {!hud.started && practice && <div style={{ fontSize: 12, color: 'var(--ink-soft)', marginTop: 3 }}>Time the windmill. Mind the brook.</div>}
            {!hud.started && testing && <div style={{ fontSize: 12, color: 'var(--ink-soft)', marginTop: 3 }}>Hole it out once to post it.</div>}
          </div>
        )}

        <div className="toast-stack">
          {toasts.map((t) => (
            <div key={t.id} className="toast">
              {t.node}
            </div>
          ))}
          {hud.phase === 'splash' && <div className="toast">Splash! +1 stroke</div>}
        </div>
        {callout && (
          <div key={callout.id} className="callout">
            {callout.text}
          </div>
        )}
      </div>

      {summary && (
        <Scorecard
          mode={mode}
          course={course}
          day={init.day}
          author={init.hole?.author ?? null}
          summary={summary}
          server={server}
          pending={pending}
          error={error}
          streak={streak}
          shared={shared}
          loggedIn={init.loggedIn}
          locked={locked}
          shareMsg={shareMsg}
          onAgain={again}
          onShare={share}
          onBoard={() => setBoard(true)}
          onPractice={offline ? null : () => switchTo(true)}
          onBuild={testing ? null : onBuild}
          publish={
            test
              ? {
                  subreddit: subredditName(),
                  canPost: init.loggedIn && buildsLeft > 0,
                  blocked: !init.loggedIn ? 'Log in to Reddit to post your hole.' : buildsLeft <= 0 ? "You've posted 5 holes today. Come back tomorrow to post this one." : null,
                  busy: publishing,
                  message: publishMsg,
                  onPost: post,
                  onEdit: test.onEdit,
                }
              : null
          }
          onToday={
            practice
              ? () => switchTo(false)
              : locked && init.todayPostUrl
                ? () => {
                    if (init.todayPostUrl) navigateTo(init.todayPostUrl);
                  }
                : null
          }
        />
      )}

      {board && (
        <Leaderboard
          title={init.hole ? `u/${init.hole.author}'s hole` : "Today's hole"}
          top={top}
          rivals={rivals}
          total={total}
          stats={stats}
          par={course.par}
          meId={init.userId}
          onClose={() => setBoard(false)}
        />
      )}
    </div>
  );
};

type Screen = 'play' | 'build' | 'test';

const startsInBuilder = (): boolean => document.getElementById('root')?.dataset.start === 'build' || new URLSearchParams(location.search).has('build');

const App = () => {
  const [init, setInit] = useState<InitResponse | null>(null);
  const [failed, setFailed] = useState(false);
  const [builderEntry] = useState(startsInBuilder);
  const [screen, setScreen] = useState<Screen>(builderEntry ? 'build' : 'play');
  const [draft, setDraft] = useState<Draft>(loadDraft);
  const [testSpec, setTestSpec] = useState<HoleSpec | null>(null);
  useEffect(() => {
    api.init().then(setInit, () => setFailed(true));
  }, []);
  if (!init)
    return (
      <div className="loading">
        <div>
          <div className="ball" />
          {failed ? 'Could not reach the course. Pull to refresh.' : 'Mowing the greens…'}
        </div>
      </div>
    );
  if (screen === 'build')
    return (
      <Builder
        draft={draft}
        onChange={setDraft}
        onTest={(spec) => {
          setTestSpec(spec);
          setScreen('test');
        }}
        onClose={builderEntry ? null : () => setScreen('play')}
        buildsLeft={init.buildsLeft}
        loggedIn={init.loggedIn}
      />
    );
  if (screen === 'test' && testSpec) return <Game key="test" init={init} test={{ spec: testSpec, onEdit: () => setScreen('build') }} onBuild={() => setScreen('build')} />;
  return <Game key="play" init={init} test={null} onBuild={() => setScreen('build')} />;
};

const root = document.getElementById('root');
if (root)
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
