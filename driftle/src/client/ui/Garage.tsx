import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Canvas, useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { Eraser, Grid3x3, Minus, PaintBucket, Pencil, Pipette, Plus, Redo2, Undo2 } from 'lucide-react';
import { showLoginPrompt } from '@devvit/web/client';
import { CHASSIS, type ChassisId, type Livery } from '../../shared/livery';
import { applyDecal, ATLAS_H, ATLAS_W, DECALS, FACES, faceAt, PaintJob, type DecalId } from '../../shared/paint';
import { CarModel } from '../scene/CarModel';
import { drawPaint, drawPixel, makeTexture } from '../scene/paintTexture';
import { game } from '../state/game';
import { useStore } from '../state/store';
import { ColorPicker } from './ColorPicker';

type Tool = 'pencil' | 'fill' | 'erase' | 'pick';
type Tab = 'paint' | 'decals' | 'vehicles';

const SCALE = 8;
const QUICK = ['#f5b82e', '#ef4444', '#f97316', '#22c55e', '#14b8a6', '#3b82f6', '#8b5cf6', '#ec4899', '#f8fafc', '#94a3b8', '#334155', '#111827'];

/** Side-profile silhouettes for the vehicle picker. */
const SILHOUETTE: Record<ChassisId, string> = {
  hatch: 'M3 21h42v-8l-4-1-6-8H16l-7 8-6 1z',
  sedan: 'M2 21h44v-7l-9-1-6-7H17l-6 7-9 1z',
  wedge: 'M2 21h44v-4l-15-3-6-5h-7l-4 5L2 16z',
  kei: 'M3 21h42v-8H24V4h-9l-6 9H3z',
};

/* ───────────────────────── paint editor state ───────────────────────── */

/** All mutable editing state lives here; React components only call its methods. */
class PaintEditor {
  job: PaintJob;
  readonly canvas = document.createElement('canvas');
  readonly texture: THREE.CanvasTexture;
  undoStack: string[] = [];
  redoStack: string[] = [];
  savedPaint: string;
  private grid = true;
  private tool: Tool = 'pencil';
  private brush = 1;
  private color = '#f5b82e';
  private spin = { angle: 0.6, dragging: false, painting: false, lastX: 0, idle: 0 };

  constructor(paint: string) {
    this.job = PaintJob.decode(paint) ?? PaintJob.solid('#f5b82e');
    this.savedPaint = this.job.encode();
    this.texture = makeTexture(this.canvas);
    this.redraw();
  }

  configure(opts: { tool: Tool; brush: number; color: string; grid: boolean }): void {
    const gridChanged = opts.grid !== this.grid;
    this.tool = opts.tool;
    this.brush = opts.brush;
    this.color = opts.color;
    this.grid = opts.grid;
    if (gridChanged) this.redraw();
  }

  redraw(): void {
    drawPaint(this.canvas, this.job, SCALE, this.grid);
    this.texture.needsUpdate = true;
  }

  private snapshot(): void {
    this.undoStack.push(this.job.encode());
    if (this.undoStack.length > 40) this.undoStack.shift();
    this.redoStack = [];
  }

  /** Applies the current tool at an atlas pixel. Returns the color under the eyedropper. */
  paintAt(x: number, y: number, first: boolean): string | null {
    const face = faceAt(x, y);
    if (!face) return null;
    const j = this.job;
    if (this.tool === 'pick') return first ? j.get(x, y) : null;
    if (first) this.snapshot();
    if (this.tool === 'fill') {
      if (first) {
        j.fill(x, y, this.color);
        this.redraw();
      }
      return null;
    }
    const ink = this.tool === 'erase' ? (j.palette[0] ?? '#ffffff') : this.color;
    const r = FACES[face];
    const half = Math.floor((this.brush - 1) / 2);
    for (let dy = -half; dy < this.brush - half; dy++) {
      for (let dx = -half; dx < this.brush - half; dx++) {
        const px = x + dx;
        const py = y + dy;
        if (px < r.x || py < r.y || px >= r.x + r.w || py >= r.y + r.h) continue;
        j.set(px, py, ink);
        drawPixel(this.canvas, j, px, py, SCALE, this.grid);
      }
    }
    this.texture.needsUpdate = true;
    return null;
  }

  decal(id: DecalId, digit: number): void {
    this.snapshot();
    applyDecal(this.job, id, this.color, digit);
    this.redraw();
  }

  undo(): void {
    const prev = this.undoStack.pop();
    if (!prev) return;
    this.redoStack.push(this.job.encode());
    this.job = PaintJob.decode(prev) ?? this.job;
    this.redraw();
  }

  redo(): void {
    const next = this.redoStack.pop();
    if (!next) return;
    this.undoStack.push(this.job.encode());
    this.job = PaintJob.decode(next) ?? this.job;
    this.redraw();
  }

  markSaved(paint: string): void {
    this.savedPaint = paint;
  }

  /* turntable: auto-spins after 2.5 s idle, drag outside the car to turn it */
  tick(dt: number): number {
    const st = this.spin;
    st.idle += dt;
    if (!st.dragging && !st.painting && st.idle > 2.5) st.angle += dt * 0.25;
    return st.angle;
  }
  beginPaint(): void {
    this.spin.painting = true;
    this.spin.dragging = false;
    this.spin.idle = 0;
  }
  isPainting(): boolean {
    return this.spin.painting;
  }
  beginSpin(x: number): void {
    if (this.spin.painting) return;
    this.spin.dragging = true;
    this.spin.lastX = x;
    this.spin.idle = 0;
  }
  moveSpin(x: number): void {
    if (!this.spin.dragging || this.spin.painting) return;
    this.spin.angle += (x - this.spin.lastX) * 0.01;
    this.spin.lastX = x;
  }
  /** Ends any drag; returns true when a paint stroke just finished. */
  release(): boolean {
    const wasPainting = this.spin.painting;
    this.spin.dragging = false;
    this.spin.painting = false;
    return wasPainting;
  }
  dispose(): void {
    this.texture.dispose();
  }
}

/* ───────────────────────── 3D showroom ───────────────────────── */

const sandTexture = (): THREE.CanvasTexture => {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#c9a66b';
    ctx.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 160; i++) {
      ctx.fillStyle = `rgba(120, 88, 40, ${0.08 + Math.random() * 0.1})`;
      ctx.beginPath();
      ctx.ellipse(Math.random() * 128, Math.random() * 128, 2 + Math.random() * 5, 1.5 + Math.random() * 4, Math.random() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(30, 30);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
};

type ShowroomProps = {
  livery: Livery;
  editor: PaintEditor;
  onPaint: (x: number, y: number, first: boolean) => void;
};

const Turntable = ({ livery, editor, onPaint }: ShowroomProps) => {
  const group = useRef<THREE.Group>(null);
  const paintMesh = useRef<THREE.Mesh>(null);
  useFrame((_, dt) => {
    const angle = editor.tick(dt);
    if (group.current) group.current.rotation.y = angle;
  });
  const hit = (e: ThreeEvent<PointerEvent>, first: boolean): boolean => {
    // the closest hit must be the painted body (glass, lights and bumpers block the brush)
    const top = e.intersections[0];
    if (!top || top.object !== paintMesh.current || !top.uv) return false;
    onPaint(Math.floor(top.uv.x * ATLAS_W), Math.floor(top.uv.y * ATLAS_H), first);
    return true;
  };
  return (
    <group ref={group}>
      <mesh position-y={0.04}>
        <cylinderGeometry args={[4.6, 4.6, 0.08, 64]} />
        <meshStandardMaterial color="#0f8f8a" roughness={0.8} />
      </mesh>
      <mesh position-y={0.09}>
        <cylinderGeometry args={[3.9, 3.9, 0.06, 64]} />
        <meshStandardMaterial color="#e8e6df" roughness={0.9} />
      </mesh>
      <group
        position-y={0.12}
        onPointerDown={(e) => {
          if (hit(e, true)) {
            e.stopPropagation();
            editor.beginPaint();
          }
        }}
        onPointerMove={(e) => {
          if (editor.isPainting() && hit(e, false)) e.stopPropagation();
        }}
      >
        <CarModel livery={livery} paintMap={editor.texture} paintMeshRef={paintMesh} liveWheels />
      </group>
    </group>
  );
};

const Showroom = (props: ShowroomProps) => {
  const sand = useMemo(() => sandTexture(), []);
  useEffect(() => () => sand.dispose(), [sand]);
  const { editor } = props;
  return (
    <Canvas
      className="!absolute inset-0 touch-none"
      dpr={[1, 2]}
      camera={{ position: [6.4, 3.4, 6.4], fov: 38 }}
      onCreated={({ camera, scene }) => {
        camera.lookAt(0, 0.9, 0);
        scene.background = new THREE.Color('#9fd6e4');
        scene.fog = new THREE.Fog('#9fd6e4', 30, 90);
      }}
      onPointerDown={(e) => editor.beginSpin(e.clientX)}
      onPointerMove={(e) => editor.moveSpin(e.clientX)}
    >
      <hemisphereLight args={['#ffffff', '#b08a55', 1.25]} />
      <directionalLight position={[5, 10, 4]} intensity={2.1} />
      <mesh rotation-x={-Math.PI / 2}>
        <planeGeometry args={[400, 400]} />
        <meshStandardMaterial map={sand} roughness={1} />
      </mesh>
      <Turntable {...props} />
    </Canvas>
  );
};

/* ───────────────────────── panel bits ───────────────────────── */

const ToolTile = ({ active, label, onClick, children }: { active: boolean; label: string; onClick: () => void; children: ReactNode }) => (
  <button
    type="button"
    onClick={onClick}
    aria-pressed={active}
    className={`flex aspect-square flex-col items-center justify-center gap-1.5 border font-display text-[11px] font-bold uppercase tracking-wider transition ${
      active ? 'border-[#e3ae2f] bg-[#f6c343] text-[#2a2118]' : 'border-[#e2d6bf] bg-white text-[#2a2118] hover:bg-[#fffaf0]'
    }`}
  >
    {children}
    {label}
  </button>
);

const SectionTitle = ({ children, right }: { children: ReactNode; right?: ReactNode }) => (
  <div className="flex items-center justify-between">
    <h3 className="font-display text-2xl font-bold uppercase leading-none text-[#2a2118]">{children}</h3>
    {right}
  </div>
);

const SmallButton = ({ onClick, disabled = false, children, label }: { onClick: () => void; disabled?: boolean; children: ReactNode; label?: string }) => (
  <button
    type="button"
    aria-label={label}
    onClick={onClick}
    disabled={disabled}
    className="flex items-center justify-center gap-1 border border-[#e2d6bf] bg-white px-2 py-1.5 font-display text-[11px] font-bold uppercase tracking-wider hover:bg-[#fffaf0] disabled:opacity-40"
  >
    {children}
  </button>
);

/* ───────────────────────── garage ───────────────────────── */

const GarageView = () => {
  const saved = useStore(game.store, (s) => s.livery);
  const loggedIn = useStore(game.store, (s) => s.loggedIn);
  const [editor] = useState(() => new PaintEditor(saved.paint));
  const [chassis, setChassis] = useState<ChassisId>(saved.chassis);
  const [tab, setTab] = useState<Tab>('paint');
  const [tool, setTool] = useState<Tool>('pencil');
  const [brush, setBrush] = useState(1);
  const [color, setColor] = useState('#f5b82e');
  const [grid, setGrid] = useState(true);
  const [digit, setDigit] = useState(7);
  const [saving, setSaving] = useState(false);
  const [version, setVersion] = useState(0);
  const bump = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    editor.configure({ tool, brush, color, grid });
  }, [editor, tool, brush, color, grid]);
  useEffect(() => () => editor.dispose(), [editor]);

  // a stroke ends wherever the pointer is released
  useEffect(() => {
    const up = () => {
      if (editor.release()) bump();
    };
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
  }, [editor, bump]);

  const onPaint = useCallback(
    (x: number, y: number, first: boolean) => {
      const picked = editor.paintAt(x, y, first);
      if (picked) {
        setColor(picked);
        setTool('pencil');
      }
    },
    [editor]
  );

  const undo = useCallback(() => {
    editor.undo();
    bump();
  }, [editor, bump]);
  const redo = useCallback(() => {
    editor.redo();
    bump();
  }, [editor, bump]);
  const decal = (id: DecalId) => {
    editor.decal(id, digit);
    bump();
    game.audio.cue('ui-click');
  };

  const livery: Livery = { chassis, paint: saved.paint };
  // `version` changes after every stroke, so these re-read the editor's current state
  const paintNow = useMemo(() => (version >= 0 ? editor.job.encode() : ''), [editor, version]);
  const palette = useMemo(() => (version >= 0 ? editor.job.palette.slice() : []), [editor, version]);
  const canUndo = version >= 0 && editor.undoStack.length > 0;
  const canRedo = version >= 0 && editor.redoStack.length > 0;
  const dirty = paintNow !== editor.savedPaint || chassis !== saved.chassis;

  const close = useCallback(() => {
    game.setOverlay(game.session.phase === 'finished' ? 'results' : 'none');
  }, []);

  const save = async () => {
    if (!loggedIn) {
      showLoginPrompt();
      return;
    }
    setSaving(true);
    const paint = editor.job.encode();
    const ok = await game.saveLivery({ chassis, paint });
    setSaving(false);
    if (ok) {
      editor.markSaved(paint);
      bump();
    }
  };

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      if (e.key === 'Escape') close();
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [close, undo, redo]);

  return (
    <div className="absolute inset-0 z-40 flex flex-col bg-[#9fd6e4] sm:flex-row">
      <div className="relative min-h-0 flex-1">
        <Showroom livery={livery} editor={editor} onPaint={onPaint} />
        <div className="pointer-events-none absolute bottom-3 left-3 rounded-md bg-black/45 px-2.5 py-1 font-display text-[11px] font-semibold uppercase tracking-wider text-white">
          Drag on the car to paint · drag around it to spin
        </div>
      </div>

      <aside className="flex h-[56%] w-full shrink-0 flex-col overflow-hidden border-t border-[#e2d6bf] bg-[#f4ecdc] text-[#2a2118] sm:h-auto sm:w-[25rem] sm:border-l sm:border-t-0">
        <header className="flex items-center gap-2 border-b border-[#e2d6bf] p-2.5">
          <span className="bg-[#ff5a36] px-3 py-2 font-display text-xs font-bold uppercase tracking-wider text-white">Garage</span>
          <span className="flex-1" />
          <button
            type="button"
            onClick={close}
            className="flex items-center gap-2 border border-[#e2d6bf] bg-white px-3 py-1.5 font-display text-xs font-bold uppercase tracking-wider hover:bg-[#fffaf0]"
          >
            Back <kbd className="rounded-sm border border-[#2a2118]/40 px-1 font-mono text-[9px]">ESC</kbd>
          </button>
        </header>

        <nav className="flex gap-1.5 border-b border-[#e2d6bf] px-2.5 pt-2.5">
          {(['paint', 'decals', 'vehicles'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`flex-1 border border-b-0 px-2 py-2 font-display text-sm font-bold uppercase tracking-wider transition ${
                tab === t
                  ? 'border-[#e2d6bf] bg-white text-[#2a2118] shadow-[inset_0_3px_0_#ff5a36]'
                  : 'border-transparent bg-[#ddd0b5] text-[#2a2118]/50 hover:text-[#2a2118]'
              }`}
            >
              {t}
            </button>
          ))}
        </nav>

        <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-4">
          {tab === 'paint' && (
            <>
              <SectionTitle>Your paint</SectionTitle>
              <button
                type="button"
                disabled={saving || (loggedIn && !dirty)}
                onClick={() => void save()}
                className="bg-[#ff5a36] py-2.5 font-display text-xs font-bold uppercase tracking-[0.15em] text-white transition hover:bg-[#ff6d4d] disabled:bg-[#d8ccb4] disabled:text-[#2a2118]/60"
              >
                {!loggedIn ? 'Sign in to save' : saving ? 'Saving…' : dirty ? 'Save paint' : 'Saved'}
              </button>
              <hr className="border-[#e2d6bf]" />
              <SectionTitle
                right={
                  <button
                    type="button"
                    onClick={() => setGrid((g) => !g)}
                    aria-pressed={grid}
                    className={`flex items-center gap-1.5 px-3 py-2 font-display text-[11px] font-bold uppercase tracking-wider ${
                      grid ? 'bg-[#f6c343] text-[#2a2118]' : 'border border-[#e2d6bf] bg-white'
                    }`}
                  >
                    <Grid3x3 size={14} /> {grid ? 'Grid on' : 'Show grid'}
                  </button>
                }
              >
                Tools
              </SectionTitle>
              <div className="grid grid-cols-4 gap-1.5">
                <ToolTile active={tool === 'pencil'} label="Pencil" onClick={() => setTool('pencil')}>
                  <Pencil size={22} />
                </ToolTile>
                <ToolTile active={tool === 'fill'} label="Fill" onClick={() => setTool('fill')}>
                  <PaintBucket size={22} />
                </ToolTile>
                <ToolTile active={tool === 'erase'} label="Erase" onClick={() => setTool('erase')}>
                  <Eraser size={22} />
                </ToolTile>
                <ToolTile active={tool === 'pick'} label="Pick" onClick={() => setTool('pick')}>
                  <Pipette size={22} />
                </ToolTile>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                <label className="col-span-2 flex items-center border border-[#e2d6bf] bg-white">
                  <span className="sr-only">Brush size</span>
                  <select
                    value={brush}
                    onChange={(e) => setBrush(Number(e.target.value))}
                    className="w-full cursor-pointer bg-transparent py-2 text-center font-display text-xs font-bold uppercase tracking-wider outline-none"
                  >
                    <option value={1}>Brush · 1px</option>
                    <option value={2}>Brush · 2px</option>
                    <option value={3}>Brush · 3px</option>
                  </select>
                </label>
                <SmallButton onClick={undo} disabled={!canUndo}>
                  <Undo2 size={14} /> Undo
                </SmallButton>
                <SmallButton onClick={redo} disabled={!canRedo}>
                  <Redo2 size={14} /> Redo
                </SmallButton>
              </div>
              <ColorPicker value={color} onChange={setColor} />
              <div className="flex flex-col gap-1.5">
                <span className="font-display text-[11px] font-bold uppercase tracking-wider text-[#2a2118]/60">On this car ({palette.length}/16)</span>
                <div className="flex flex-wrap gap-1.5">
                  {palette.map((c) => (
                    <button
                      key={c}
                      type="button"
                      aria-label={`Use ${c}`}
                      onClick={() => setColor(c)}
                      className={`h-7 w-7 border-2 shadow-sm ${c === color ? 'border-[#2a2118]' : 'border-white'}`}
                      style={{ background: c }}
                    />
                  ))}
                </div>
                <div className="mt-1 grid grid-cols-12 gap-1">
                  {QUICK.map((c) => (
                    <button key={c} type="button" aria-label={`Use ${c}`} onClick={() => setColor(c)} className="aspect-square border border-black/10" style={{ background: c }} />
                  ))}
                </div>
              </div>
            </>
          )}

          {tab === 'decals' && (
            <>
              <SectionTitle>Decals</SectionTitle>
              <p className="font-display text-xs font-semibold text-[#2a2118]/70">
                Decals paint in your current color
                <span className="ml-1.5 inline-block h-3 w-3 border border-black/20 align-middle" style={{ background: color }} />. Undo removes them.
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                {DECALS.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => decal(d.id)}
                    className="border border-[#e2d6bf] bg-white px-3 py-3 text-left font-display text-sm font-bold uppercase tracking-wide hover:bg-[#fff6e3]"
                  >
                    {d.id === 'number' ? `${d.name} ${digit}` : d.name}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <span className="font-display text-xs font-bold uppercase tracking-wider">Number</span>
                <SmallButton label="Previous number" onClick={() => setDigit((n) => (n + 9) % 10)}>
                  <Minus size={14} />
                </SmallButton>
                <span className="tabular w-5 text-center font-mono text-lg font-bold">{digit}</span>
                <SmallButton label="Next number" onClick={() => setDigit((n) => (n + 1) % 10)}>
                  <Plus size={14} />
                </SmallButton>
                <span className="flex-1" />
                <SmallButton onClick={undo} disabled={!canUndo}>
                  <Undo2 size={14} /> Undo
                </SmallButton>
              </div>
              <ColorPicker value={color} onChange={setColor} />
            </>
          )}

          {tab === 'vehicles' && (
            <>
              <SectionTitle>Vehicles</SectionTitle>
              <p className="font-display text-xs font-semibold text-[#2a2118]/70">Your paint job carries over to every body.</p>
              <div className="grid grid-cols-2 gap-1.5">
                {CHASSIS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setChassis(c.id)}
                    className={`flex flex-col items-start gap-1 border-2 p-3 text-left transition ${
                      chassis === c.id ? 'border-[#ff5a36] bg-white' : 'border-[#e2d6bf] bg-white/60 hover:bg-white'
                    }`}
                  >
                    <svg viewBox="0 0 48 25" className="h-7 w-14" aria-hidden>
                      <path d={SILHOUETTE[c.id]} fill={palette[0] ?? '#f5b82e'} stroke="#2a2118" strokeWidth="1.2" />
                      <circle cx="13" cy="21" r="3.6" fill="#2a2118" />
                      <circle cx="36" cy="21" r="3.6" fill="#2a2118" />
                    </svg>
                    <span className="font-display text-sm font-bold uppercase tracking-wide">{c.name}</span>
                    <span className="font-display text-[11px] font-semibold leading-tight text-[#2a2118]/65">{c.blurb}</span>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      </aside>
    </div>
  );
};

export const Garage = () => {
  const open = useStore(game.store, (s) => s.overlay === 'garage');
  return open ? <GarageView /> : null;
};
