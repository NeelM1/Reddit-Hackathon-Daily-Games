import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  CELL,
  GRID_COLS,
  GRID_ROWS,
  NAME_MAX,
  THEME_LIST,
  buildCourse,
  builderPar,
  cellShape,
  cleanName,
  featureFits,
  type FeatureKind,
  type FeatureSpec,
  type HoleSpec,
} from '../../shared/course';
import { PALETTES } from '../scene/palette';
import { draftToSpec, saveDraft, type Draft } from '../game/draft';
import { Close } from './icons';

type Tool = 'lane' | FeatureKind | 'erase';

const TOOLS: Array<{ id: Tool; label: string }> = [
  { id: 'lane', label: 'Lane' },
  { id: 'windmill', label: 'Windmill' },
  { id: 'brook', label: 'Brook' },
  { id: 'bumpers', label: 'Bumpers' },
  { id: 'sand', label: 'Sand' },
  { id: 'mound', label: 'Mound' },
  { id: 'erase', label: 'Clear tile' },
];

const HINTS: Record<Tool, string> = {
  lane: 'Drag across the island to lay the lane, tee to flag. Drag back to shorten it.',
  windmill: 'Tap a straight tile. Its blades sweep the tunnel shut on a steady beat.',
  brook: 'Tap a straight tile. Tap again to slide the footbridge.',
  bumpers: 'Tap a straight tile. Tap again for one, two or three posts.',
  sand: 'Tap a bend. The trap sits in its outer corner.',
  mound: 'Tap a straight tile. Tap again to nudge the hump.',
  erase: 'Tap a tile to take its feature off.',
};

/* drawing scale: one course unit → S svg units; one grid cell = CELL·S */
const S = 10 / CELL;
const CS = CELL * S;
const PAD = 4;
const VB_W = GRID_COLS * CS + PAD * 2;
const VB_H = GRID_ROWS * CS + PAD * 2;

const BRIDGE_STEPS = [0, 0.4, -0.4];
const MOUND_STEPS: Array<[number, number]> = [
  [0, 0],
  [0.25, 0.2],
  [-0.25, -0.2],
];

type Props = {
  draft: Draft;
  onChange: (d: Draft) => void;
  onTest: (spec: HoleSpec) => void;
  onClose: (() => void) | null;
  buildsLeft: number;
  loggedIn: boolean;
};

const dropInvalid = (path: Draft['path'], feats: Draft['feats']): Draft['feats'] =>
  path.map((_, i) => {
    const f = feats[i] ?? null;
    return f && featureFits(f.k, cellShape(path, i)) ? f : null;
  });

export const Builder = ({ draft, onChange, onTest, onClose, buildsLeft, loggedIn }: Props) => {
  const [tool, setTool] = useState<Tool>(draft.path.length < 3 ? 'lane' : 'windmill');
  const [note, setNote] = useState<string | null>(null);
  const history = useRef<Draft[]>([]);
  const [undoCount, setUndoCount] = useState(0);
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef(false);
  const live = useRef(draft);
  useEffect(() => {
    live.current = draft;
  }, [draft]);

  const pal = PALETTES[draft.theme];
  const par = builderPar(draft);
  const spec = useMemo(() => draftToSpec(draft), [draft]);
  const course = useMemo(() => (draft.path.length ? buildCourse(spec, 'draft') : null), [spec, draft.path.length]);

  // course coordinates are centred on the lane's bounding box; undo that to land on the grid
  const origin = useMemo(() => {
    if (!draft.path.length) return { x: 0, z: 0 };
    const xs = draft.path.map((c) => c[0]);
    const zs = draft.path.map((c) => c[1]);
    return { x: ((Math.min(...xs) + Math.max(...xs)) / 2) * CELL, z: ((Math.min(...zs) + Math.max(...zs)) / 2) * CELL };
  }, [draft.path]);
  const X = (x: number) => PAD + (x + origin.x + CELL / 2) * S;
  const Z = (z: number) => PAD + (z + origin.z + CELL / 2) * S;

  const commit = (next: Draft, remember = true) => {
    if (remember) {
      history.current = [...history.current.slice(-39), live.current];
      setUndoCount(history.current.length);
    }
    live.current = next;
    saveDraft(next);
    onChange(next);
  };

  const cellFrom = (e: ReactPointerEvent): [number, number] | null => {
    const svg = svgRef.current;
    const m = svg?.getScreenCTM();
    if (!svg || !m) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    const gx = Math.floor((p.x - PAD) / CS);
    const gz = Math.floor((p.y - PAD) / CS);
    if (gx < 0 || gz < 0 || gx >= GRID_COLS || gz >= GRID_ROWS) return null;
    return [gx, gz];
  };

  const indexOf = (path: Draft['path'], c: [number, number]) => path.findIndex((p) => p[0] === c[0] && p[1] === c[1]);
  const adjacent = (a: [number, number] | undefined, b: [number, number]) => !!a && Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) === 1;

  const laneAt = (c: [number, number], first: boolean) => {
    const d = live.current;
    const path = d.path;
    const at = indexOf(path, c);
    const last = path[path.length - 1];
    if (first) {
      if (!path.length) return commit({ ...d, path: [c], feats: [null] });
      if (at === path.length - 1) {
        if (path.length === 1) {
          drag.current = false;
          return commit({ ...d, path: [], feats: [] });
        }
        return;
      }
      if (at >= 0) {
        // grab the lane at that tile and carry on from there
        const p = path.slice(0, at + 1);
        return commit({ ...d, path: p, feats: dropInvalid(p, d.feats.slice(0, at + 1)) });
      }
      if (adjacent(last, c)) {
        const p = [...path, c];
        return commit({ ...d, path: p, feats: dropInvalid(p, [...d.feats, null]) });
      }
      drag.current = false;
      setNote('Lanes grow from the flag end. Drag from the flag, or tap a lane tile to cut back to it.');
      return;
    }
    // dragging
    if (at === path.length - 2 && at >= 0) {
      const p = path.slice(0, -1);
      return commit({ ...d, path: p, feats: dropInvalid(p, d.feats.slice(0, -1)) }, false);
    }
    if (at < 0 && adjacent(last, c)) {
      const p = [...path, c];
      commit({ ...d, path: p, feats: dropInvalid(p, [...d.feats, null]) }, false);
    }
  };

  const featureAt = (c: [number, number]) => {
    const d = live.current;
    const i = indexOf(d.path, c);
    if (i < 0) {
      setNote(tool === 'erase' ? 'That tile is not on the lane.' : 'Put features on the lane. Switch to Lane to extend it.');
      return;
    }
    const cur = d.feats[i] ?? null;
    if (tool === 'erase' || tool === 'lane') {
      if (!cur) return;
      const feats = [...d.feats];
      feats[i] = null;
      return commit({ ...d, feats });
    }
    const shape = cellShape(d.path, i);
    if (!featureFits(tool, shape)) {
      setNote(shape === 'end' ? 'The tee and the cup tiles stay clear.' : tool === 'sand' ? 'Sand traps go on bends.' : `The ${tool} needs a straight tile.`);
      return;
    }
    let next: FeatureSpec;
    if (tool === 'windmill') next = { k: 'windmill' };
    else if (tool === 'sand') next = { k: 'sand' };
    else if (tool === 'brook') {
      const step = cur?.k === 'brook' ? (BRIDGE_STEPS.indexOf(cur.o) + 1) % BRIDGE_STEPS.length : 0;
      next = { k: 'brook', o: BRIDGE_STEPS[step] ?? 0 };
    } else if (tool === 'bumpers') {
      next = { k: 'bumpers', l: cur?.k === 'bumpers' ? (((cur.l + 1) % 3) as 0 | 1 | 2) : 0 };
    } else {
      const step = cur?.k === 'mound' ? (MOUND_STEPS.findIndex(([x, z]) => x === cur.dx && z === cur.dz) + 1) % MOUND_STEPS.length : 0;
      const [dx, dz] = MOUND_STEPS[step] ?? [0, 0];
      next = { k: 'mound', dx, dz };
    }
    // one windmill per hole: placing a new one moves it
    const feats = d.feats.map((f) => (tool === 'windmill' && f?.k === 'windmill' ? null : f));
    feats[i] = next;
    commit({ ...d, feats });
  };

  const onDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    const c = cellFrom(e);
    if (!c) return;
    setNote(null);
    if (tool === 'lane') {
      drag.current = true;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        /* synthetic or already-released pointer */
      }
      laneAt(c, true);
    } else featureAt(c);
  };
  const onMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (!drag.current || tool !== 'lane') return;
    const c = cellFrom(e);
    if (c) laneAt(c, false);
  };
  const onUp = () => {
    drag.current = false;
  };

  const undo = () => {
    const prev = history.current.pop();
    setUndoCount(history.current.length);
    if (!prev) return;
    live.current = prev;
    saveDraft(prev);
    onChange(prev);
  };

  const clear = () => commit({ ...live.current, path: [], feats: [] });

  const name = cleanName(draft.name);
  const ready = draft.path.length >= 3 && name.length > 0;
  const blocker = draft.path.length < 3 ? `Lay ${3 - draft.path.length} more tile${draft.path.length === 2 ? '' : 's'} of lane` : !name ? 'Name your hole' : null;
  const hint = note ?? HINTS[tool];

  /* ── drawing ── */
  const plots = [];
  for (let gz = 0; gz < GRID_ROWS; gz++)
    for (let gx = 0; gx < GRID_COLS; gx++)
      plots.push(<rect key={`${gx},${gz}`} x={PAD + gx * CS + 0.6} y={PAD + gz * CS + 0.6} width={CS - 1.2} height={CS - 1.2} rx={1.4} className="bd-plot" style={{ fill: (gx + gz) % 2 ? pal.grass : pal.grassAlt }} />);

  return (
    <div className="builder">
      <div className="bd-top">
        <div className="plate bd-title">
          <div className="eyebrow num">Your hole · par {par}</div>
          <input
            className="bd-name"
            value={draft.name}
            maxLength={NAME_MAX + 4}
            onChange={(e) => commit({ ...draft, name: e.target.value }, false)}
            onBlur={() => commit({ ...draft, name: cleanName(draft.name) }, false)}
            aria-label="Hole name"
            placeholder="Name your hole"
            spellCheck={false}
          />
          <div className="bd-themes" role="radiogroup" aria-label="Island">
            {THEME_LIST.map((t) => (
              <button
                key={t}
                role="radio"
                aria-checked={draft.theme === t}
                aria-label={t}
                className={`bd-swatch${draft.theme === t ? ' on' : ''}`}
                style={{ background: `linear-gradient(135deg, ${PALETTES[t].grass} 50%, ${PALETTES[t].trees[0] ?? PALETTES[t].grass} 50%)` }}
                onClick={() => commit({ ...draft, theme: t })}
              />
            ))}
          </div>
        </div>
        {onClose && (
          <button className="coin" style={{ background: '#fff' }} onClick={onClose} aria-label="Leave the builder">
            <span style={{ color: 'var(--ink)', display: 'grid' }}>
              <Close />
            </span>
          </button>
        )}
      </div>

      <div className="bd-board">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${VB_W} ${VB_H}`}
          className="bd-svg"
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          role="application"
          aria-label="Island grid. Drag to lay the lane, tap tiles to place features."
        >
          <defs>
            <radialGradient id="bd-mound">
              <stop offset="0" stopColor="#ffffff" stopOpacity="0.55" />
              <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
            </radialGradient>
          </defs>
          <rect x={1.2} y={2.6} width={VB_W - 2.4} height={VB_H - 2.4} rx={4} style={{ fill: pal.dirt }} />
          <rect x={1.2} y={1.2} width={VB_W - 2.4} height={VB_H - 3} rx={4} style={{ fill: pal.grassAlt }} />
          {plots}
          {course && (
            <g pointerEvents="none">
              {course.cells.map((c, i) => (
                <rect key={i} x={X(c.x) - CS / 2} y={Z(c.z) - CS / 2} width={CS} height={CS} style={{ fill: i % 2 ? pal.fairA : pal.fairB }} />
              ))}
              {course.mounds.slice(0, -1).map((m, i) => (
                <circle key={i} cx={X(m.x)} cy={Z(m.z)} r={m.r * S} fill="url(#bd-mound)" />
              ))}
              {course.sand.map((r, i) => (
                <rect key={i} x={X(r.minX)} y={Z(r.minZ)} width={(r.maxX - r.minX) * S} height={(r.maxZ - r.minZ) * S} rx={2.2} style={{ fill: pal.sand }} />
              ))}
              {course.water.map((r, i) => (
                <rect key={i} x={X(r.minX)} y={Z(r.minZ)} width={(r.maxX - r.minX) * S} height={(r.maxZ - r.minZ) * S} style={{ fill: pal.water }} />
              ))}
              {course.bridges.map((r, i) => (
                <rect key={i} x={X(r.minX)} y={Z(r.minZ)} width={(r.maxX - r.minX) * S} height={(r.maxZ - r.minZ) * S} rx={0.5} style={{ fill: pal.railTop }} className="bd-bridge" />
              ))}
              {course.walls.map((w, i) => (
                <line key={i} x1={X(w.ax)} y1={Z(w.az)} x2={X(w.bx)} y2={Z(w.bz)} className={w.mill ? 'bd-mill-wall' : 'bd-rail'} style={{ stroke: w.mill ? '#c9b79c' : pal.rail }} />
              ))}
              {course.bumpers.map((b, i) => (
                <g key={i}>
                  <circle cx={X(b.x)} cy={Z(b.z)} r={b.r * S} className="bd-bumper" />
                  <circle cx={X(b.x)} cy={Z(b.z)} r={b.r * S * 0.45} fill="#fff" />
                </g>
              ))}
              {course.windmill && (
                <g transform={`translate(${X(course.windmill.x)} ${Z(course.windmill.z)})`}>
                  <g className="bd-blades">
                    {[0, 90, 180, 270].map((a) => (
                      <rect key={a} x={-0.6} y={-6.8} width={1.2} height={6.3} rx={0.4} transform={`rotate(${a + 45})`} className="bd-blade" />
                    ))}
                  </g>
                  <circle r={1.3} fill="#7a4b2a" />
                </g>
              )}
              <g transform={`translate(${X(course.tee.x)} ${Z(course.tee.z)})`}>
                <rect x={-2.2} y={-2.2} width={4.4} height={4.4} rx={0.8} className="bd-tee" />
                <circle r={1.15} fill="#fff" stroke="rgba(20,50,74,.35)" strokeWidth={0.3} />
              </g>
              {course.cells.length > 1 && (
                <g transform={`translate(${X(course.cup.x)} ${Z(course.cup.z)})`}>
                  <circle r={1.35} fill="#173a2a" />
                  <line x1={0} y1={0} x2={0} y2={-6.4} stroke="#fff" strokeWidth={0.5} />
                  <path d="M0 -6.4 L4 -5.2 L0 -4" style={{ fill: 'var(--flag)' }} />
                </g>
              )}
            </g>
          )}
        </svg>
      </div>

      <div className="bd-bottom">
        <div className="plate bd-hint" aria-live="polite">
          {hint}
        </div>
        <div className="bd-tools" role="toolbar" aria-label="Builder tools">
          {TOOLS.map((t) => (
            <button key={t.id} className={`bd-tool${tool === t.id ? ' on' : ''}`} aria-pressed={tool === t.id} onClick={() => (setTool(t.id), setNote(null))}>
              <ToolIcon id={t.id} />
              <span>{t.label}</span>
            </button>
          ))}
        </div>
        <div className="bd-actions">
          <button className="btn btn-plain bd-small" onClick={undo} disabled={undoCount === 0}>
            Undo
          </button>
          <button className="btn btn-plain bd-small" onClick={clear} disabled={draft.path.length === 0}>
            Clear
          </button>
          <button className="btn btn-turf bd-test" disabled={!ready} onClick={() => onTest(draftToSpec(live.current))}>
            {blocker ?? 'Test putt'}
          </button>
        </div>
        <div className="bd-foot">
          {loggedIn ? `Hole it out once to post it. ${buildsLeft} post${buildsLeft === 1 ? '' : 's'} left today.` : 'Log in to Reddit to post your hole.'}
        </div>
      </div>
    </div>
  );
};

const ToolIcon = ({ id }: { id: Tool }) => {
  const common = { width: 26, height: 26, viewBox: '0 0 26 26', 'aria-hidden': true } as const;
  switch (id) {
    case 'lane':
      return (
        <svg {...common}>
          <path d="M5 21 V9 a4 4 0 0 1 4 -4 H21" fill="none" stroke="#b8722f" strokeWidth={8} strokeLinejoin="round" />
          <path d="M5 21 V9 a4 4 0 0 1 4 -4 H21" fill="none" stroke="#5ccf45" strokeWidth={5.4} strokeLinejoin="round" />
        </svg>
      );
    case 'windmill':
      return (
        <svg {...common}>
          <rect x={9} y={12} width={8} height={11} rx={1} fill="#c9b79c" />
          <g transform="translate(13 11)">
            {[45, 135, 225, 315].map((a) => (
              <rect key={a} x={-1} y={-9} width={2} height={8.5} rx={0.8} fill="#fff" stroke="#e8402f" strokeWidth={0.8} transform={`rotate(${a})`} />
            ))}
            <circle r={1.6} fill="#7a4b2a" />
          </g>
        </svg>
      );
    case 'brook':
      return (
        <svg {...common}>
          <rect x={2} y={9} width={22} height={8} rx={2} fill="#5fd0f2" />
          <rect x={10} y={6} width={6} height={14} rx={1} fill="#d08a40" />
        </svg>
      );
    case 'bumpers':
      return (
        <svg {...common}>
          {[
            [8, 9],
            [18, 9],
            [13, 18],
          ].map(([x, y]) => (
            <g key={`${x}${y}`}>
              <circle cx={x} cy={y} r={4} fill="#e8402f" />
              <circle cx={x} cy={y} r={1.6} fill="#fff" />
            </g>
          ))}
        </svg>
      );
    case 'sand':
      return (
        <svg {...common}>
          <path d="M4 18 C4 9 9 5 17 5 C22 5 23 9 21 13 C19 18 13 22 7 22 C5 22 4 20 4 18 Z" fill="#ead391" />
        </svg>
      );
    case 'mound':
      return (
        <svg {...common}>
          <ellipse cx={13} cy={15} rx={10} ry={7} fill="#4fc23b" />
          <ellipse cx={11} cy={12.5} rx={5} ry={3} fill="#9be37f" />
        </svg>
      );
    default:
      return (
        <svg {...common}>
          <rect x={5} y={5} width={16} height={16} rx={3} fill="none" stroke="currentColor" strokeWidth={2} strokeDasharray="3 2.5" />
          <path d="M9 9 L17 17 M17 9 L9 17" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" />
        </svg>
      );
  }
};
