/**
 * The combination dial. SVG + pointer events, no physics library.
 *
 * Model: `pos` is a continuous, unbounded dial position measured in notches (1 notch = 9°).
 * - Dragging maps the finger's angle change (atan2 around the centre) straight onto `pos`.
 * - What is drawn is `detent(pos)`: a curve that holds near each integer and hurries through
 *   the half-way points, so the face feels like it drops into magnetic notches.
 * - On release the projected landing notch (pos + velocity × coast) becomes the target, and an
 *   underdamped spring carries the dial there: throw it and it coasts, then settles with a tiny
 *   overshoot.
 * - Every notch crossed adds a small opposite "kick" on a stiff second spring: the micro-kickback.
 * The face increases clockwise, so turning right counts up.
 */
import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import { DIAL_SIZE } from '../../shared/combo';
import { tick } from '../game/audio';

export interface SafeDialHandle {
  nudge: (n: number) => void;
  value: () => number;
}

interface Props {
  size: number;
  disabled?: boolean;
  caption: string;
  initial?: number;
  onChange?: (v: number) => void;
}

const STEP = 360 / DIAL_SIZE;
const mod = (n: number) => ((n % DIAL_SIZE) + DIAL_SIZE) % DIAL_SIZE;

/** Hold near integers: maps frac −0.5..0.5 through a smooth S so notches feel magnetic. */
const detent = (p: number) => {
  const n = Math.round(p);
  const d = p - n; // −0.5..0.5
  const s = Math.sign(d) * Math.pow(Math.abs(d) * 2, 2.4) * 0.5;
  return n + s;
};

const SPRING_K = 230;
const SPRING_ZETA = 0.62;
const KICK_K = 1400;
const KICK_ZETA = 0.32;
const KICK_AMOUNT = 0.11;
const COAST = 0.16;

export const SafeDial = forwardRef<SafeDialHandle, Props>(function SafeDial({ size, disabled, caption, initial = 0, onChange }, ref) {
  const faceRef = useRef<SVGGElement>(null);
  const readoutRef = useRef<SVGTextElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const st = useRef({
    pos: initial,
    vel: 0,
    target: initial,
    kick: 0,
    kickV: 0,
    dragging: false,
    lastAngle: 0,
    lastT: 0,
    dragVel: 0,
    shown: initial,
    raf: 0,
    lastFrame: 0,
    wheelAcc: 0,
  });
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;

  const draw = useCallback(() => {
    const s = st.current;
    const angle = (detent(s.pos) + s.kick) * STEP;
    faceRef.current?.setAttribute('transform', `rotate(${angle.toFixed(3)} 150 150)`);
  }, []);

  /** Emit notch crossings: sound, readout, kickback. */
  const settleNotch = useCallback(() => {
    const s = st.current;
    const n = Math.round(s.pos);
    if (n === s.shown) return;
    const dir = Math.sign(n - s.shown);
    let major = false;
    for (let k = s.shown + dir; dir > 0 ? k <= n : k >= n; k += dir) if (mod(k) % 5 === 0) major = true;
    s.shown = n;
    s.kickV -= dir * KICK_AMOUNT * 38;
    tick(major);
    const v = mod(n);
    if (readoutRef.current) readoutRef.current.textContent = String(v).padStart(2, '0');
    onChangeRef.current?.(v);
  }, []);

  const loop = useCallback(
    (now: number) => {
      const s = st.current;
      const dt = Math.min(0.033, (now - (s.lastFrame || now)) / 1000) || 0.016;
      s.lastFrame = now;
      if (!s.dragging) {
        const c = 2 * Math.sqrt(SPRING_K) * SPRING_ZETA;
        s.vel += (-SPRING_K * (s.pos - s.target) - c * s.vel) * dt;
        s.pos += s.vel * dt;
      }
      const kc = 2 * Math.sqrt(KICK_K) * KICK_ZETA;
      s.kickV += (-KICK_K * s.kick - kc * s.kickV) * dt;
      s.kick += s.kickV * dt;
      settleNotch();
      draw();
      const resting = !s.dragging && Math.abs(s.pos - s.target) < 0.0015 && Math.abs(s.vel) < 0.01 && Math.abs(s.kick) < 0.001 && Math.abs(s.kickV) < 0.01;
      if (resting) {
        s.pos = s.target;
        s.kick = 0;
        s.kickV = 0;
        s.raf = 0;
        s.lastFrame = 0;
        draw();
        return;
      }
      s.raf = requestAnimationFrame(loop);
    },
    [draw, settleNotch],
  );

  const wake = useCallback(() => {
    const s = st.current;
    if (!s.raf) s.raf = requestAnimationFrame(loop);
  }, [loop]);

  useEffect(() => {
    draw();
    return () => cancelAnimationFrame(st.current.raf);
  }, [draw]);

  useImperativeHandle(
    ref,
    () => ({
      nudge: (n: number) => {
        if (disabledRef.current) return;
        const s = st.current;
        s.target = Math.round(s.target) + n;
        wake();
      },
      value: () => mod(Math.round(st.current.target)),
    }),
    [wake],
  );

  /* ───────── pointer ───────── */

  const angleAt = (e: { clientX: number; clientY: number }) => {
    const r = svgRef.current!.getBoundingClientRect();
    const dx = e.clientX - (r.left + r.width / 2);
    const dy = e.clientY - (r.top + r.height / 2);
    return { deg: (Math.atan2(dx, -dy) * 180) / Math.PI, dist: Math.hypot(dx, dy) / (r.width / 2) };
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (disabled) return;
    const a = angleAt(e);
    if (a.dist > 1.05) return;
    e.preventDefault();
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    const s = st.current;
    s.dragging = true;
    s.lastAngle = a.deg;
    s.lastT = performance.now();
    s.dragVel = 0;
    s.vel = 0;
    wake();
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const s = st.current;
    if (!s.dragging) return;
    const a = angleAt(e);
    if (a.dist < 0.12) return; // too close to the axis: angle is noise
    let d = a.deg - s.lastAngle;
    if (d > 180) d -= 360;
    if (d < -180) d += 360;
    const now = performance.now();
    const dt = Math.max(1, now - s.lastT) / 1000;
    const dn = d / STEP;
    s.pos += dn;
    s.dragVel = s.dragVel * 0.6 + (dn / dt) * 0.4;
    s.lastAngle = a.deg;
    s.lastT = now;
  };

  const onPointerUp = (e: React.PointerEvent) => {
    const s = st.current;
    if (!s.dragging) return;
    s.dragging = false;
    try {
      (e.currentTarget as Element).releasePointerCapture(e.pointerId);
    } catch {
      /* already released */
    }
    const stale = performance.now() - s.lastT > 90;
    const v = stale ? 0 : Math.max(-60, Math.min(60, s.dragVel));
    s.vel = v;
    s.target = Math.round(s.pos + Math.max(-10, Math.min(10, v * COAST)));
    wake();
  };

  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (disabledRef.current) return;
      const s = st.current;
      s.wheelAcc += e.deltaMode === 1 ? e.deltaY * 30 : e.deltaY;
      while (Math.abs(s.wheelAcc) >= 50) {
        const step = s.wheelAcc > 0 ? -1 : 1;
        s.wheelAcc -= -step * 50;
        s.target = Math.round(s.target) + step;
      }
      wake();
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [wake]);

  /* ───────── static geometry ───────── */

  const ticks = useMemo(
    () =>
      Array.from({ length: DIAL_SIZE }, (_, n) => {
        const major = n % 5 === 0;
        const a = (-n * STEP * Math.PI) / 180;
        const r1 = 131;
        const r2 = major ? 113 : 121;
        const sx = Math.sin(a);
        const cy = -Math.cos(a);
        return (
          <line
            key={n}
            x1={150 + r1 * sx}
            y1={150 + r1 * cy}
            x2={150 + r2 * sx}
            y2={150 + r2 * cy}
            stroke="#1C1E21"
            strokeWidth={major ? 2.6 : 1.4}
            strokeLinecap="butt"
          />
        );
      }),
    [],
  );

  const numerals = useMemo(
    () =>
      Array.from({ length: DIAL_SIZE / 5 }, (_, i) => {
        const n = i * 5;
        const deg = -n * STEP;
        return (
          <text
            key={n}
            x={150}
            y={150 - 97}
            transform={`rotate(${deg} 150 150)`}
            textAnchor="middle"
            dominantBaseline="central"
            fontFamily="JetBrains Mono, monospace"
            fontWeight={700}
            fontSize={15}
            fill="#1C1E21"
          >
            {n}
          </text>
        );
      }),
    [],
  );

  const knurl = useMemo(
    () =>
      Array.from({ length: 90 }, (_, i) => {
        const a = (i * 4 * Math.PI) / 180;
        return (
          <line
            key={i}
            x1={150 + 66 * Math.sin(a)}
            y1={150 - 66 * Math.cos(a)}
            x2={150 + 76 * Math.sin(a)}
            y2={150 - 76 * Math.cos(a)}
            stroke="#6f5218"
            strokeWidth={1.2}
            opacity={0.75}
          />
        );
      }),
    [],
  );

  return (
    <svg
      ref={svgRef}
      width={size}
      height={size}
      viewBox="0 0 300 300"
      role="slider"
      aria-label="Combination dial"
      aria-valuemin={0}
      aria-valuemax={DIAL_SIZE - 1}
      aria-valuenow={mod(st.current.shown)}
      className={disabled ? 'opacity-90' : 'cursor-grab active:cursor-grabbing'}
      style={{ touchAction: 'none', display: 'block' }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      <defs>
        <radialGradient id="bezel" cx="50%" cy="38%" r="65%">
          <stop offset="0%" stopColor="#4a4e54" />
          <stop offset="70%" stopColor="#26292d" />
          <stop offset="100%" stopColor="#141518" />
        </radialGradient>
        <radialGradient id="face" cx="50%" cy="30%" r="75%">
          <stop offset="0%" stopColor="#f7f5f1" />
          <stop offset="65%" stopColor="#e2ded6" />
          <stop offset="100%" stopColor="#c6c1b7" />
        </radialGradient>
        <linearGradient id="sheen" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#fff" stopOpacity={0.55} />
          <stop offset="45%" stopColor="#fff" stopOpacity={0} />
          <stop offset="60%" stopColor="#000" stopOpacity={0.06} />
          <stop offset="100%" stopColor="#fff" stopOpacity={0.25} />
        </linearGradient>
        <radialGradient id="brass" cx="42%" cy="32%" r="75%">
          <stop offset="0%" stopColor="#f3d68a" />
          <stop offset="45%" stopColor="#d4a547" />
          <stop offset="100%" stopColor="#8e6a22" />
        </radialGradient>
        <radialGradient id="brassTop" cx="45%" cy="30%" r="70%">
          <stop offset="0%" stopColor="#f0cf7c" />
          <stop offset="70%" stopColor="#c89b3c" />
          <stop offset="100%" stopColor="#a47c2c" />
        </radialGradient>
        <radialGradient id="cap" cx="50%" cy="35%" r="70%">
          <stop offset="0%" stopColor="#30343a" />
          <stop offset="100%" stopColor="#15171a" />
        </radialGradient>
        <filter id="drop" x="-20%" y="-20%" width="140%" height="140%">
          <feDropShadow dx="0" dy="3" stdDeviation="3" floodColor="#000" floodOpacity="0.35" />
        </filter>
      </defs>

      {/* Machined steel bezel, recessed into the plate */}
      <circle cx={150} cy={150} r={149} fill="#1C1E21" />
      <circle cx={150} cy={150} r={146.5} fill="url(#bezel)" />
      <circle cx={150} cy={150} r={139} fill="none" stroke="#0e0f11" strokeWidth={2} />
      <circle cx={150} cy={150} r={144} fill="none" stroke="#5b6066" strokeWidth={1} opacity={0.6} />

      {/* Rotating assembly: face, ticks, numerals, knurled knob */}
      <g ref={faceRef}>
        <circle cx={150} cy={150} r={136} fill="url(#face)" stroke="#1C1E21" strokeWidth={1.5} />
        {[132, 126, 108, 92].map((r) => (
          <circle key={r} cx={150} cy={150} r={r} fill="none" stroke="#fff" strokeOpacity={0.35} strokeWidth={0.6} />
        ))}
        {ticks}
        {numerals}
        <circle cx={150} cy={150} r={80} fill="#1C1E21" opacity={0.25} />
        <g filter="url(#drop)">
          <circle cx={150} cy={150} r={77} fill="url(#brass)" stroke="#1C1E21" strokeWidth={1.5} />
          {knurl}
          <circle cx={150} cy={150} r={64} fill="url(#brassTop)" stroke="#6f5218" strokeWidth={1.2} />
          {[60, 55, 50].map((r) => (
            <circle key={r} cx={150} cy={150} r={r} fill="none" stroke="#fff3c9" strokeOpacity={0.28} strokeWidth={0.7} />
          ))}
          {/* grip notch, so the eye can follow rotation */}
          <rect x={146.5} y={89} width={7} height={13} rx={3.5} fill="#7a5a1c" stroke="#1C1E21" strokeWidth={1} />
        </g>
      </g>
      <circle cx={150} cy={150} r={136} fill="url(#sheen)" pointerEvents="none" />

      {/* Fixed index mark at 12 o'clock */}
      <path d="M150 27 L141 6 L159 6 Z" fill="#C89B3C" stroke="#1C1E21" strokeWidth={1.5} strokeLinejoin="round" />
      <line x1={150} y1={9} x2={150} y2={22} stroke="#1C1E21" strokeWidth={1.5} />

      {/* Fixed centre cap with the live readout */}
      <circle cx={150} cy={150} r={41} fill="#1C1E21" />
      <circle cx={150} cy={150} r={38.5} fill="url(#cap)" />
      <circle cx={150} cy={150} r={38.5} fill="none" stroke="#000" strokeOpacity={0.6} strokeWidth={2} />
      <text
        ref={readoutRef}
        x={150}
        y={147}
        textAnchor="middle"
        dominantBaseline="central"
        fontFamily="JetBrains Mono, monospace"
        fontWeight={700}
        fontSize={31}
        fill="#E8E5DF"
        style={{ fontVariantNumeric: 'tabular-nums' }}
      >
        {String(mod(initial)).padStart(2, '0')}
      </text>
      <text x={150} y={172} textAnchor="middle" fontFamily="JetBrains Mono, monospace" fontWeight={700} fontSize={8.5} letterSpacing={1.2} fill="#C89B3C">
        {caption}
      </text>
    </svg>
  );
});
