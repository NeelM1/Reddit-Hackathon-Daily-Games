import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent } from 'react';
import { AISLE } from '../../shared/layouts';
import type { Venue } from '../../shared/puzzle';
import { gripe, ruleSeatHint, ruleTarget, type Geometry, type GuestStatus } from '../../shared/rules';
import { GuestFace, type FaceMood } from './GuestToken';

interface Props {
  venue: Venue;
  geo: Geometry;
  guestAt: number[];
  statuses: GuestStatus[];
  selected: number | null;
  interactive: boolean;
  celebrating: boolean;
  /** Guests that just became unhappy; they pop a speech bubble for a moment. */
  flashes: number[];
  onSelect: (g: number | null) => void;
  onSwap: (seatA: number, seatB: number, how: 'drag' | 'tap') => void;
  onPick: () => void;
  onHover: (g: number | null) => void;
}

interface Pt {
  x: number;
  y: number;
}

const DRAG_START = 6;
const WALL = 0.42;

export function Board({ venue, geo, guestAt, statuses, selected, interactive, celebrating, flashes, onSelect, onSwap, onPick, onHover }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [drag, setDrag] = useState<{ guest: number; from: number; pt: Pt; offset: Pt } | null>(null);
  const press = useRef<{ guest: number; id: number; start: Pt; offset: Pt; dragging: boolean } | null>(null);

  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setBox({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  const L = venue.layout;
  const Wf = L.w + 2 * WALL;
  /**
   * Plane space: x runs across the cabin (seat units), y runs nose (negative) to tail.
   * Any wide box draws the plane nose-left; only tall (phone) boxes draw it nose-up. Reddit caps inline
   * posts at 512px tall, so the short axis is tight and the plane is stretched along the long one.
   */
  const g = useMemo(() => {
    const fit = (horiz: boolean) => {
      const cab0 = horiz ? -0.4 : -0.2;
      const cab1 = L.h + (horiz ? 1.0 : 0.25);
      const nose = horiz ? Wf * 0.33 + 0.3 : Wf * 0.2 + 0.35;
      const tail = horiz ? Wf * 0.42 + 0.3 : Wf * 0.4 + 0.9;
      const along = nose + (cab1 - cab0) + tail;
      // The tail may run off the edge so seats stay large; the lavatory must still show.
      const need = horiz ? along - tail * 0.15 : along - tail + 1.0;
      const cross = Wf + 0.74;
      const u = horiz ? Math.min((box.w - 8) / need, (box.h - 8) / cross) : Math.min((box.w - 8) / cross, (box.h - 8) / need);
      return { horiz, cab0, cab1, nose, tail, along, need, u };
    };
    const pick = fit(box.w > box.h * 1.1);
    const u = Math.max(16, Math.min(pick.u, 80));
    const start = pick.cab0 - pick.nose;
    const mid = L.w / 2;
    /** Nose-left only: stretch along the cabin to use spare width. */
    const k = pick.horiz ? Math.max(1, Math.min(1.3, (box.w - 8) / (pick.along * u))) : 1;
    const lead = Math.max(4, ((pick.horiz ? box.w : box.h) - pick.along * u * k) / 2);
    const M = pick.horiz
      ? { a: 0, b: u, c: u * k, d: 0, e: lead - start * u * k, f: box.h / 2 - mid * u }
      : { a: u, b: 0, c: 0, d: u, e: box.w / 2 - mid * u, f: lead - start * u };
    const P = (x: number, y: number): Pt => ({ x: M.a * x + M.c * y + M.e, y: M.b * x + M.d * y + M.f });
    return { u, horiz: pick.horiz, cab0: pick.cab0, cab1: pick.cab1, nose: pick.nose, tail: pick.tail, M, P, seatPos: L.seats.map((st) => P(st.x, st.y)) };
  }, [box, L, Wf]);

  const seatSize = g.u * 0.88;
  const tokenSize = Math.min(64, seatSize * (g.horiz ? 0.7 : 0.76));
  const tokenDy = g.horiz ? 0 : -seatSize * 0.05;
  const showNames = seatSize >= 30;
  const smallNames = seatSize < 44;
  /** Extra px around a token so the whole seat cell is tappable. */
  const hitPad = Math.max(0, (g.u - tokenSize) / 2);

  const seatOf = useMemo(() => {
    const out: number[] = [];
    guestAt.forEach((gg, s) => (out[gg] = s));
    return out;
  }, [guestAt]);

  const tokenCenter = (gi: number): Pt => {
    if (drag && drag.guest === gi) return { x: drag.pt.x - drag.offset.x, y: drag.pt.y - drag.offset.y };
    const p = g.seatPos[seatOf[gi]!]!;
    return { x: p.x, y: p.y + tokenDy };
  };

  const local = (e: { clientX: number; clientY: number }): Pt => {
    const r = wrapRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const nearestSeat = (pt: Pt): number | null => {
    let best: number | null = null;
    let bd = seatSize * 0.75;
    g.seatPos.forEach((p, i) => {
      const d = Math.hypot(p.x - pt.x, p.y + tokenDy - pt.y);
      if (d < bd) {
        bd = d;
        best = i;
      }
    });
    return best;
  };

  const onDown = (gi: number) => (e: RPointerEvent<HTMLDivElement>) => {
    if (!interactive) return;
    e.preventDefault();
    (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
    const pt = local(e);
    const c = tokenCenter(gi);
    press.current = { guest: gi, id: e.pointerId, start: pt, offset: { x: pt.x - c.x, y: pt.y - c.y }, dragging: false };
  };

  const onMove = (e: RPointerEvent<HTMLDivElement>) => {
    const p = press.current;
    if (!p || p.id !== e.pointerId) return;
    const pt = local(e);
    if (!p.dragging && Math.hypot(pt.x - p.start.x, pt.y - p.start.y) > DRAG_START) {
      p.dragging = true;
      onPick();
      onSelect(p.guest);
    }
    if (p.dragging) setDrag({ guest: p.guest, from: seatOf[p.guest]!, pt, offset: p.offset });
  };

  const onUp = (e: RPointerEvent<HTMLDivElement>) => {
    const p = press.current;
    if (!p || p.id !== e.pointerId) return;
    press.current = null;
    if (p.dragging) {
      const pt = local(e);
      const target = nearestSeat({ x: pt.x - p.offset.x, y: pt.y - p.offset.y });
      const from = seatOf[p.guest]!;
      setDrag(null);
      if (target !== null && target !== from) {
        onSwap(from, target, 'drag');
        onSelect(null);
      }
      return;
    }
    if (selected === null) onSelect(p.guest);
    else if (selected === p.guest) onSelect(null);
    else {
      onSwap(seatOf[selected]!, seatOf[p.guest]!, 'tap');
      onSelect(null);
    }
  };

  const onCancel = () => {
    press.current = null;
    setDrag(null);
  };

  useEffect(() => {
    if (!interactive) onCancel();
  }, [interactive]);

  const dropTarget = drag ? nearestSeat({ x: drag.pt.x - drag.offset.x, y: drag.pt.y - drag.offset.y }) : null;
  const focus = selected !== null ? venue.guests[selected]! : null;
  const targets = focus ? focus.rules.map(ruleTarget).filter((t): t is number => t !== null) : [];
  const hint = focus ? ruleSeatHint(focus.rules, geo) : { good: [], bad: [] };
  const names = venue.guests.map((x) => x.short);

  const feuds = useMemo(() => {
    const seen = new Set<string>();
    const out: [number, number][] = [];
    statuses.forEach((s, gi) => {
      if (s.mood !== 'angry') return;
      for (const o of s.offenders) {
        const k = gi < o ? `${gi}-${o}` : `${o}-${gi}`;
        if (!seen.has(k)) {
          seen.add(k);
          out.push([gi, o]);
        }
      }
    });
    return out;
  }, [statuses]);

  const gazeOf = (gi: number): Pt | null => {
    const s = statuses[gi];
    if (!s || s.lookAt === null || celebrating) return null;
    const a = tokenCenter(gi);
    const b = tokenCenter(s.lookAt);
    const d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { x: (b.x - a.x) / d, y: (b.y - a.y) / d };
  };

  /** Name labels that would touch a neighbour's are capped to the seat spacing (nose-up) or row pitch (nose-left). */
  const nameWidth = (gi: number) => textWidth(names[gi]!, smallNames ? 8.5 : 9.5) + (smallNames ? 11 : 13);
  const nameMax = (gi: number): number | undefined => {
    const a = g.seatPos[seatOf[gi]!]!;
    for (const o of venue.guests) {
      if (o.id === gi) continue;
      const b = g.seatPos[seatOf[o.id]!]!;
      const dx = Math.abs(a.x - b.x);
      if (Math.abs(a.y - b.y) < 2 && dx < g.u * 1.5 && (nameWidth(gi) + nameWidth(o.id)) / 2 > dx - 2) return dx - 2;
    }
    return undefined;
  };

  /**
   * Speech bubbles: the selected passenger first, then fresh complaints. Each takes the free spot nearest
   * its passenger that covers no face, name or other bubble; with no such spot nearby it is skipped.
   */
  const bubbles = (() => {
    if (celebrating || box.w === 0) return [];
    const order = [...(selected !== null ? [selected] : []), ...flashes.filter((f) => f !== selected)];
    if (order.length === 0) return [];
    type R = { x: number; y: number; w: number; h: number };
    const half = tokenSize / 2 + 2;
    const taken: R[] = [];
    for (const gu of venue.guests) {
      const c = tokenCenter(gu.id);
      taken.push({ x: c.x - half, y: c.y - half, w: half * 2, h: half * 2 });
      if (showNames) {
        const nw = textWidth(gu.short, smallNames ? 8.5 : 9.5) + 18;
        taken.push({ x: c.x - nw / 2, y: c.y + tokenSize / 2 - 7, w: nw, h: 24 });
      }
    }
    const free = (r: R) => !taken.some((o) => r.x < o.x + o.w && o.x < r.x + r.w && r.y < o.y + o.h && o.y < r.y + r.h);
    const placed: { gi: number; text: string; ok: boolean; r: R; from: Pt; to: Pt }[] = [];
    for (const gi of order) {
      const st = statuses[gi];
      if (!st) continue;
      const text = st.ok ? 'All good!' : st.broken ? gripe(st.broken, names) : '';
      if (!text) continue;
      const c = tokenCenter(gi);
      const raw = textWidth(text, 12) + 28;
      const others = venue.guests.filter((x) => x.id !== gi).map((x) => tokenCenter(x.id));
      const lead = (r: R): [Pt, Pt] => {
        const from = { x: Math.max(r.x + 10, Math.min(r.x + r.w - 10, c.x)), y: Math.max(r.y + 4, Math.min(r.y + r.h - 4, c.y)) };
        const len = Math.hypot(c.x - from.x, c.y - from.y) || 1;
        const k = Math.max(0, (len - tokenSize / 2 - 3) / len);
        return [from, { x: from.x + (c.x - from.x) * k, y: from.y + (c.y - from.y) * k }];
      };
      const clear = (r: R) => {
        const [p, q] = lead(r);
        const vx = q.x - p.x;
        const vy = q.y - p.y;
        const n = vx * vx + vy * vy || 1;
        return others.every((o) => {
          const t = Math.max(0, Math.min(1, ((o.x - p.x) * vx + (o.y - p.y) * vy) / n));
          return Math.hypot(o.x - p.x - vx * t, o.y - p.y - vy * t) > tokenSize / 2 + 1;
        });
      };
      let best: R | null = null;
      let bd = tokenSize * 4;
      const word = Math.max(...text.split(' ').map((t) => textWidth(t, 12))) + 28;
      const full = Math.min(Math.max(150, word), raw);
      const widths = [full, ...[108, 92].filter((n) => n < full && n >= word)];
      for (const w of widths) {
        const hgt = 15 + 14 * (raw <= w ? 1 : Math.ceil((raw - 28) / ((w - 28) * 0.8)));
        for (let y = 2; y <= box.h - hgt - (box.w < 560 ? 50 : 5); y += 6) {
          for (let x = 4; x <= box.w - w - 4; x += 6) {
            const dx = Math.max(x - c.x, 0, c.x - (x + w));
            const dy = Math.max(y - c.y, 0, c.y - (y + hgt));
            const d = Math.hypot(dx, dy) + Math.abs(x + w / 2 - c.x) * 0.05 + (w < Math.min(150, raw) ? 12 : 0);
            const r = { x, y, w, h: hgt };
            if (d < bd && free(r) && clear(r)) {
              bd = d;
              best = r;
            }
          }
        }
      }
      if (!best) continue;
      taken.push({ x: best.x - 4, y: best.y - 4, w: best.w + 8, h: best.h + 11 });
      const [from, to] = lead(best);
      placed.push({ gi, text, ok: st.ok, r: best, from, to });
    }
    return placed;
  })();

  const ready = box.w > 0;
  const x0 = -WALL;
  const x1 = L.w + WALL;
  const mid = L.w / 2;
  const y0 = g.cab0;
  const y1 = g.cab1;
  const N = g.nose;
  const T = g.tail;
  const wingRows = L.spec.wingRows;
  const wy0 = wingRows.length ? L.rowY[Math.min(...wingRows)]! - 0.55 : 0;
  const wy1 = wingRows.length ? L.rowY[Math.max(...wingRows)]! + 0.55 : 0;
  const span = Wf * 1.25;
  const sweep = span * 0.55;
  const tipChord = (wy1 - wy0) * 0.42;
  const sy = y1 + T * (g.horiz ? 0.5 : 0.2);
  const sSpan = Wf * 0.6;
  const aisleCenter = L.aisleX + AISLE / 2;
  const M = g.M;
  const lavY = L.h + (g.horiz ? 0.34 : 0.22);
  const fuse = [
    `M ${x0} ${y0}`,
    `C ${x0} ${y0 - N * 0.42} ${mid - Wf * 0.2} ${y0 - N * 0.92} ${mid} ${y0 - N}`,
    `C ${mid + Wf * 0.2} ${y0 - N * 0.92} ${x1} ${y0 - N * 0.42} ${x1} ${y0}`,
    `L ${x1} ${y1}`,
    `C ${x1} ${y1 + T * 0.45} ${mid + Wf * 0.12} ${y1 + T * 0.92} ${mid + Wf * 0.06} ${y1 + T}`,
    `L ${mid - Wf * 0.06} ${y1 + T}`,
    `C ${mid - Wf * 0.12} ${y1 + T * 0.92} ${x0} ${y1 + T * 0.45} ${x0} ${y1} Z`,
  ].join(' ');
  const wing = (d: 1 | -1) => {
    const root = d === 1 ? x1 : x0;
    return `M ${root} ${wy0} L ${root + d * span} ${wy0 + sweep} L ${root + d * span} ${wy0 + sweep + tipChord} L ${root} ${wy1} Z`;
  };
  const stab = (d: 1 | -1) => {
    const root = mid + d * Wf * 0.18;
    return `M ${root} ${sy} L ${root + d * sSpan} ${sy + sSpan * 0.6} L ${root + d * sSpan} ${sy + sSpan * 0.6 + T * 0.14} L ${root} ${sy + T * 0.32} Z`;
  };
  const yw = y0 - N * 0.66;
  const windshield = (d: 1 | -1) =>
    `M ${mid + d * 0.08} ${yw} L ${mid + d * Wf * 0.2} ${yw + 0.32} L ${mid + d * Wf * 0.19} ${yw + 0.55} L ${mid + d * 0.07} ${yw + 0.36} Z`;
  const label = (x: number, y: number, text: string, cls: string, key: string) => {
    const p = g.P(x, y);
    return (
      <text key={key} className={cls} x={p.x} y={p.y} textAnchor="middle" dominantBaseline="central">
        {text}
      </text>
    );
  };

  return (
    <div
      ref={wrapRef}
      className={`sc-board${g.horiz ? ' is-h' : ''}`}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget && interactive) onSelect(null);
      }}
    >
      {ready && (
        <>
          <svg className="sc-plan" width={box.w} height={box.h} aria-hidden="true">
            <g transform={`matrix(${M.a} ${M.b} ${M.c} ${M.d} ${M.e} ${M.f})`}>
              {wingRows.length > 0 && (
                <g className="sc-wing">
                  <path d={wing(-1)} vectorEffect="non-scaling-stroke" />
                  <path d={wing(1)} vectorEffect="non-scaling-stroke" />
                  {([-1, 1] as const).map((d) => (
                    <rect
                      key={d}
                      className="sc-engine"
                      x={(d === 1 ? x1 : x0) + d * span * 0.42 - 0.3}
                      y={wy0 + sweep * 0.42 - 0.45}
                      width={0.6}
                      height={1.2}
                      rx={0.26}
                      vectorEffect="non-scaling-stroke"
                    />
                  ))}
                </g>
              )}
              <g className="sc-wing">
                <path d={stab(-1)} vectorEffect="non-scaling-stroke" />
                <path d={stab(1)} vectorEffect="non-scaling-stroke" />
              </g>
              <path className="sc-fuselage-shadow" transform="translate(0.06 0.08)" d={fuse} />
              <path className="sc-fuselage" d={fuse} vectorEffect="non-scaling-stroke" />
              <rect className="sc-fin" x={mid - 0.1} y={y1 + T * 0.3} width={0.2} height={T * 0.62} rx={0.1} vectorEffect="non-scaling-stroke" />
              <g className="sc-cockpit">
                <path d={windshield(-1)} vectorEffect="non-scaling-stroke" />
                <path d={windshield(1)} vectorEffect="non-scaling-stroke" />
              </g>
              <rect className="sc-aisle" x={L.aisleX + 0.06} y={-0.35} width={AISLE - 0.12} height={L.h + 0.7} rx={0.12} />
              {L.spec.exitRows.map((r) => {
                const y = L.rowY[r]!;
                return (
                  <g key={`x${r}`} className="sc-exit">
                    <path d={`M ${x0 - 0.06} ${y - 0.16} L ${x0 - 0.32} ${y} L ${x0 - 0.06} ${y + 0.16} Z`} vectorEffect="non-scaling-stroke" />
                    <path d={`M ${x1 + 0.06} ${y - 0.16} L ${x1 + 0.32} ${y} L ${x1 + 0.06} ${y + 0.16} Z`} vectorEffect="non-scaling-stroke" />
                  </g>
                );
              })}
              <rect className="sc-lav" x={0.12} y={lavY} width={0.88} height={0.48} rx={0.1} vectorEffect="non-scaling-stroke" />
            </g>
            {L.rowY.map((y, r) => label(aisleCenter, y, String(r + 1), 'sc-rowno', `r${r}`))}
            {label(0.56, lavY + 0.24, 'WC', 'sc-lav-text', 'wc')}
            {L.inopSeats.map((st) => {
              const p = g.P(st.x, st.y);
              return <rect key={st.label} className="sc-inop" x={p.x - seatSize / 2} y={p.y - seatSize / 2} width={seatSize} height={seatSize} rx={seatSize * 0.22} />;
            })}
            {L.inopSeats.map((st) => label(st.x, st.y, 'INOP', 'sc-inop-text', `i${st.label}`))}
          </svg>

          {L.seats.map((s, i) => {
            const p = g.seatPos[i]!;
            const cls = [
              'sc-seat',
              `is-${s.tier}`,
              hint.good.includes(i) ? 'is-good' : '',
              hint.bad.includes(i) ? 'is-bad' : '',
              dropTarget === i && drag !== null && drag.from !== i ? 'is-drop' : '',
            ]
              .filter(Boolean)
              .join(' ');
            return (
              <div key={s.id} className={cls} style={{ left: p.x - seatSize / 2, top: p.y - seatSize / 2, width: seatSize, height: seatSize }}>
                <span className="sc-seat-label">{s.label}</span>
              </div>
            );
          })}

          <svg className="sc-lines" width={box.w} height={box.h} aria-hidden="true">
            {feuds.map(([a, b]) => {
              const pa = tokenCenter(a);
              const pb = tokenCenter(b);
              return <line key={`${a}-${b}`} x1={pa.x} y1={pa.y} x2={pb.x} y2={pb.y} className="sc-feud" />;
            })}
            {focus &&
              statuses[focus.id] &&
              !statuses[focus.id]!.ok &&
              statuses[focus.id]!.mood === 'sweaty' &&
              statuses[focus.id]!.offenders.map((t) => {
                const pa = tokenCenter(focus.id);
                const pb = tokenCenter(t);
                return <line key={`l${t}`} x1={pa.x} y1={pa.y} x2={pb.x} y2={pb.y} className="sc-longing" />;
              })}
          </svg>

          {venue.guests.map((gu) => {
            const c = tokenCenter(gu.id);
            const st = statuses[gu.id];
            const mood: FaceMood = celebrating ? 'party' : (st?.mood ?? 'calm');
            const seatIdx = seatOf[gu.id]!;
            const cls = [
              'sc-token',
              st?.ok ? 'is-ok' : 'is-bad',
              selected === gu.id ? 'is-selected' : '',
              targets.includes(gu.id) ? 'is-target' : '',
              drag?.guest === gu.id ? 'is-drag' : '',
              !celebrating && st?.mood === 'angry' ? 'is-angry' : '',
              celebrating ? 'is-party' : '',
            ]
              .filter(Boolean)
              .join(' ');
            const style: CSSProperties = {
              width: tokenSize,
              height: tokenSize,
              transform: `translate3d(${c.x - tokenSize / 2}px, ${c.y - tokenSize / 2}px, 0)`,
            };
            return (
              <div
                key={gu.id}
                className={cls}
                style={style}
                onPointerDown={onDown(gu.id)}
                onPointerMove={onMove}
                onPointerUp={onUp}
                onPointerCancel={onCancel}
                onPointerEnter={(e) => e.pointerType === 'mouse' && onHover(gu.id)}
                onPointerLeave={(e) => e.pointerType === 'mouse' && onHover(null)}
                role="button"
                aria-label={`${gu.name}${st?.ok ? ', happy' : ', unhappy'}`}
              >
                <div className="sc-token-inner" style={celebrating ? { animationDelay: `${seatIdx * 45}ms` } : undefined}>
                  <GuestFace guest={gu} mood={mood} gaze={gazeOf(gu.id)} size={tokenSize} />
                </div>
                <span className="sc-hit" style={{ inset: -hitPad }} />
                {showNames && <span className={`sc-name${smallNames ? ' is-small' : ''}`} style={{ maxWidth: nameMax(gu.id) }}>{gu.short}</span>}
                {celebrating && <Confetti delay={seatIdx * 45} />}
              </div>
            );
          })}
          {bubbles.length > 0 && (
            <svg className="sc-leads" width={box.w} height={box.h} aria-hidden="true">
              {bubbles.map((bb) => (
                <line key={bb.gi} x1={bb.from.x} y1={bb.from.y} x2={bb.to.x} y2={bb.to.y} />
              ))}
            </svg>
          )}
          {bubbles.map((bb) => (
            <span key={bb.gi} className={`sc-bubble${bb.ok ? ' is-ok' : ''}`} style={{ left: bb.r.x, top: bb.r.y, width: bb.r.w }}>
              {bb.text}
            </span>
          ))}
        </>
      )}
    </div>
  );
}

let ruler: CanvasRenderingContext2D | null = null;
const textWidth = (text: string, px: number): number => {
  ruler ??= document.createElement('canvas').getContext('2d');
  if (!ruler) return text.length * px * 0.65;
  ruler.font = `900 ${px}px 'Nunito Variable', Nunito, sans-serif`;
  return ruler.measureText(text).width;
};

function Confetti({ delay }: { delay: number }) {
  const bits = useMemo(
    () =>
      Array.from({ length: 8 }, (_, i) => {
        const a = (i / 8) * Math.PI * 2 + Math.random() * 0.4;
        const d = 22 + Math.random() * 20;
        return {
          x: Math.cos(a) * d,
          y: Math.sin(a) * d - 12,
          c: ['#D9643A', '#E0A93B', '#63A082', '#3E3F5B'][i % 4]!,
          r: Math.random() * 360,
          sq: i % 3 === 0,
        };
      }),
    [],
  );
  return (
    <span className="sc-confetti" aria-hidden="true">
      {bits.map((b, i) => (
        <i
          key={i}
          style={
            {
              '--dx': `${b.x}px`,
              '--dy': `${b.y}px`,
              '--rot': `${b.r}deg`,
              background: b.c,
              borderRadius: b.sq ? '1px' : '50%',
              animationDelay: `${delay + 120}ms`,
            } as CSSProperties
          }
        />
      ))}
    </span>
  );
}
