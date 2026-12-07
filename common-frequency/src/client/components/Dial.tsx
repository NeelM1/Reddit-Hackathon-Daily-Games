import { useId, useRef } from 'react';
import type {
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
} from 'react';
import { DIAL_MAX, HISTOGRAM_BUCKET, SCORE_BANDS } from '../../shared/scoring';
import { cn } from '../utils';

const CX = 200;
const CY = 200;
const R_WHEEL = 186;
const R_FACE = 168;
const VIEW = 400;

type DialProps = {
  value: number | null;
  onChange?: (value: number) => void;
  target?: number | null;
  average?: number | null;
  crowd?: number | null;
  histogram?: number[] | null;
  shutter?: 'closed' | 'opening' | 'none';
  disabled?: boolean;
};

const clampValue = (value: number) => Math.min(DIAL_MAX, Math.max(0, value));

const point = (value: number, radius: number) => ({
  x: CX - radius * Math.cos((value * Math.PI) / 180),
  y: CY - radius * Math.sin((value * Math.PI) / 180),
});

const sectorPath = (from: number, to: number, radius = R_FACE) => {
  const start = point(from, radius);
  const end = point(to, radius);
  return `M ${CX} ${CY} L ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${radius} ${radius} 0 0 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)} Z`;
};

const bandColor = (points: number) =>
  points === 4 ? '#58749e' : points === 3 ? '#e8503a' : '#efa93f';

const wedgesFor = (target: number) =>
  [...SCORE_BANDS]
    .sort((a, b) => b.halfWidth - a.halfWidth)
    .map((band) => ({
      points: band.points,
      from: clampValue(target - band.halfWidth),
      to: clampValue(target + band.halfWidth),
    }))
    .filter((wedge) => wedge.to > wedge.from);

const labelsFor = (target: number) => {
  const sorted = [...SCORE_BANDS].sort((a, b) => a.halfWidth - b.halfWidth);
  const labels: { value: number; points: number }[] = [];
  let inner = 0;
  for (const band of sorted) {
    if (inner === 0) {
      labels.push({ value: target, points: band.points });
    } else {
      const mid = (inner + band.halfWidth) / 2;
      labels.push({ value: target - mid, points: band.points });
      labels.push({ value: target + mid, points: band.points });
    }
    inner = band.halfWidth;
  }
  return labels.filter(
    (label) => label.value >= 2 && label.value <= DIAL_MAX - 2
  );
};

const Needle = ({
  value,
  color,
  dashed = false,
  width = 7,
}: {
  value: number;
  color: string;
  dashed?: boolean;
  width?: number;
}) => {
  const tip = point(value, dashed ? 162 : 156);
  const base = point(value, dashed ? 34 : 0);
  return (
    <line
      x1={dashed ? base.x : CX}
      y1={dashed ? base.y : CY}
      x2={tip.x}
      y2={tip.y}
      stroke={color}
      strokeWidth={width}
      strokeDasharray={dashed ? '9 7' : undefined}
      strokeLinecap="round"
    />
  );
};

const HistogramRing = ({ histogram }: { histogram: number[] }) => {
  const peak = Math.max(1, ...histogram);
  return (
    <g>
      {histogram.map((count, index) => {
        if (count === 0) return null;
        const center = index * HISTOGRAM_BUCKET + HISTOGRAM_BUCKET / 2;
        const inner = point(center, R_FACE + 2);
        const outer = point(center, R_FACE + 3 + (count / peak) * 13);
        return (
          <line
            key={`h-${index}`}
            x1={inner.x}
            y1={inner.y}
            x2={outer.x}
            y2={outer.y}
            stroke="#f5edda"
            strokeWidth="6"
            strokeLinecap="round"
            opacity={0.45 + (count / peak) * 0.55}
          />
        );
      })}
    </g>
  );
};

export const Dial = ({
  value,
  onChange,
  target = null,
  average = null,
  crowd = null,
  histogram = null,
  shutter = 'none',
  disabled = false,
}: DialProps) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const draggingRef = useRef(false);
  const clipId = `dial-clip-${useId().replace(/:/g, '')}`;
  const interactive = !disabled && onChange !== undefined;

  const valueFromPointer = (event: ReactPointerEvent<SVGSVGElement>) => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * VIEW;
    const y = ((event.clientY - rect.top) / rect.height) * VIEW;
    let degrees = (Math.atan2(CY - y, CX - x) * 180) / Math.PI;
    if (degrees < 0) degrees = degrees <= -90 ? DIAL_MAX : 0;
    return clampValue(Math.round(degrees));
  };

  const handlePointerDown = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (!interactive || !onChange) return;
    draggingRef.current = true;
    if (event.isTrusted) {
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    const next = valueFromPointer(event);
    if (next !== null) onChange(next);
  };

  const handlePointerMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (!draggingRef.current || !interactive || !onChange) return;
    const next = valueFromPointer(event);
    if (next !== null) onChange(next);
  };

  const endDrag = () => {
    draggingRef.current = false;
  };

  const handleKeyDown = (event: ReactKeyboardEvent<SVGSVGElement>) => {
    if (!interactive || !onChange || value === null) return;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
      event.preventDefault();
      onChange(clampValue(value - 1));
    }
    if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
      event.preventDefault();
      onChange(clampValue(value + 1));
    }
  };

  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${VIEW} ${VIEW / 2 + 24}`}
      className={cn(
        'w-full select-none',
        interactive && 'cursor-pointer touch-none'
      )}
      role="slider"
      aria-label="Frequency dial"
      aria-valuemin={0}
      aria-valuemax={DIAL_MAX}
      aria-valuenow={value ?? 0}
      tabIndex={interactive ? 0 : -1}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onKeyDown={handleKeyDown}
    >
      <defs>
        <clipPath id={clipId}>
          <rect x="0" y="0" width={VIEW} height={CY} />
        </clipPath>
      </defs>
      <line
        x1="0"
        y1={CY}
        x2="46"
        y2={CY}
        stroke="#7cc7b4"
        strokeWidth="13"
        strokeLinecap="round"
      />
      <path d={sectorPath(0, DIAL_MAX, R_WHEEL)} fill="#252a52" />
      <path
        d={sectorPath(0, DIAL_MAX, R_WHEEL)}
        fill="none"
        stroke="#12152e"
        strokeWidth="3"
      />
      {histogram && <HistogramRing histogram={histogram} />}
      <path d={sectorPath(0, DIAL_MAX)} fill="#f5edda" />
      {target !== null &&
        wedgesFor(target).map((wedge) => (
          <path
            key={`wedge-${wedge.points}`}
            d={sectorPath(wedge.from, wedge.to)}
            fill={bandColor(wedge.points)}
          />
        ))}
      {target !== null &&
        labelsFor(target).map((label, index) => {
          const position = point(label.value, 148);
          return (
            <text
              key={`label-${index}`}
              x={position.x}
              y={position.y}
              textAnchor="middle"
              dominantBaseline="middle"
              fill="#f5edda"
              fontSize="14"
              fontWeight="800"
            >
              {label.points}
            </text>
          );
        })}
      {shutter !== 'none' && (
        <g clipPath={`url(#${clipId})`}>
          <path
            d={sectorPath(0, DIAL_MAX, R_FACE + 1)}
            fill="#3a4378"
            stroke="#12152e"
            strokeWidth="2"
            className={cn(
              'dial-shutter',
              shutter === 'opening' && 'is-opening'
            )}
          />
        </g>
      )}
      {average !== null && (
        <Needle value={average} color="#1a1e40" dashed width={3} />
      )}
      {crowd !== null && <Needle value={crowd} color="#7cc7b4" width={6} />}
      {value !== null && <Needle value={value} color="#e8503a" />}
      <circle cx={CX} cy={CY} r="20" fill="#e8503a" />
      <circle
        cx={CX}
        cy={CY}
        r="20"
        fill="none"
        stroke="#c93f2c"
        strokeWidth="3"
      />
    </svg>
  );
};
