/**
 * The sheet on the plotter bed: target ink (black), ghost ink (vermilion), and the nib with its
 * carriage rails and a coordinate readout while the pen moves.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { StrokePoint } from '../../shared/types';
import { animate, buildStrokes, drawAll, fitCanvas, prefersReducedMotion, type Frame, type InkStyle, type Nib } from '../lib/plotter';

const TARGET: InkStyle = { color: '#18181B', width: 2.5, nib: 1 };
const GHOST: InkStyle = { color: 'rgba(230, 57, 70, 0.55)', width: 2, nib: 0, dash: [7, 5], jitter: 1.4 };

export interface GhostInk {
  ink: StrokePoint[];
  /** Change to replay. */
  key: string;
}

export const Drafting = ({
  size,
  ink,
  playKey,
  ghost,
  showGhost,
  onInked,
  children,
}: {
  size: number;
  ink: StrokePoint[];
  playKey: number;
  ghost: GhostInk | null;
  showGhost: boolean;
  onInked?: () => void;
  children?: ReactNode;
}) => {
  const inkRef = useRef<HTMLCanvasElement>(null);
  const ghostRef = useRef<HTMLCanvasElement>(null);
  const nibRef = useRef<HTMLCanvasElement>(null);
  const [drawing, setDrawing] = useState(false);
  const doneRef = useRef(onInked);
  doneRef.current = onInked;

  const frame: Frame = { size, pad: Math.round(size * 0.09) };
  const scale = size / 420;

  const nibDraw = (n: Nib | null, color: string) => {
    const c = nibRef.current;
    if (!c) return;
    const ctx = c.getContext('2d')!;
    const dpr = c.width / size;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);
    if (!n) return;
    // carriage rails
    ctx.strokeStyle = 'rgba(24,24,27,0.07)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(n.x, 0);
    ctx.lineTo(n.x, size);
    ctx.moveTo(0, n.y);
    ctx.lineTo(size, n.y);
    ctx.stroke();
    // nib
    ctx.beginPath();
    ctx.arc(n.x, n.y, n.down ? 3.2 : 5, 0, Math.PI * 2);
    ctx.fillStyle = n.down ? color : 'rgba(24,24,27,0.08)';
    ctx.globalAlpha = n.down ? 0.35 : 1;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = n.down ? color : 'rgba(24,24,27,0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();
    // readout
    const u = (v: number) => ((v - frame.pad) / (size - 2 * frame.pad)).toFixed(3).replace(/^-?0\./, '.');
    ctx.font = `500 ${Math.max(9, 10 * scale)}px "JetBrains Mono", ui-monospace, monospace`;
    ctx.fillStyle = 'rgba(82,82,91,0.75)';
    ctx.textAlign = 'right';
    ctx.fillText(`x ${u(n.x)}  y ${u(n.y)}  ${n.down ? 'pen ▼' : 'pen ▲'}`, size - 10, 16);
  };

  // target ink
  useEffect(() => {
    const c = inkRef.current;
    const nc = nibRef.current;
    if (!c || !nc) return;
    const ctx = fitCanvas(c, size);
    fitCanvas(nc, size);
    const strokes = buildStrokes(ink, frame);
    if (!ink.length) return;
    if (prefersReducedMotion() || playKey < 0) {
      drawAll(ctx, strokes, TARGET);
      doneRef.current?.();
      return;
    }
    setDrawing(true);
    const seconds = Math.min(6.5, Math.max(3.2, strokes.length * 0.45 + 2));
    const cancel = animate(ctx, strokes, TARGET, {
      seconds,
      onNib: (n) => nibDraw(n, '#18181B'),
      onDone: () => {
        setDrawing(false);
        doneRef.current?.();
      },
    });
    return () => {
      cancel();
      setDrawing(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ink, playKey, size]);

  // ghost ink
  useEffect(() => {
    const c = ghostRef.current;
    if (!c) return;
    const ctx = fitCanvas(c, size);
    if (!ghost || !ghost.ink.length) return;
    const strokes = buildStrokes(ghost.ink, frame);
    if (prefersReducedMotion()) {
      drawAll(ctx, strokes, GHOST);
      return;
    }
    const cancel = animate(ctx, strokes, GHOST, {
      seconds: 1.6,
      start: { x: size * 0.5, y: size * 0.5 },
      onNib: (n) => nibDraw(n, '#E63946'),
    });
    return cancel;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ghost?.key, size]);

  return (
    <div className="sheet relative rounded-[3px]" style={{ width: size, height: size }} data-drawing={drawing || undefined}>
      <span className="crop tl" />
      <span className="crop tr" />
      <span className="crop bl" />
      <span className="crop br" />
      <Rulers size={size} />
      <canvas ref={inkRef} className="absolute inset-0" aria-hidden />
      <canvas
        ref={ghostRef}
        className="absolute inset-0 transition-opacity duration-200"
        style={{ opacity: showGhost ? 1 : 0 }}
        aria-hidden
      />
      <canvas ref={nibRef} className="pointer-events-none absolute inset-0" aria-hidden />
      {children}
    </div>
  );
};

/** Faint ruled ticks along the top and left margins of the sheet. */
const Rulers = ({ size }: { size: number }) => {
  const ticks = Array.from({ length: 21 }, (_, i) => i);
  const pad = Math.round(size * 0.09);
  const span = size - 2 * pad;
  return (
    <svg className="pointer-events-none absolute inset-0" width={size} height={size} aria-hidden>
      {ticks.map((i) => {
        const p = pad + (span * i) / 20;
        const long = i % 5 === 0;
        return (
          <g key={i} stroke="#d4d4d8" strokeWidth="1">
            <line x1={p} y1={0} x2={p} y2={long ? 7 : 4} />
            <line x1={0} y1={p} x2={long ? 7 : 4} y2={p} />
          </g>
        );
      })}
    </svg>
  );
};
