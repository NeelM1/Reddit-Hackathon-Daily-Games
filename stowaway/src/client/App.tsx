import { useCallback, useEffect, useState } from 'react';
import type { InitResponse } from '../shared/api';
import { verifyPack, type RuleStatus } from '../shared/engine/constraints';
import { slotLabel, type SlotKey } from '../shared/engine/dates';
import { generatePuzzle, type GeneratedPuzzle } from '../shared/engine/generator';
import type { Placement } from '../shared/engine/geometry';
import { loadInit, markHelpSeen, seenHelp, shareToThread, submitPack, type Mode } from './lib/api';
import { Header } from './components/Header';
import { Archive, HowToPlay } from './components/Modals';
import { Play } from './components/Play';
import { Result } from './components/Result';

interface PracticeRun {
  date: SlotKey;
  puzzle: GeneratedPuzzle;
  run: number;
  result: { placements: Placement[]; passed: boolean; results: RuleStatus[]; elapsedMs: number } | null;
}

const initialDate = (): SlotKey | undefined => new URLSearchParams(location.search).get('date') ?? undefined;

export const App = () => {
  const [state, setState] = useState<{ init: InitResponse; mode: Mode } | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [practice, setPractice] = useState<PracticeRun | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [modal, setModal] = useState<'help' | 'archive' | null>(null);

  useEffect(() => {
    loadInit(initialDate())
      .then((s) => {
        setState(s);
        if (!s.init.userState && !seenHelp()) setModal('help');
      })
      .catch(() => setLoadError(true));
  }, []);

  const closeModal = useCallback(() => {
    if (modal === 'help') markHelpSeen();
    setModal(null);
  }, [modal]);

  if (loadError) {
    return <p className="p-10 text-center font-serif text-xl">The case is stuck shut. Try reopening the post.</p>;
  }
  if (!state) {
    return (
      <div className="grid h-full place-items-center">
        <p className="label-caps animate-pulse text-ink-faint">Unzipping the case…</p>
      </div>
    );
  }

  const { init, mode } = state;

  const packToday = async (placements: Placement[], elapsedMs: number) => {
    setBusy(true);
    setError(null);
    const out = await submitPack(mode, { date: init.date, placements, elapsedMs });
    setBusy(false);
    if (!out.ok) {
      setError(out.message);
      return;
    }
    const r = out.res;
    setState({
      mode,
      init: {
        ...init,
        userState: r.record,
        solution: r.solution,
        streak: r.streak,
        leaderboard: r.leaderboard,
        players: init.players + (r.passed ? 1 : 0),
      },
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const packPractice = (placements: Placement[], elapsedMs: number) => {
    if (!practice) return;
    const v = verifyPack(practice.puzzle.items, practice.puzzle.constraints, placements);
    setPractice({ ...practice, result: { placements, passed: v.passed, results: v.results, elapsedMs } });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const share = async (): Promise<string> => {
    const res = await shareToThread(init.date);
    if (res.posted && init.userState) {
      setState({ mode, init: { ...init, userState: { ...init.userState, shared: true } } });
    }
    return res.message;
  };

  const startPractice = (date: SlotKey) => {
    setModal(null);
    setPractice({ date, puzzle: generatePuzzle(date), run: Date.now(), result: null });
    window.scrollTo({ top: 0 });
  };

  const header = (
    <Header
      number={practice ? practice.puzzle.number : init.puzzleNumber}
      streak={init.streak.current}
      username={init.username}
      practice={practice !== null}
      onHelp={() => setModal('help')}
      onArchive={() => setModal('archive')}
    />
  );

  let body;
  if (practice) {
    const { puzzle, result } = practice;
    body = result ? (
      <Result
        number={puzzle.number}
        items={puzzle.items}
        constraints={puzzle.constraints}
        placements={result.placements}
        solution={puzzle.solution}
        passed={result.passed}
        results={result.results}
        elapsedMs={result.elapsedMs}
        streak={null}
        rank={null}
        players={0}
        leaderboard={[]}
        username={init.username}
        practice
        canPostToThread={false}
        alreadyShared={false}
        onShare={async () => ''}
        onRetry={() => setPractice({ ...practice, run: Date.now(), result: null })}
        onBackToToday={() => setPractice(null)}
      />
    ) : (
      <Play
        key={`practice-${practice.date}-${practice.run}`}
        items={puzzle.items}
        constraints={puzzle.constraints}
        scope={`practice-${practice.date}-${practice.run}`}
        busy={false}
        error={null}
        onPack={packPractice}
      />
    );
  } else if (init.userState) {
    const rec = init.userState;
    body = (
      <Result
        number={init.puzzleNumber}
        items={init.puzzle.items}
        constraints={init.puzzle.constraints}
        placements={rec.placements}
        solution={init.solution}
        passed={rec.passed}
        results={rec.results}
        elapsedMs={rec.elapsedMs}
        streak={init.streak.current}
        rank={rec.rank}
        players={init.players}
        leaderboard={mode === 'reddit' ? init.leaderboard : []}
        username={init.username}
        practice={false}
        canPostToThread={mode === 'reddit'}
        alreadyShared={rec.shared}
        onShare={share}
      />
    );
  } else {
    body = (
      <Play
        key={init.date}
        items={init.puzzle.items}
        constraints={init.puzzle.constraints}
        scope={init.date}
        busy={busy}
        error={error}
        onPack={(p, ms) => void packToday(p, ms)}
      />
    );
  }

  return (
    <div className="relative min-h-full">
      {header}
      {practice && !practice.result && (
        <div className="mx-auto -mt-3 mb-4 flex max-w-[1180px] items-center gap-3 px-4 md:px-8">
          <span className="label-caps rounded-full bg-ink px-3 py-1 text-[10px] text-cream">Practice</span>
          <span className="text-[13px] text-ink-soft">Replaying {slotLabel(practice.date)}. This won&rsquo;t affect your streak.</span>
          <button type="button" onClick={() => setPractice(null)} className="ml-auto font-mono text-[12px] text-forest underline">
            Back to the latest case
          </button>
        </div>
      )}
      <main>{body}</main>
      <footer className="pb-6 text-center font-mono text-[10px] uppercase tracking-[0.2em] text-ink-faint">
        Item art: OpenMoji (CC BY-SA 4.0) · A new case every 12 hours · 00:00 &amp; 12:00 UTC
      </footer>
      {modal === 'help' && <HowToPlay onClose={closeModal} />}
      {modal === 'archive' && <Archive onPick={startPractice} onClose={closeModal} />}
    </div>
  );
};
