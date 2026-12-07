import { useEffect, useRef, useState, type FormEvent } from 'react';
import { MAX_GUESSES, type GuessRecord } from '../../shared/api';
import { MAX_CHARS, wordCount } from '../../shared/text';

export const tone = (score: number) =>
  score >= 95
    ? { fill: '#10B981', text: '#047857', label: 'match' }
    : score >= 80
      ? { fill: '#14B8A6', text: '#0F766E', label: 'very close' }
      : score >= 45
        ? { fill: '#F59E0B', text: '#B45309', label: 'warm' }
        : { fill: '#94A3B8', text: '#B91C1C', label: 'cold' };

/** The similarity pill: a track that fills to the score, colour-coded, with the number in mono. */
export const Pill = ({ score, width = 132, fresh }: { score: number; width?: number; fresh?: boolean }) => {
  const t = tone(score);
  const [shown, setShown] = useState(fresh ? 0 : score);
  useEffect(() => {
    if (!fresh) return setShown(score);
    let raf = 0;
    const t0 = performance.now();
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / 700);
      setShown(Math.round(score * (1 - (1 - k) ** 3)));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [score, fresh]);
  return (
    <div className="flex items-center gap-2" style={{ width }} title={`${score}% similar: ${t.label}`}>
      <div className="relative h-[9px] flex-1 overflow-hidden rounded-full bg-[#F1F1F3] ring-1 ring-inset ring-[#E4E4E7]">
        <div
          className={`absolute inset-y-0 left-0 rounded-full ${fresh ? 'fill' : ''}`}
          style={{ width: `${Math.max(3, score)}%`, background: t.fill }}
        />
      </div>
      <span className="mono w-[38px] text-right text-[12.5px] font-bold" style={{ color: t.text }}>
        {shown}%
      </span>
    </div>
  );
};

export const GuessRows = ({
  guesses,
  rowH,
  freshIndex,
  activeGhost,
  onPick,
}: {
  guesses: GuessRecord[];
  rowH: number;
  freshIndex: number | null;
  activeGhost: number | null;
  onPick: (i: number) => void;
}) => (
  <ol className="flex flex-col" aria-label="Your guesses">
    {Array.from({ length: MAX_GUESSES }, (_, i) => {
      const g = guesses[i];
      const active = activeGhost === i;
      return (
        <li key={i} className="border-b border-dashed border-[#E4E4E7] last:border-b-0" style={{ height: rowH }}>
          {g ? (
            <button
              type="button"
              className="grid h-full w-full grid-cols-[22px_1fr_auto] items-center gap-2 rounded-[4px] px-1 text-left hover:bg-[rgba(24,24,27,0.03)]"
              onClick={() => onPick(i)}
              aria-label={`Guess ${i + 1}: ${g.text}, ${g.score}% similar. Show its ghost strokes.`}
            >
              <span className="mono text-[11px] text-[#A1A1AA]">{i + 1}</span>
              <span className="flex min-w-0 items-center gap-1.5">
                <span className={`truncate text-[14px] ${g.score >= 95 ? 'font-semibold text-[#047857]' : 'text-ink'}`}>{g.text}</span>
                {active && <span className="h-[2px] w-3 flex-none rounded bg-ghost opacity-70" aria-hidden />}
              </span>
              <Pill score={g.score} fresh={freshIndex === i} />
            </button>
          ) : (
            <div className="grid h-full grid-cols-[22px_1fr] items-center gap-2 px-1">
              <span className="mono text-[11px] text-[#D4D4D8]">{i + 1}</span>
              <span className="h-px w-full bg-[repeating-linear-gradient(90deg,#E4E4E7_0_4px,transparent_4px_8px)]" />
            </div>
          )}
        </li>
      );
    })}
  </ol>
);

export const GuessBar = ({
  disabled,
  busy,
  onSubmit,
  error,
  guessNumber,
}: {
  disabled: boolean;
  busy: boolean;
  onSubmit: (text: string) => Promise<boolean>;
  error: string | null;
  guessNumber: number;
}) => {
  const [text, setText] = useState('');
  const [shake, setShake] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const n = wordCount(text);

  useEffect(() => {
    if (error) setShake((s) => s + 1);
  }, [error]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (disabled || busy || !text.trim()) return;
    if (await onSubmit(text)) setText('');
    input.current?.focus();
  };

  return (
    <form onSubmit={submit} className={`field flex h-[44px] items-center gap-2 pl-3 pr-1.5 ${shake ? 'shake' : ''}`} key={shake}>
      <input
        ref={input}
        value={text}
        onChange={(e) => setText(e.target.value.slice(0, MAX_CHARS))}
        disabled={disabled}
        placeholder={disabled ? 'Done for today' : guessNumber === 1 ? (window.innerWidth < 480 ? 'What was it told to draw?' : 'What was it told to draw? e.g. “a whale on wheels”') : 'Try another prompt'}
        aria-label="Your guess at the prompt"
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        enterKeyHint="go"
        className="min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-[#A1A1AA]"
      />
      {text && (
        <span className={`mono flex-none text-[11px] ${n > 5 ? 'text-cold' : 'text-[#A1A1AA]'}`} aria-live="polite">
          {n} {n === 1 ? 'word' : 'words'}
        </span>
      )}
      <button type="submit" className="btn-ink h-[32px] flex-none px-3.5 text-[14px]" disabled={disabled || busy || !text.trim()}>
        {busy ? 'Reading…' : `Guess ${guessNumber}/5`}
      </button>
    </form>
  );
};
