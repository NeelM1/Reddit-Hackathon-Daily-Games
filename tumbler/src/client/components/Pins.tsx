import type { Attempt, PinReading, PinStatus } from '../../shared/combo';
import { MAX_TRIES } from '../../shared/combo';

const pad = (n: number) => String(n).padStart(2, '0');
const WORD: Record<PinStatus, string> = { locked: 'LOCKED', hot: 'HOT', warm: 'WARM', cold: 'COLD' };
const COLOR: Record<PinStatus, string> = { locked: '#248F59', hot: '#E08E26', warm: '#B08D3B', cold: '#6C7075' };
/** Pin height inside its housing: how far the reading lifted it toward the shear line. */
const LIFT: Record<PinStatus | 'idle', number> = { locked: 1, hot: 0.74, warm: 0.5, cold: 0.26, idle: 0.12 };

export const Chevron = ({ dir, size = 8 }: { dir: number; size?: number }) =>
  dir === 0 ? null : (
    <svg width={size} height={size} viewBox="0 0 10 10" aria-label={dir > 0 ? 'higher' : 'lower'} className="inline-block">
      <path d={dir > 0 ? 'M1 8 L5 2 L9 8 Z' : 'M1 2 L5 8 L9 2 Z'} fill="currentColor" />
    </svg>
  );

interface GaugeProps {
  index: number;
  value: number | null;
  live: number | null;
  reading: PinReading | null;
  locked: boolean;
  active: boolean;
  revealKey: number;
  onSelect: () => void;
}

const Gauge = ({ index, value, live, reading, locked, active, revealKey, onSelect }: GaugeProps) => {
  const status = reading?.status ?? null;
  const lift = LIFT[locked ? 'locked' : (status ?? 'idle')];
  const delay = `${index * 170}ms`;
  const shown = value ?? live;
  return (
    <button
      type="button"
      onClick={onSelect}
      disabled={locked}
      aria-label={`Pin ${index + 1}${value !== null ? `, set to ${value}` : ''}${status ? `, last reading ${WORD[status]}` : ''}`}
      className="flex min-w-0 flex-1 flex-col gap-1 text-left"
    >
      <span className="flex items-center gap-1.5 px-0.5 text-[10px] leading-none">
        <span className="led" data-s={locked ? 'locked' : (status ?? undefined)} style={{ transitionDelay: delay }} />
        <span className="dymo" data-tilt={index === 1 ? 'r' : 'l'}>PIN {index + 1}</span>
        {status && (
          <span className="ml-auto flex items-center gap-0.5 font-mono font-bold tracking-wider" style={{ color: COLOR[locked ? 'locked' : status] }}>
            {WORD[locked ? 'locked' : status]}
            {!locked && <Chevron dir={reading!.dir} />}
          </span>
        )}
      </span>
      <span
        className="well relative flex h-[62px] items-stretch overflow-hidden rounded-[4px]"
        style={active ? { borderColor: '#C89B3C', boxShadow: 'inset 0 2px 5px rgb(0 0 0 / .65), 0 0 0 2px rgb(200 155 60 / .45)' } : undefined}
      >
        {/* pin chamber */}
        <span className="relative ml-2 w-[14px] flex-none">
          <span className="absolute inset-x-0 top-[7px] h-px bg-[#C89B3C]/70" />
          <span
            key={revealKey}
            className={revealKey ? 'pin-jolt absolute inset-x-[1px] bottom-0 overflow-hidden' : 'absolute inset-x-[1px] bottom-0 overflow-hidden'}
            style={{ animationDelay: delay, top: 0 }}
          >
            <span
              className="absolute inset-x-0 bottom-0 rounded-t-[5px] border-[1.5px] border-[#0d0e10]"
              style={{
                height: 'calc(100% - 8px)',
                transform: `translateY(calc(${1 - lift} * 100%))`,
                transition: `transform 360ms cubic-bezier(.3,1.4,.5,1) ${delay}`,
                background: locked ? 'linear-gradient(90deg,#1d6e45,#3fbf7c 45%,#1d6e45)' : 'linear-gradient(90deg,#8e6a22,#efcd77 45%,#8e6a22)',
              }}
            />
          </span>
        </span>
        <span className="flex min-w-0 flex-1 flex-col items-end justify-center pr-2.5">
          <span
            className={`font-mono text-[30px] font-bold leading-none tabular-nums ${value === null && live !== null ? 'blink' : ''}`}
            style={{ color: locked ? '#5fd394' : value === null ? '#8a8f96' : '#E8E5DF' }}
          >
            {shown === null ? '--' : pad(shown)}
          </span>
          <span className="mt-1 h-[10px] font-mono text-[9px] leading-none tracking-wider text-[#8a8f96]">
            {locked ? 'HOLDING' : reading ? `LAST ${pad(reading.value)}` : active ? 'SETTING' : ''}
          </span>
        </span>
      </span>
    </button>
  );
};

interface PinsProps {
  slots: (number | null)[];
  locks: (number | null)[];
  active: number | null;
  live: number;
  last: Attempt | null;
  revealKey: number;
  onSelect: (i: number) => void;
}

export const TumblerPins = ({ slots, locks, active, live, last, revealKey, onSelect }: PinsProps) => (
  <div className="flex gap-2.5">
    {[0, 1, 2].map((i) => (
      <Gauge
        key={i}
        index={i}
        value={locks[i] ?? slots[i] ?? null}
        live={active === i ? live : null}
        reading={last ? last.pins[i]! : null}
        locked={locks[i] !== null}
        active={active === i}
        revealKey={revealKey}
        onSelect={() => onSelect(i)}
      />
    ))}
  </div>
);

/** Thermal paper strip: one segment per pull, numbers with their reading underneath. */
export const AttemptTape = ({ attempts, highlight }: { attempts: readonly Attempt[]; highlight?: boolean }) => (
  <div
    className="receipt relative flex h-[38px] items-stretch overflow-hidden pb-[5px]"
    aria-label="Attempt tape"
  >
    {Array.from({ length: MAX_TRIES }, (_, t) => {
      const a = attempts[t];
      return (
        <div
          key={t}
          className={`relative flex min-w-0 flex-1 items-center justify-center gap-[3px] overflow-hidden border-r border-dashed border-[#c9c2b0] last:border-r-0 ${highlight && t === attempts.length - 1 ? 'fade-in' : ''}`}
        >
          {a ? (
            a.pins.map((p, i) => (
              <span key={i} className="flex flex-col items-center leading-none">
                <span className="flex items-center font-mono text-[10px] font-bold tabular-nums tracking-[-0.02em] text-ink">
                  {pad(p.value)}
                  <span style={{ color: COLOR[p.status] }} className="w-[5px]">
                    <Chevron dir={p.dir} size={5} />
                  </span>
                </span>
                <span className="mt-[3px] h-[3px] w-[14px] rounded-[1px]" style={{ background: COLOR[p.status] }} />
              </span>
            ))
          ) : (
            <span className="font-mono text-[10px] text-[#b4ad9b]">try {t + 1}</span>
          )}
        </div>
      );
    })}
  </div>
);
