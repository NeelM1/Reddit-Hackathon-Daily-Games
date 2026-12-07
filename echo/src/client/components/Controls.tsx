import { useEffect, useRef, type MutableRefObject, type PointerEvent as RPointerEvent } from 'react';
import type { Hud } from '../game/world';

const LABELS: Record<number, string> = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
const PX_PER_DEG = 2;

/** Heading tape + position readout, updated straight from the render loop (no React re-render). */
export const Compass = ({ hudRef }: { hudRef: MutableRefObject<(h: Hud) => void> }) => {
  const tape = useRef<HTMLDivElement>(null);
  const hdg = useRef<HTMLSpanElement>(null);
  const pos = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    hudRef.current = (h) => {
      const deg = ((((h.yaw + Math.PI / 2) * 180) / Math.PI) % 360 + 360) % 360;
      if (tape.current) tape.current.style.transform = `translateX(${-(deg + 360) * PX_PER_DEG}px)`;
      if (hdg.current) hdg.current.textContent = String(Math.round(deg) % 360).padStart(3, '0');
      if (pos.current) pos.current.textContent = `X ${String(Math.round(h.x)).padStart(3, '0')}  Z ${String(Math.round(h.z)).padStart(3, '0')}`;
    };
    return () => {
      hudRef.current = () => undefined;
    };
  }, [hudRef]);

  const ticks = [];
  for (let d = 0; d <= 1080; d += 15) {
    const n = d % 360;
    ticks.push(
      <div key={d} className="absolute top-0 flex -translate-x-1/2 flex-col items-center" style={{ left: d * PX_PER_DEG }}>
        <span className={`w-px ${n % 45 === 0 ? 'h-[7px] bg-ink-soft' : 'h-[4px] bg-edge-hi'}`} />
        {LABELS[n] && <span className={`mt-px font-mono text-[9px] ${n % 90 === 0 ? 'text-ice' : 'text-ink-faint'}`}>{LABELS[n]}</span>}
      </div>,
    );
  }

  return (
    <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-col items-center pt-2">
      <div className="relative h-[22px] w-[200px] overflow-hidden border-x border-edge">
        <div className="absolute top-0 left-1/2 h-full">
          <div ref={tape} className="relative h-full">
            {ticks}
          </div>
        </div>
        <span className="absolute top-0 left-1/2 h-[9px] w-px -translate-x-1/2 bg-amber" />
      </div>
      <div className="mt-1 flex gap-3 font-mono text-[10px] text-ink-faint tabular-nums">
        <span>
          HDG <span ref={hdg} className="text-ink-soft">000</span>
        </span>
        <span ref={pos} className="text-ink-soft" />
      </div>
    </div>
  );
};

/** Touch move stick, bottom-left of the view. Up = forward. */
export const Joystick = ({ onMove }: { onMove: (x: number, y: number) => void }) => {
  const base = useRef<HTMLDivElement>(null);
  const knob = useRef<HTMLDivElement>(null);
  const active = useRef<number | null>(null);
  const R = 42;

  const update = (e: RPointerEvent<HTMLDivElement>) => {
    const b = base.current?.getBoundingClientRect();
    if (!b) return;
    let dx = e.clientX - (b.left + b.width / 2);
    let dy = e.clientY - (b.top + b.height / 2);
    const len = Math.hypot(dx, dy);
    if (len > R) {
      dx = (dx / len) * R;
      dy = (dy / len) * R;
    }
    if (knob.current) knob.current.style.transform = `translate(${dx}px, ${dy}px)`;
    onMove(dx / R, -dy / R);
  };
  const end = () => {
    active.current = null;
    if (knob.current) knob.current.style.transform = 'translate(0px, 0px)';
    onMove(0, 0);
  };

  return (
    <div
      ref={base}
      className="absolute bottom-4 left-4 grid h-[104px] w-[104px] touch-none place-items-center rounded-full border border-edge-hi bg-void/40"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        active.current = e.pointerId;
        update(e);
      }}
      onPointerMove={(e) => active.current === e.pointerId && update(e)}
      onPointerUp={end}
      onPointerCancel={end}
      aria-label="Move"
    >
      <div ref={knob} className="h-[38px] w-[38px] rounded-full border border-ice/70 bg-ice/10" />
    </div>
  );
};
