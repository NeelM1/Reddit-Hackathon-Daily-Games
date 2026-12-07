import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FinalSummary, ShiftResponse, TrayAction, TrayResult } from '../shared/api';
import { STATUS_EMOJI, STATUS_POINTS } from '../shared/rules';
import { Hud, Modal, RulesCard, RulesList } from './components/Panels';
import { SearchBin, type BinMark } from './components/SearchBin';
import { XrayView, type Mark, type ScanMode } from './components/XrayView';
import { decide, loadShift, share } from './lib/api';

type Phase = 'triage' | 'search' | 'verdict' | 'summary';

const MODES: readonly { id: ScanMode; label: string; sub: string; led: string; key: string }[] = [
  { id: 'full', label: 'Full', sub: 'Dual-energy', led: '#e6edf3', key: '1' },
  { id: 'organic', label: 'Organic', sub: 'Liquids · gels', led: '#FF8C1A', key: '2' },
  { id: 'metal', label: 'Metal', sub: 'Blades · cells', led: '#3B82F6', key: '3' },
  { id: 'invert', label: 'Invert + Grid', sub: 'Measure', led: '#e6edf3', key: '4' },
];

const STATUS_STYLE = {
  perfect: { title: 'CLEAR', color: 'text-inorganic', border: 'border-inorganic', flash: 'animate-flash-green' },
  warning: { title: 'WARNING', color: 'text-amber', border: 'border-amber', flash: '' },
  breach: { title: 'SECURITY BREACH', color: 'text-alert', border: 'border-alert', flash: 'animate-flash-red' },
} as const;

export const App = () => {
  const [data, setData] = useState<ShiftResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<TrayResult[]>([]);
  const [idx, setIdx] = useState(0);
  const [phase, setPhase] = useState<Phase>('triage');
  const [mode, setMode] = useState<ScanMode>('full');
  const [tagged, setTagged] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [final, setFinal] = useState<FinalSummary | null>(null);
  const [showRules, setShowRules] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [shared, setShared] = useState(false);

  useEffect(() => {
    loadShift()
      .then((d) => {
        setData(d);
        const done = d.progress?.results ?? [];
        setResults(done);
        setShared(d.progress?.shared ?? false);
        if (done.length >= 5) setPhase('summary');
        else setIdx(done.length);
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Could not load the shift.'));
  }, []);

  const tray = data?.trays[idx];
  const last = results.find((r) => r.index === idx) ?? null;

  const flash = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2600);
  };

  const submit = useCallback(
    async (action: TrayAction) => {
      if (!data || busy) return;
      setBusy(true);
      try {
        const res = await decide({ date: data.date, trayIndex: idx, action, confiscatedItemIds: action === 'search' ? [...tagged] : [] });
        setResults((rs) => [...rs.filter((r) => r.index !== idx), res.result]);
        if (res.final) setFinal(res.final);
        setPhase('verdict');
      } catch (e) {
        flash(e instanceof Error ? e.message : 'Network error');
      } finally {
        setBusy(false);
      }
    },
    [data, busy, idx, tagged],
  );

  const next = useCallback(() => {
    setLeaving(true);
    window.setTimeout(() => {
      setLeaving(false);
      setTagged(new Set());
      setSelected(null);
      setMode('full');
      if (idx >= 4) setPhase('summary');
      else {
        setIdx(idx + 1);
        setPhase('triage');
      }
    }, 400);
  }, [idx]);

  const onBinSelect = (uid: string) => {
    if (phase !== 'search') return;
    if (selected === uid) {
      setTagged((t) => {
        const n = new Set(t);
        if (n.has(uid)) n.delete(uid);
        else n.add(uid);
        return n;
      });
    } else setSelected(uid);
  };
  const toggleTag = (uid: string) =>
    setTagged((t) => {
      const n = new Set(t);
      if (n.has(uid)) n.delete(uid);
      else n.add(uid);
      return n;
    });

  // keyboard: 1-4 modes, C clear, P pull, Enter release / next
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      if (phase === 'triage') {
        const m = MODES.find((x) => x.key === e.key);
        if (m) setMode(m.id);
        if (e.key === 'c' || e.key === 'C') void submit('clear');
        if (e.key === 'p' || e.key === 'P') setPhase('search');
      } else if (phase === 'search') {
        if (e.key === 'Enter') void submit('search');
        if ((e.key === ' ' || e.key === 'x') && selected) {
          e.preventDefault();
          toggleTag(selected);
        }
        if (e.key === 'Escape') setPhase('triage');
      } else if (phase === 'verdict' && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        next();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, submit, next, selected]);

  const xrayMarks: Mark[] = useMemo(() => {
    if (phase !== 'verdict' || !last) return [];
    return [
      ...last.contraband.map((c): Mark => ({ uid: c.uid, kind: last.missedItems.some((m) => m.uid === c.uid) ? 'missed' : 'contraband' })),
      ...last.falseConfiscations.map((f): Mark => ({ uid: f.uid, kind: 'false' })),
    ];
  }, [phase, last]);

  const binMarks: BinMark[] = useMemo(() => {
    if (phase !== 'verdict' || !last) return [];
    return [
      ...last.contraband.map((c): BinMark => ({ uid: c.uid, kind: last.missedItems.some((m) => m.uid === c.uid) ? 'missed' : 'contraband' })),
      ...last.falseConfiscations.map((f): BinMark => ({ uid: f.uid, kind: 'false' })),
    ];
  }, [phase, last]);

  if (error)
    return (
      <div className="grid h-full place-items-center p-6 text-center">
        <div>
          <p className="label text-alert">Scanner offline</p>
          <p className="mt-2 text-[13px] text-ink-soft">{error}</p>
        </div>
      </div>
    );
  if (!data || !tray)
    return (
      <div className="grid h-full place-items-center">
        <p className="label animate-pulse text-ink-soft">Warming up the scanner…</p>
      </div>
    );

  const streak = final?.streak.current ?? data.streak.current;
  const selItem = tray.items.find((i) => i.uid === selected) ?? null;
  const showBin = phase === 'search' || (phase === 'verdict' && last?.action === 'search');

  return (
    <div className="flex h-full flex-col">
      <Hud number={data.number} date={data.date} current={phase === 'summary' ? 5 : idx} results={results} username={data.username} streak={streak} onRules={() => setShowRules(true)} />

      {phase === 'summary' ? (
        <Summary data={data} results={results} final={final} shared={shared} onShared={() => setShared(true)} flash={flash} />
      ) : (
        <main className="flex min-h-0 flex-1 gap-3 p-2 sm:p-3">
          <RulesCard />
          <section className="flex min-w-0 flex-1 flex-col gap-2">
            {/* monitor */}
            <div className="relative rounded-2xl border border-line bg-bezel p-2 shadow-[inset_0_2px_0_rgba(255,255,255,0.04),0_18px_40px_-20px_rgba(0,0,0,0.9)] sm:p-3">
              <div className="mb-1.5 flex items-center justify-between px-1 text-[10px] text-ink-faint">
                <span className="label text-[11px] text-ink-soft">
                  {showBin ? 'Physical search' : 'X-ray'} · Tray {idx + 1} of 5
                </span>
                <span className="truncate pl-2">{tray.bag.name}</span>
              </div>
              <div className={`relative mx-auto aspect-[16/10] w-full max-w-[calc((100vh-230px)*1.6)] overflow-hidden rounded-lg border border-black ${phase === 'verdict' && last ? STATUS_STYLE[last.status].flash : ''}`}>
                <div key={idx} className={`absolute inset-0 ${leaving ? 'animate-belt-out' : 'animate-belt-in'}`}>
                  {showBin ? (
                    <SearchBin tray={tray} tagged={phase === 'verdict' ? new Set(last?.confiscated ?? []) : tagged} selected={phase === 'search' ? selected : null} onSelect={phase === 'search' ? onBinSelect : undefined} marks={binMarks} className="h-full w-full" />
                  ) : (
                    <div className={`crt sweep relative h-full w-full ${mode === 'invert' ? 'light' : ''}`}>
                      <XrayView tray={tray} mode={mode} marks={xrayMarks} measure={mode === 'invert' && phase === 'triage'} className="h-full w-full" />
                    </div>
                  )}
                </div>
                {!showBin && (
                  <>
                    <Corner className="left-1.5 top-1.5" />
                    <Corner className="right-1.5 top-1.5 rotate-90" />
                    <Corner className="bottom-1.5 right-1.5 rotate-180" />
                    <Corner className="bottom-1.5 left-1.5 -rotate-90" />
                    <div className={`pointer-events-none absolute right-3 top-2 z-10 text-[10px] ${mode === 'invert' ? 'text-slate-700' : 'text-ink-soft'}`}>
                      {MODES.find((m) => m.id === mode)!.label.toUpperCase()} {mode === 'invert' && phase === 'triage' ? '· drag to measure' : ''}
                    </div>
                  </>
                )}
                {phase === 'verdict' && last && <VerdictCard result={last} onNext={next} isLast={idx >= 4} />}
              </div>
            </div>

            {/* control deck */}
            {phase === 'triage' && (
              <div className="flex flex-col gap-2 rounded-2xl border border-line bg-console p-2 sm:flex-row sm:items-stretch sm:p-3">
                <div className="grid flex-1 grid-cols-4 gap-1.5 sm:gap-2" role="radiogroup" aria-label="Scanner mode">
                  {MODES.map((m) => (
                    <button key={m.id} type="button" role="radio" aria-checked={mode === m.id} aria-pressed={mode === m.id} onClick={() => setMode(m.id)} className="key flex flex-col items-start gap-1 px-2 py-2 text-left" style={{ ['--led' as string]: m.led }}>
                      <span className="flex w-full items-center justify-between">
                        <span className="led" />
                        <span className="hidden text-[9px] text-ink-faint sm:inline">{m.key}</span>
                      </span>
                      <span className="label text-[12px] leading-none sm:text-[13px]">{m.label}</span>
                      <span className="hidden text-[9.5px] text-ink-faint sm:block">{m.sub}</span>
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-2 sm:w-[330px]">
                  <button type="button" disabled={busy} onClick={() => void submit('clear')} className="key flex flex-col items-center justify-center gap-0.5 border border-inorganic/40 px-3 py-3 text-inorganic">
                    <span className="label text-[17px] leading-none">Clear tray</span>
                    <span className="text-[9.5px] text-ink-faint">send it through · C</span>
                  </button>
                  <button type="button" disabled={busy} onClick={() => setPhase('search')} className="key flex flex-col items-center justify-center gap-0.5 border border-amber/50 px-3 py-3 text-amber">
                    <span className="label text-[17px] leading-none">Pull for search</span>
                    <span className="text-[9.5px] text-ink-faint">stop the belt · P</span>
                  </button>
                </div>
              </div>
            )}

            {phase === 'search' && (
              <div className="flex flex-col gap-2 rounded-2xl border border-line bg-console p-2 sm:flex-row sm:p-3">
                <div className="min-h-[74px] flex-1 rounded-lg border border-line bg-bezel/70 p-2.5">
                  {selItem ? (
                    <div className="flex flex-wrap items-start justify-between gap-2 animate-rise">
                      <div className="min-w-0">
                        <p className="label text-[14px] text-ink">{selItem.name}</p>
                        <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-[11px]">
                          <dt className="text-ink-faint">Size</dt>
                          <dd className="text-ink-soft">
                            {(Math.max(selItem.w, selItem.h) / 10).toFixed(1)} × {(Math.min(selItem.w, selItem.h) / 10).toFixed(1)} cm
                          </dd>
                          {selItem.facts.map((f) => (
                            <FactRow key={f.k} k={f.k} v={f.v} />
                          ))}
                        </dl>
                      </div>
                      <button type="button" onClick={() => toggleTag(selItem.uid)} aria-pressed={tagged.has(selItem.uid)} className={`key shrink-0 px-3 py-2 ${tagged.has(selItem.uid) ? 'text-alert' : 'text-ink'}`}>
                        <span className="label text-[13px]">{tagged.has(selItem.uid) ? '✕ Untag' : '⚑ Confiscate'}</span>
                      </button>
                    </div>
                  ) : (
                    <p className="text-[11.5px] leading-relaxed text-ink-soft">
                      Tap an item to inspect its tag. Tap it again (or press <b>Confiscate</b>) to tag it. Tag <b>every</b> prohibited item, nothing else, then release the tray.
                    </p>
                  )}
                </div>
                <div className="grid grid-cols-[1fr_2fr] gap-2 sm:w-[300px]">
                  <button type="button" onClick={() => setPhase('triage')} className="key px-2 py-2 text-ink-soft">
                    <span className="label text-[12px]">Back to X-ray</span>
                  </button>
                  <button type="button" disabled={busy} onClick={() => void submit('search')} className="key flex flex-col items-center justify-center border border-alert/50 px-3 py-2 text-alert">
                    <span className="label text-[17px] leading-none">Release tray</span>
                    <span className="mt-0.5 text-[9.5px] text-ink-faint">{tagged.size} tagged · Enter</span>
                  </button>
                </div>
              </div>
            )}
          </section>
        </main>
      )}

      {showRules && (
        <Modal title="TSA Rules" onClose={() => setShowRules(false)}>
          <RulesList />
        </Modal>
      )}
      {toast && <div className="fixed bottom-4 left-1/2 z-50 -translate-x-1/2 rounded-lg border border-line bg-console px-4 py-2 text-[12px] text-ink shadow-xl animate-rise">{toast}</div>}
    </div>
  );
};

const FactRow = ({ k, v }: { k: string; v: string }) => (
  <>
    <dt className="text-ink-faint">{k}</dt>
    <dd className="text-ink-soft">{v}</dd>
  </>
);

const Corner = ({ className }: { className: string }) => (
  <svg viewBox="0 0 20 20" className={`pointer-events-none absolute z-10 size-4 ${className}`} aria-hidden="true">
    <path d="M1 12V1h11M1 5h3M5 1v3" fill="none" stroke="#7dd3fc" strokeOpacity="0.7" strokeWidth="1.4" />
  </svg>
);

const VerdictCard = ({ result, onNext, isLast }: { result: TrayResult; onNext: () => void; isLast: boolean }) => {
  const s = STATUS_STYLE[result.status];
  const allowed = result.falseConfiscations;
  return (
    <div className="absolute inset-x-2 bottom-2 z-20 animate-rise sm:inset-x-auto sm:right-3 sm:w-[340px]">
      <div className={`rounded-xl border-2 ${s.border} bg-console/95 p-3 shadow-2xl backdrop-blur`}>
        <div className="flex items-center justify-between">
          <span className={`label text-[18px] ${s.color}`}>
            {STATUS_EMOJI[result.status]} {s.title}
          </span>
          <span className="text-[11px] text-ink-faint">+{STATUS_POINTS[result.status]}</span>
        </div>
        <p className="mt-1 text-[11.5px] leading-snug text-ink">{result.explanation}</p>
        {(result.contraband.length > 0 || allowed.length > 0) && (
          <ul className="mt-2 max-h-[96px] space-y-1 overflow-y-auto text-[10.5px] leading-snug">
            {result.contraband.map((c) => (
              <li key={c.uid} className="text-ink-soft">
                <span className={result.missedItems.some((m) => m.uid === c.uid) ? 'text-alert' : 'text-inorganic'}>■</span> {c.reason}
              </li>
            ))}
            {allowed.map((c) => (
              <li key={c.uid} className="text-ink-soft">
                <span className="text-amber">■</span> {c.reason}
              </li>
            ))}
          </ul>
        )}
        <button type="button" onClick={onNext} className="key mt-2.5 w-full py-2 text-ink" autoFocus>
          <span className="label text-[14px]">{isLast ? 'End shift' : 'Next tray ▸'}</span>
        </button>
      </div>
    </div>
  );
};

interface SummaryProps {
  data: ShiftResponse;
  results: readonly TrayResult[];
  final: FinalSummary | null;
  shared: boolean;
  onShared: () => void;
  flash: (m: string) => void;
}

const Summary = ({ data, results, final, shared, onShared, flash }: SummaryProps) => {
  const sorted = [...results].sort((a, b) => a.index - b.index);
  const score = final?.score ?? data.progress?.score ?? sorted.reduce((s, r) => s + STATUS_POINTS[r.status], 0);
  const streak = final?.streak.current ?? data.streak.current;
  const lb = final?.leaderboard ?? data.leaderboard;
  const players = final?.players ?? data.players;
  const rank = final?.rank ?? data.progress?.rank ?? null;
  const row = sorted.map((r) => STATUS_EMOJI[r.status]).join(' ');
  const [posting, setPosting] = useState(false);
  const grade = score === 100 ? 'Flawless shift' : score >= 80 ? 'Sharp eyes' : score >= 50 ? 'Shaky shift' : 'Supervisor wants a word';

  const post = async () => {
    setPosting(true);
    try {
      const r = await share(data.date);
      flash(r.message);
      onShared();
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Could not post');
    } finally {
      setPosting(false);
    }
  };

  return (
    <main className="flex-1 overflow-y-auto p-3">
      <div className="mx-auto flex max-w-2xl flex-col gap-3 animate-rise">
        <section className="rounded-2xl border border-line bg-console p-4 text-center">
          <p className="label text-[12px] text-ink-faint">End of shift #{data.number}</p>
          <p className="mt-1 font-display text-[56px] font-bold leading-none text-ink">
            {score}
            <span className="text-[24px] text-ink-faint">/100</span>
          </p>
          <p className="label mt-1 text-[14px] text-amber">{grade}</p>
          <p className="mt-3 text-[30px] tracking-[0.2em]" aria-label="Tray results">
            {row}
          </p>
          <p className="mt-2 text-[12px] text-ink-soft">
            🔥 Streak {streak}
            {rank ? ` · #${rank} of ${players} screeners this shift` : ''}
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <button type="button" onClick={() => void post()} disabled={posting || shared || !data.username} className="key border border-metal/50 px-5 py-2.5 text-metal">
              <span className="label text-[15px]">{shared ? 'Report posted ✓' : posting ? 'Posting…' : 'Post shift report'}</span>
            </button>
          </div>
          {!data.username && <p className="mt-2 text-[11px] text-ink-faint">Log in to Reddit to save your streak and post your report.</p>}
          <p className="mt-3 rounded bg-bezel px-2 py-1.5 font-mono text-[11px] text-ink-soft">
            Clearance #{data.number} — Score: {score}/100 | {row.replace(/ /g, '')} | 🔥 Streak: {streak}
          </p>
        </section>

        <section className="rounded-2xl border border-line bg-console p-3">
          <h3 className="label mb-2 text-[13px] text-ink-soft">Shift log</h3>
          <ol className="space-y-1.5">
            {sorted.map((r) => (
              <li key={r.index} className="flex gap-2 rounded-lg bg-bezel/70 p-2 text-[11.5px] leading-snug">
                <span>{STATUS_EMOJI[r.status]}</span>
                <span className="text-ink-faint">T{r.index + 1}</span>
                <span className="text-ink-soft">
                  {r.explanation}
                  <span className="block text-[10.5px] text-ink-faint">{data.trays[r.index]?.bag.name}</span>
                </span>
              </li>
            ))}
          </ol>
        </section>

        <section className="rounded-2xl border border-line bg-console p-3">
          <h3 className="label mb-2 text-[13px] text-ink-soft">This shift&apos;s top screeners</h3>
          {lb.length ? (
            <ol className="space-y-1 text-[12px]">
              {lb.map((e) => (
                <li key={e.username} className={`flex justify-between rounded px-2 py-1 ${e.username === data.username ? 'bg-metal/15 text-ink' : 'text-ink-soft'}`}>
                  <span>
                    #{e.rank} u/{e.username}
                  </span>
                  <span>{e.score}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-[12px] text-ink-faint">No finished shifts yet. You could be first.</p>
          )}
          <p className="mt-3 text-center text-[11px] text-ink-faint">A new shift starts every 12 hours (00:00 and 12:00 UTC).</p>
        </section>
      </div>
    </main>
  );
};
