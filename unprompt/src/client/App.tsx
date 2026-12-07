import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { INK_HINT_AFTER, MAX_GUESSES, WORDS_HINT_AFTER, type InitResponse, type PlayRecord } from '../shared/api';
import { decodeInk } from '../shared/ink';
import { Drafting, type GhostInk } from './components/Drafting';
import { GuessBar, GuessRows } from './components/Guesses';
import { DrawerIcon, GhostIcon, HelpIcon, LockIcon, ReplayIcon, StreakIcon } from './components/Icons';
import { Archive, HowTo, ResultCard } from './components/Sheets';
import { guess as sendGuess, hint as sendHint, loadInit, share, subscribe, takePending, type Mode } from './lib/api';

const ROW_H = 26;
const SEEN_HELP = 'unp:seen-help';

const useViewport = () => {
  const [vp, setVp] = useState({ w: window.innerWidth, h: window.innerHeight });
  useEffect(() => {
    const on = () => setVp({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return vp;
};

const pad3 = (n: number) => String(n).padStart(3, '0');

export const App = () => {
  const [init, setInit] = useState<InitResponse | null>(null);
  const [mode, setMode] = useState<Mode>('local');
  const [play, setPlay] = useState<PlayRecord | null>(null);
  const [playKey, setPlayKey] = useState(0);
  const [ghost, setGhost] = useState<GhostInk | null>(null);
  const [ghostIndex, setGhostIndex] = useState<number | null>(null);
  const [showGhost, setShowGhost] = useState(true);
  const [fresh, setFresh] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [sheet, setSheet] = useState<'help' | 'archive' | null>(null);
  const [showGuesses, setShowGuesses] = useState(false);
  const toastTimer = useRef(0);
  const { w, h } = useViewport();

  const flash = useCallback((m: string) => {
    setToast(m);
    clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  const open = useCallback(async (key?: string) => {
    setSheet(null);
    const { init: i, mode: m } = await loadInit(key);
    setInit(i);
    setMode(m);
    setPlay(i.play);
    setGhost(null);
    setGhostIndex(null);
    setFresh(null);
    setError(null);
    setShowGuesses(false);
    // A finished puzzle opens fully inked; a live one plays the pen.
    setPlayKey(i.play && i.play.status !== 'playing' ? -1 : Date.now());
  }, []);

  useEffect(() => {
    const q = new URLSearchParams(location.search).get('key') ?? new URLSearchParams(location.search).get('date') ?? takePending();
    void open(q || undefined).then(() => {
      try {
        if (!localStorage.getItem(SEEN_HELP)) {
          localStorage.setItem(SEEN_HELP, '1');
          setSheet('help');
        }
      } catch {
        /* no storage: skip the first-run help */
      }
    });
  }, [open]);

  const inkCode = init?.puzzle.ink ?? '';
  const ink = useMemo(() => (inkCode ? decodeInk(inkCode) : []), [inkCode]);

  const showGhostFor = (rec: PlayRecord | null, i: number) => {
    const g = rec?.guesses[i];
    if (!g) return;
    if (!g.ghost) {
      setGhost(null);
      setGhostIndex(null);
      return;
    }
    setGhost({ ink: decodeInk(g.ghost), key: `${i}:${Date.now()}` });
    setGhostIndex(i);
    setShowGhost(true);
  };

  const onGuess = async (text: string): Promise<boolean> => {
    if (!init) return false;
    setBusy(true);
    setError(null);
    const r = await sendGuess(mode, init.puzzle.key, text);
    setBusy(false);
    if (!r.ok) {
      setError(r.message);
      flash(r.message);
      return false;
    }
    const res = r.res;
    setPlay(res.play);
    setInit({ ...init, hints: res.hints, reveal: res.reveal, stats: res.stats, streak: res.streak, history: res.history, play: res.play });
    const i = res.play.guesses.length - 1;
    setFresh(i);
    showGhostFor(res.play, i);
    if (res.play.status !== 'playing') {
      // let the ghost land, then replay the full target with the answer on screen
      window.setTimeout(() => setPlayKey(Date.now()), 1900);
    }
    if (res.flair) flash(`Flair set: ${res.flair}`);
    return true;
  };

  const onHint = async (which: 'words' | 'ink') => {
    if (!init) return;
    const r = await sendHint(mode, init.puzzle.key, which);
    if (!r.ok) return flash(r.message);
    setPlay(r.res.play);
    setInit({ ...init, hints: r.res.hints, play: r.res.play });
  };

  if (!init) {
    return (
      <main className="flex h-full items-center justify-center">
        <p className="mono text-[12px] text-pencil">loading the sheet…</p>
      </main>
    );
  }

  const guesses = play?.guesses ?? [];
  const done = !!play && play.status !== 'playing';
  const hints = init.hints;
  const n = guesses.length;
  const chrome = 48 + 10 + 10 + 44 + 8 + ROW_H * MAX_GUESSES + 14;
  const size = Math.max(200, Math.min(420, w - 40, h - chrome));
  const bottomH = 44 + 8 + ROW_H * MAX_GUESSES;
  const lastGhost = ghostIndex !== null ? guesses[ghostIndex] : null;
  const label = init.puzzle.practice ? `P${init.puzzle.number}` : `#${pad3(init.puzzle.number)}`;

  return (
    <main className="relative mx-auto flex h-full max-w-[600px] flex-col px-3" style={{ minHeight: 0 }}>
      {/* top bar */}
      <header className="flex h-[48px] flex-none items-center justify-between">
        <h1 className="flex items-baseline gap-2">
          <span className="text-[17px] font-bold tracking-[0.14em]">UNPROMPT</span>
          <span className="mono text-[14px] font-medium text-graphite">{label}</span>
        </h1>
        <div className="flex items-center gap-1.5">
          <span
            className="mono mr-1 flex items-center gap-1 text-[13px] font-medium text-graphite"
            title={`${init.streak.current} day streak (best ${init.streak.best})`}
            aria-label={`${init.streak.current} day streak`}
          >
            <StreakIcon width={16} height={16} />
            {init.streak.current}
          </span>
          <button type="button" className="tool" onClick={() => setSheet('archive')} aria-label="Archive and practice">
            <DrawerIcon />
          </button>
          <button type="button" className="tool" onClick={() => setSheet('help')} aria-label="How to play">
            <HelpIcon />
          </button>
        </div>
      </header>

      {/* the sheet */}
      <section className="flex flex-none justify-center pt-[10px]">
        <Drafting size={size} ink={ink} playKey={playKey} ghost={ghost} showGhost={showGhost}>
          {/* title block, top-left: revealed hints */}
          {(hints.wordCount !== null || hints.blanks || done) && (
            <div className="mono absolute left-[12px] top-[12px] max-w-[78%] rounded-[3px] border border-rule bg-[rgba(255,254,251,0.94)] px-2 py-1 text-[11px] leading-[1.45] text-graphite">
              {done && init.reveal ? (
                <div className="text-ink">
                  <span className="text-pencil">prompt </span>
                  {init.reveal}
                </div>
              ) : (
                hints.blanks && (
                  <div className="whitespace-pre-wrap break-words text-ink">
                    <span className="text-pencil">prompt </span>
                    {hints.blanks.join('   ')}
                  </div>
                )
              )}
              <div>
                {hints.wordCount !== null && (
                  <span>
                    <span className="text-pencil">words </span>
                    {hints.wordCount}
                  </span>
                )}
                {hints.strokeCount !== null && (
                  <span className="ml-3">
                    <span className="text-pencil">strokes </span>
                    {hints.strokeCount}
                  </span>
                )}
              </div>
            </div>
          )}

          {/* ghost caption */}
          {lastGhost && showGhost && (
            <p className="mono pointer-events-none absolute bottom-[52px] right-[12px] max-w-[70%] truncate text-right text-[10.5px] text-ghost">
              ghost: {lastGhost.ghostLabel && lastGhost.ghostLabel !== lastGhost.text ? `nearest drawing “${lastGhost.ghostLabel}”` : `“${lastGhost.text}”`}
            </p>
          )}

          {/* hint tags, bottom-left */}
          {!done && n > 0 && (
            <div className="absolute bottom-[10px] left-[10px] flex gap-1.5">
              {!hints.wordCount && (
                <button type="button" className="tag" disabled={n < WORDS_HINT_AFTER} onClick={() => onHint('words')}>
                  {n < WORDS_HINT_AFTER && <LockIcon />}Word count
                </button>
              )}
              {!hints.blanks && (
                <button type="button" className="tag" disabled={n < INK_HINT_AFTER} onClick={() => onHint('ink')}>
                  {n < INK_HINT_AFTER && <LockIcon />}Ink structure
                </button>
              )}
            </div>
          )}

          {/* tools, bottom-right */}
          <div className="absolute bottom-[10px] right-[10px] flex gap-1.5">
            {ghost && (
              <button
                type="button"
                className="tool"
                aria-pressed={showGhost}
                onClick={() => setShowGhost((s) => !s)}
                aria-label={showGhost ? 'Hide ghost strokes' : 'Show ghost strokes'}
                title={showGhost ? 'Hide ghost strokes' : 'Show ghost strokes'}
              >
                <GhostIcon />
              </button>
            )}
            <button type="button" className="tool" onClick={() => setPlayKey(Date.now())} aria-label="Replay the drawing" title="Replay">
              <ReplayIcon />
            </button>
          </div>
        </Drafting>
      </section>

      <div className="h-[10px] flex-none" />

      {/* bottom: guess input + history, or the result card */}
      <section className="mx-auto w-full flex-none" style={{ maxWidth: Math.max(size, 360) }}>
        {done && !showGuesses && init.reveal ? (
          <ResultCard
            init={init}
            play={play!}
            reveal={init.reveal}
            stats={init.stats}
            streak={init.streak}
            mode={mode}
            height={bottomH}
            onReplay={() => setPlayKey(Date.now())}
            onShowGuesses={() => setShowGuesses(true)}
            onArchive={() => setSheet('archive')}
            onShare={async () => {
              const r = await share(init.puzzle.key);
              flash(r.message);
              if (r.ok && play) setPlay({ ...play, shared: true });
            }}
            onSubscribe={async () => flash((await subscribe()).message)}
          />
        ) : (
          <>
            {done ? (
              <button type="button" className="btn-line mb-2 h-[44px] w-full text-[14px]" onClick={() => setShowGuesses(false)}>
                Back to the result
              </button>
            ) : (
              <div className="mb-2">
                <GuessBar disabled={done} busy={busy} onSubmit={onGuess} error={error} guessNumber={n + 1} />
              </div>
            )}
            <GuessRows guesses={guesses} rowH={ROW_H} freshIndex={fresh} activeGhost={showGhost ? ghostIndex : null} onPick={(i) => showGhostFor(play, i)} />
          </>
        )}
      </section>

      {toast && (
        <div role="status" className="sheet-in pointer-events-none absolute left-1/2 top-[54px] z-50 -translate-x-1/2 rounded-[5px] bg-ink px-3 py-1.5 text-[13px] text-paper">
          {toast}
        </div>
      )}

      {sheet === 'help' && <HowTo onClose={() => setSheet(null)} />}
      {sheet === 'archive' && (
        <Archive
          todayKey={init.today}
          current={init.puzzle.key}
          history={init.history}
          practiceCount={7}
          onPick={(k) => void open(k)}
          onClose={() => setSheet(null)}
        />
      )}
    </main>
  );
};
