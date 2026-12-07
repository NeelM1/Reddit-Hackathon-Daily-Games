import { useEffect, useRef, useState } from 'react';
import type { Op, Step } from '../../shared/solver';
import { glyph, stepText } from '../../shared/share';

/* ───────── the display ───────── */

export const TargetScreen = ({
  value,
  rolling = false,
  hit = false,
  size = 'lg',
  onLanded,
}: {
  value: number | null;
  rolling?: boolean;
  hit?: boolean;
  size?: 'lg' | 'md';
  onLanded?: () => void;
}) => {
  const [shown, setShown] = useState<number | null>(rolling ? 100 : value);
  const landed = useRef(onLanded);
  landed.current = onLanded;

  useEffect(() => {
    if (!rolling) {
      setShown(value);
      return;
    }
    // The random-number generator: it spins fast, slows, then settles on the target.
    let i = 0;
    let t: ReturnType<typeof setTimeout>;
    const spin = () => {
      i++;
      if (i >= 16) {
        setShown(value);
        landed.current?.();
        return;
      }
      setShown(101 + Math.floor(Math.random() * 899));
      t = setTimeout(spin, 24 + i * i * 1.05);
    };
    spin();
    return () => clearTimeout(t);
  }, [rolling, value]);

  return (
    <div className={`bezel ${size === 'lg' ? 'w-[min(58%,250px)]' : 'w-[min(52%,200px)]'}`}>
      <div className={`screen grid place-items-center ${size === 'lg' ? 'h-[clamp(62px,19vw,92px)]' : 'h-[clamp(52px,15vw,72px)]'}`}>
        <span
          className={`screen-digits tnum leading-none ${hit ? 'flash' : ''} ${size === 'lg' ? 'text-[clamp(46px,15vw,74px)]' : 'text-[clamp(38px,12vw,58px)]'}`}
          aria-label={shown === null ? 'Target hidden' : `Target ${shown}`}
        >
          {shown === null ? <span className="opacity-30">000</span> : shown}
        </span>
      </div>
    </div>
  );
};

/* ───────── the six slots ───────── */

export type TileKind = 'dealt' | 'made';

const fontFor = (n: number | null) => {
  const len = n === null ? 1 : String(n).length;
  return len <= 2 ? 'text-[clamp(30px,10.4vw,52px)]' : len === 3 ? 'text-[clamp(23px,7.6vw,40px)]' : len === 4 ? 'text-[clamp(18px,5.8vw,31px)]' : 'text-[clamp(14px,4.4vw,23px)]';
};

export const TileRow = ({
  slots,
  kinds,
  picked = null,
  declareSlot = null,
  back = false,
  dealing = false,
  shake = null,
  disabled = false,
  onTap,
}: {
  slots: (number | null)[];
  kinds: TileKind[];
  picked?: number | null;
  declareSlot?: number | null;
  back?: boolean;
  dealing?: boolean;
  shake?: { slot: number; key: number } | null;
  disabled?: boolean;
  onTap?: (i: number) => void;
}) => (
  <div className="grid grid-cols-6 gap-[clamp(5px,1.6vw,10px)]">
    {slots.map((n, i) => (
      <div key={i} className="slot aspect-[1/1.08]">
        {n !== null && (
          <button
            key={`${i}:${n}:${kinds[i]}:${shake?.slot === i ? shake.key : 0}`}
            type="button"
            disabled={disabled || back}
            onClick={() => onTap?.(i)}
            data-kind={back ? 'back' : kinds[i]}
            data-picked={picked === i}
            data-declare={declareSlot === i && picked !== i}
            aria-pressed={picked === i}
            aria-label={back ? 'Face-down tile' : `Tile ${n}`}
            className={`card tnum leading-none ${fontFor(n)} ${dealing ? 'deal' : ''} ${shake?.slot === i ? 'shake' : ''}`}
            style={dealing ? { animationDelay: `${i * 90}ms` } : undefined}
          >
            {back ? '' : n}
          </button>
        )}
      </div>
    ))}
  </div>
);

/* ───────── the gridded working board ───────── */

const RING = 'M8,30 C4,12 30,3 60,4 C95,5 116,14 114,30 C112,47 86,55 56,54 C26,53 6,46 9,26';

export const Workings = ({
  steps,
  pending,
  target,
  hint,
  note,
  noteKey,
  children,
}: {
  steps: Step[];
  pending: { a: number; op: Op | null } | null;
  target: number;
  hint: string | null;
  note: string | null;
  noteKey: number;
  children?: React.ReactNode;
}) => (
  <div className="gridpaper relative h-full overflow-hidden rounded-[2px]">
    <div className="pin absolute left-[22px] top-[13px]" />
    <div className="pin absolute right-[22px] top-[13px]" />
    <ol className="hand relative px-[clamp(18px,7vw,40px)] pt-[34px] text-[clamp(22px,6.6vw,28px)] font-bold leading-[34px]">
      {steps.map((s, i) => {
        const exact = s.r === target;
        return (
          <li key={`${i}:${stepText(s)}`} className="write tnum flex items-center whitespace-nowrap">
            <span>{s.a} {glyph(s.op)} {s.b} = </span>
            <span className="relative ml-2 inline-block">
              {s.r}
              {exact && (
                <svg className="penring pointer-events-none absolute -left-[16px] -top-[13px] h-[60px] w-[calc(100%+32px)]" viewBox="0 0 120 58" preserveAspectRatio="none" aria-hidden="true">
                  <path d={RING} fill="none" stroke="var(--color-redpen)" strokeWidth="3" strokeLinecap="round" />
                </svg>
              )}
            </span>
          </li>
        );
      })}
      {pending && (
        <li className="tnum whitespace-nowrap text-[#8c88a3]">
          {pending.a} {pending.op ? glyph(pending.op) : ''} <span className="inline-block w-[1.2em] border-b-2 border-dashed border-[#8c88a3] align-middle" />
        </li>
      )}
    </ol>
    {hint && !steps.length && (
      <p className="hand absolute inset-x-0 bottom-[30px] px-6 text-center text-[19px] leading-[26px] text-[#55507a]">{hint}</p>
    )}
    {note && (
      <p key={noteKey} className="hand write absolute inset-x-0 bottom-[8px] px-5 text-center text-[18px] font-bold leading-[24px] text-redpen" role="status">
        {note}
      </p>
    )}
    {children}
  </div>
);
