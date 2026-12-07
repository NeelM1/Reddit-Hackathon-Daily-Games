import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { RotateCw } from 'lucide-react';
import type { PackItem } from '../../shared/items';
import { evaluate, makeContext, type Constraint } from '../../shared/engine/constraints';
import {
  bbox,
  buildBoard,
  fits,
  nextRot,
  rotateShape,
  type Placement,
  type Rotation,
} from '../../shared/engine/geometry';
import { loadDraft, saveDraft } from '../lib/api';
import { Piece } from './Piece';
import { Rules } from './Rules';
import { Suitcase, type Metrics } from './Suitcase';

interface Ghost {
  row: number;
  col: number;
  ok: boolean;
}

interface Drag {
  itemId: string;
  rot: Rotation;
  /** Grab point inside the piece, in grid pitches from its top-left. */
  gr: number;
  gc: number;
  x: number;
  y: number;
  sx: number;
  sy: number;
  moved: boolean;
  from: 'tray' | 'board';
  ghost: Ghost | null;
}

interface Props {
  items: readonly PackItem[];
  constraints: readonly Constraint[];
  /** Key for the saved draft (a date, or practice-<date>). */
  scope: string;
  busy: boolean;
  error: string | null;
  onPack: (placements: Placement[], elapsedMs: number) => void;
}

const TRAY_CELL = 34;
const TRAY_GAP = 4;
const DRAG_SLOP = 6;

export const Play = ({ items, constraints, scope, busy, error, onPack }: Props) => {
  const draft = useMemo(() => loadDraft(scope), [scope]);
  const validIds = useMemo(() => new Set(items.map((i) => i.id)), [items]);
  const [placements, setPlacements] = useState<Record<string, Placement>>(() =>
    Object.fromEntries((draft?.placements ?? []).filter((p) => validIds.has(p.itemId)).map((p) => [p.itemId, p])),
  );
  const [trayRot, setTrayRot] = useState<Record<string, Rotation>>(() => draft?.trayRot ?? {});
  const [startedAt, setStartedAt] = useState<number | null>(() => draft?.startedAt ?? null);
  const [selected, setSelected] = useState<string | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [hoverGhost, setHoverGhost] = useState<Ghost | null>(null);
  const [shake, setShake] = useState<string | null>(null);
  const [hint, setHint] = useState<string | null>(null);

  const gridRef = useRef<HTMLDivElement>(null);
  const metricsRef = useRef<Metrics>({ cell: 60, gap: 8, pitch: 68, size: 332 });
  const dragRef = useRef<Drag | null>(null);
  dragRef.current = drag;

  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const list = useMemo(() => Object.values(placements), [placements]);

  useEffect(() => {
    saveDraft(scope, { placements: list, trayRot, startedAt });
  }, [scope, list, trayRot, startedAt]);

  const markStarted = useCallback(() => setStartedAt((s) => s ?? Date.now()), []);

  const flashShake = (id: string) => {
    setShake(id);
    window.setTimeout(() => setShake((s) => (s === id ? null : s)), 340);
  };

  /** Board without one item (the one being moved). */
  const boardWithout = useCallback(
    (id: string) => buildBoard(items, list.filter((p) => p.itemId !== id)).board,
    [items, list],
  );

  /** Snap a piece whose grab point is under (x, y) to the grid. */
  const ghostAt = useCallback(
    (itemId: string, rot: Rotation, gr: number, gc: number, x: number, y: number): Ghost | null => {
      const el = gridRef.current;
      const item = byId.get(itemId);
      if (!el || !item) return null;
      const rect = el.getBoundingClientRect();
      const { pitch } = metricsRef.current;
      const margin = pitch * 0.6;
      if (x < rect.left - margin || x > rect.right + margin || y < rect.top - margin || y > rect.bottom + margin) return null;
      const row = Math.round((y - rect.top) / pitch - gr);
      const col = Math.round((x - rect.left) / pitch - gc);
      return { row, col, ok: fits(boardWithout(itemId), item, { row, col, rot }) };
    },
    [byId, boardWithout],
  );

  const rotOf = (id: string): Rotation => placements[id]?.rot ?? trayRot[id] ?? 0;

  /* ───────── rotation ───────── */

  const rotate = useCallback(
    (id: string) => {
      const item = byId.get(id);
      if (!item) return;
      const d = dragRef.current;
      if (d && d.itemId === id) {
        const h = bbox(rotateShape(item.shape, d.rot)).h;
        const rot = nextRot(d.rot);
        const gr = d.gc;
        const gc = h - d.gr;
        setDrag({ ...d, rot, gr, gc, ghost: d.moved ? ghostAt(id, rot, gr, gc, d.x, d.y) : null });
        return;
      }
      const placed = placements[id];
      if (placed) {
        const old = bbox(rotateShape(item.shape, placed.rot));
        const rot = nextRot(placed.rot);
        const nb = bbox(rotateShape(item.shape, rot));
        const cr = placed.row + old.h / 2;
        const cc = placed.col + old.w / 2;
        const base = { row: Math.round(cr - nb.h / 2), col: Math.round(cc - nb.w / 2) };
        const board = boardWithout(id);
        const tries = [
          [0, 0],
          [0, -1],
          [-1, 0],
          [0, 1],
          [1, 0],
          [-1, -1],
          [1, 1],
          [-1, 1],
          [1, -1],
        ] as const;
        for (const [dr, dc] of tries) {
          const p = { row: base.row + dr, col: base.col + dc, rot };
          if (fits(board, item, p)) {
            setPlacements((ps) => ({ ...ps, [id]: { itemId: id, ...p } }));
            return;
          }
        }
        flashShake(id);
        return;
      }
      setTrayRot((t) => ({ ...t, [id]: nextRot(t[id] ?? 0) }));
    },
    [byId, placements, boardWithout, ghostAt],
  );

  const rotateCurrent = useCallback(() => {
    const target = dragRef.current?.itemId ?? selected;
    if (target) rotate(target);
    else {
      setHint('Pick an item first, then rotate it.');
      window.setTimeout(() => setHint(null), 1800);
    }
  }, [rotate, selected]);

  /* ───────── dragging ───────── */

  const startDrag = (e: ReactPointerEvent<HTMLDivElement>, id: string, from: 'tray' | 'board', pitch: number) => {
    if (busy || e.button === 2) return;
    e.preventDefault();
    e.stopPropagation();
    markStarted();
    const rect = e.currentTarget.getBoundingClientRect();
    setDrag({
      itemId: id,
      rot: rotOf(id),
      gr: (e.clientY - rect.top) / pitch,
      gc: (e.clientX - rect.left) / pitch,
      x: e.clientX,
      y: e.clientY,
      sx: e.clientX,
      sy: e.clientY,
      moved: false,
      from,
      ghost: null,
    });
  };

  useEffect(() => {
    if (!drag) return;
    const move = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      // Grab offsets are in pitches, so a small tray piece keeps the same grab point at board scale.
      const moved = d.moved || Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > DRAG_SLOP;
      setDrag({
        ...d,
        x: e.clientX,
        y: e.clientY,
        moved,
        ghost: moved ? ghostAt(d.itemId, d.rot, d.gr, d.gc, e.clientX, e.clientY) : null,
      });
    };
    const up = () => {
      const d = dragRef.current;
      setDrag(null);
      if (!d) return;
      if (!d.moved) {
        setSelected((s) => (s === d.itemId ? null : d.itemId));
        return;
      }
      const { itemId, rot, ghost } = d;
      if (ghost?.ok) {
        setPlacements((ps) => ({ ...ps, [itemId]: { itemId, row: ghost.row, col: ghost.col, rot } }));
        setSelected(null);
      } else if (ghost) {
        flashShake(itemId);
        if (d.from === 'tray') setTrayRot((t) => ({ ...t, [itemId]: rot }));
      } else {
        // Dropped outside the case: back to the tray, keeping its turn.
        setPlacements((ps) => {
          const { [itemId]: _gone, ...rest } = ps;
          return rest;
        });
        setTrayRot((t) => ({ ...t, [itemId]: rot }));
        setSelected(null);
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
  }, [drag !== null, ghostAt]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ───────── click-to-place ───────── */

  const centreGhost = (e: { clientX: number; clientY: number }): Ghost | null => {
    if (!selected) return null;
    const item = byId.get(selected);
    if (!item) return null;
    const rot = rotOf(selected);
    const b = bbox(rotateShape(item.shape, rot));
    return ghostAt(selected, rot, b.h / 2, b.w / 2, e.clientX, e.clientY);
  };

  const onBoardPointerMove = (e: ReactPointerEvent) => {
    if (drag || e.pointerType !== 'mouse') return;
    setHoverGhost(centreGhost(e));
  };

  const onBoardClick = (e: ReactPointerEvent) => {
    if (drag || !selected) return;
    const g = centreGhost(e);
    if (!g) return;
    if (g.ok) {
      markStarted();
      setPlacements((ps) => ({ ...ps, [selected]: { itemId: selected, row: g.row, col: g.col, rot: rotOf(selected) } }));
      setSelected(null);
      setHoverGhost(null);
    } else flashShake(selected);
  };

  /* ───────── keyboard ───────── */

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        rotateCurrent();
      } else if (e.key === 'Escape') setSelected(null);
      else if ((e.key === 'Backspace' || e.key === 'Delete') && selected && placements[selected]) {
        const id = selected;
        setPlacements((ps) => {
          const { [id]: _gone, ...rest } = ps;
          return rest;
        });
        setSelected(null);
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [rotateCurrent, selected, placements]);

  /* ───────── derived ───────── */

  const ctx = useMemo(() => makeContext(items, list), [items, list]);
  const statuses = useMemo(() => constraints.map((c) => evaluate(c, ctx)), [constraints, ctx]);
  const unplaced = items.filter((i) => !placements[i.id]);
  const allIn = unplaced.length === 0;
  const dragging = drag?.moved ? drag : null;
  const ghost = dragging ? dragging.ghost : hoverGhost && selected ? hoverGhost : null;
  const ghostItem = dragging ? byId.get(dragging.itemId) : selected ? byId.get(selected) : undefined;
  const ghostRot = dragging ? dragging.rot : selected ? rotOf(selected) : 0;

  const pack = () => {
    if (!allIn || busy) return;
    onPack(list, startedAt ? Date.now() - startedAt : 0);
  };

  const onContext = (e: React.MouseEvent, id?: string) => {
    e.preventDefault();
    const target = id ?? dragRef.current?.itemId ?? selected;
    if (!target) return;
    if (id && !dragRef.current) setSelected(id);
    rotate(target);
  };

  return (
    <div
      className="mx-auto grid w-full max-w-[1180px] grid-cols-1 gap-6 px-4 pb-10 md:grid-cols-[minmax(230px,0.95fr)_minmax(320px,1.35fr)_minmax(250px,0.95fr)] md:gap-8 md:px-8"
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* rules */}
      <section className="order-1 md:pt-3">
        <h2 className="label-caps mb-2 px-2 text-ink-faint">Packing rules</h2>
        <Rules items={items} constraints={constraints} statuses={statuses} />
      </section>

      {/* case */}
      <section className="order-2 flex flex-col items-center">
        <Suitcase gridRef={gridRef}>
          {(m) => {
            metricsRef.current = m;
            return (
              <div
                className="absolute inset-0"
                onPointerMove={onBoardPointerMove}
                onPointerLeave={() => setHoverGhost(null)}
                onPointerUp={onBoardClick}
                onContextMenu={(e) => onContext(e)}
              >
                {ghost && ghostItem && (
                  <Piece
                    item={ghostItem}
                    rot={ghostRot}
                    cell={m.cell}
                    gap={m.gap}
                    variant={ghost.ok ? 'ghost-ok' : 'ghost-bad'}
                    style={{ position: 'absolute', left: ghost.col * m.pitch, top: ghost.row * m.pitch, pointerEvents: 'none', zIndex: 5 }}
                  />
                )}
                {list.map((p) => {
                  const item = byId.get(p.itemId)!;
                  const hidden = dragging?.itemId === p.itemId;
                  return (
                    <div
                      key={p.itemId}
                      className={`absolute cursor-grab active:cursor-grabbing ${shake === p.itemId ? 'animate-shake' : ''}`}
                      style={{ left: p.col * m.pitch, top: p.row * m.pitch, opacity: hidden ? 0.25 : 1, zIndex: 2 }}
                      onPointerDown={(e) => startDrag(e, p.itemId, 'board', m.pitch)}
                      onContextMenu={(e) => {
                        e.stopPropagation();
                        onContext(e, p.itemId);
                      }}
                      role="button"
                      aria-label={`${item.name}, packed. Drag to move, R to rotate.`}
                      title={item.name}
                    >
                      <Piece item={item} rot={p.rot} cell={m.cell} gap={m.gap} selected={selected === p.itemId} />
                    </div>
                  );
                })}
              </div>
            );
          }}
        </Suitcase>
        <p className="mt-4 hidden text-center font-mono text-[11px] tracking-wide text-ink-faint md:block">
          Drag or tap to place · <kbd className="rounded border border-ink-faint/50 px-1">R</kbd> or right-click to rotate ·
          drag out to unpack
        </p>
      </section>

      {/* pack + tray */}
      <section className="order-3 flex flex-col gap-3 md:pt-3">
        <button
          type="button"
          disabled={!allIn || busy}
          onClick={pack}
          className={`h-14 w-full rounded-2xl font-mono text-[15px] font-medium tracking-[0.3em] transition-all ${
            allIn
              ? 'bg-forest text-cream shadow-[0_8px_20px_-10px_rgba(47,107,79,0.9)] hover:brightness-110 active:scale-[0.99]'
              : 'cursor-not-allowed bg-[#b9b4aa] text-cream/90'
          }`}
        >
          {busy ? 'PACKING…' : 'PACK'}
        </button>
        <p className="-mt-1 text-center text-[13px] text-ink-soft">Pack is final - double-check before you commit.</p>
        {error && <p className="rounded-xl bg-brick-soft px-3 py-2 text-center text-[13px] text-brick">{error}</p>}

        <div className="relative flex min-h-[220px] flex-col rounded-[22px] bg-panel p-3 shadow-[inset_0_2px_0_rgba(255,255,255,0.7)] md:max-h-[430px]">
          <div className="mb-2 flex items-center justify-between">
            <span className="label-caps rounded-full bg-forest-soft px-3 py-1 text-[10px] text-forest">
              {unplaced.length} left
            </span>
            <button
              type="button"
              onClick={rotateCurrent}
              className="label-caps flex items-center gap-1.5 rounded-full bg-ink-soft px-3 py-1 text-[10px] text-cream transition-colors hover:bg-ink"
            >
              <RotateCw size={12} strokeWidth={2.5} /> Rotate
            </button>
          </div>
          {hint && <p className="mb-1 animate-rise text-center text-[12px] text-ink-soft">{hint}</p>}
          <div className="tray-scroll -mx-1 flex-1 overflow-y-auto overflow-x-hidden px-1">
            {unplaced.length === 0 ? (
              <div className="grid h-full min-h-[160px] place-items-center text-center">
                <p className="font-serif text-lg italic text-ink-soft">
                  Everything&rsquo;s in.
                  <br />
                  <span className="text-[14px] not-italic">Check the rules, then pack.</span>
                </p>
              </div>
            ) : (
              <ul className="flex flex-wrap content-start items-end justify-center gap-x-3 gap-y-4 py-2">
                {unplaced.map((item) => {
                  const rot = trayRot[item.id] ?? 0;
                  const lifted = dragging?.itemId === item.id;
                  return (
                    <li key={item.id} className="flex min-w-[78px] flex-col items-center gap-1.5">
                      <div
                        className={`no-touch cursor-grab rounded-xl p-1 transition-transform active:cursor-grabbing ${
                          selected === item.id ? 'bg-cream/80 ring-2 ring-forest' : 'hover:-translate-y-0.5'
                        } ${shake === item.id ? 'animate-shake' : ''}`}
                        style={{ opacity: lifted ? 0.3 : 1 }}
                        onContextMenu={(e) => {
                          e.stopPropagation();
                          onContext(e, item.id);
                        }}
                        role="button"
                        aria-pressed={selected === item.id}
                        aria-label={`${item.name}. Drag into the case, or tap then tap a spot.`}
                      >
                        <div onPointerDown={(e) => startDrag(e, item.id, 'tray', TRAY_CELL + TRAY_GAP)}>
                          <Piece item={item} rot={rot} cell={TRAY_CELL} gap={TRAY_GAP} />
                        </div>
                      </div>
                      <span className="text-center text-[12px] leading-tight text-ink-soft">{item.name}</span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </section>

      {/* the piece under your finger */}
      {dragging &&
        (() => {
          const item = byId.get(dragging.itemId)!;
          const m = metricsRef.current;
          return (
            <div
              className="pointer-events-none fixed z-50"
              style={{
                left: dragging.x - dragging.gc * m.pitch,
                top: dragging.y - dragging.gr * m.pitch,
                opacity: dragging.ghost?.ok ? 0.55 : 0.92,
                transform: 'scale(1.03)',
                filter: 'drop-shadow(0 10px 14px rgba(44,42,38,0.28))',
              }}
            >
              <Piece item={item} rot={dragging.rot} cell={m.cell} gap={m.gap} />
            </div>
          );
        })()}
    </div>
  );
};
