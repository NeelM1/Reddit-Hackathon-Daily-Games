import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Pause, Play, RotateCcw } from 'lucide-react';
import { formatDayShort, formatTime, type DayKey } from '../../shared/date';
import { decodeGhost, sampleGhost, type GhostFrames, type GhostPose } from '../../shared/ghost';
import { generateTrack, TrackLocator, type Track } from '../../shared/track';
import type { GhostEntry } from '../../shared/api';
import { blockyCar } from '../scene/blockyCar';
import { CarModel } from '../scene/CarModel';
import { placeOnTrack } from '../scene/placement';
import { groundHeight } from '../scene/placement';
import { World } from '../scene/World';
import { api } from '../state/api';

/** Safety ceiling for very viral days; every archived attempt below this renders. */
const MAX_RENDERED = 12_000;

type SwarmRun = { frames: GhostFrames; color: THREE.Color; finished: boolean; duration: number; hint: number };

/** Mutable playback state shared by the canvas children (kept out of React state). */
class ReplayState {
  runs: SwarmRun[] = [];
  top: Array<{ entry: GhostEntry; frames: GhostFrames; duration: number }> = [];
  t = 0;
  playing = true;
  longest = 0;
  version = 0;

  addRuns(list: Array<{ ghost: string; color: string; finished: boolean }>): void {
    for (const r of list) {
      if (this.runs.length >= MAX_RENDERED) return;
      const frames = decodeGhost(r.ghost);
      if (!frames) continue;
      const duration = (frames.x.length - 1) / frames.hz;
      this.runs.push({ frames, color: new THREE.Color(r.color), finished: r.finished, duration, hint: -1 });
      if (r.finished) this.longest = Math.max(this.longest, duration);
    }
    this.version++;
  }

  setTop(list: GhostEntry[]): void {
    this.top = list.flatMap((entry) => {
      const frames = decodeGhost(entry.ghost);
      return frames ? [{ entry, frames, duration: (frames.x.length - 1) / frames.hz }] : [];
    });
    for (const g of this.top) this.longest = Math.max(this.longest, g.duration);
    this.version++;
  }

  /** Loop a little after the slowest finisher crosses the line. */
  advance(dt: number): void {
    if (!this.playing) return;
    this.t += dt;
    const end = Math.max(8, Math.min(90, this.longest + 2.5));
    if (this.t > end) this.t = 0;
  }
  restart(): void {
    this.t = 0;
    this.playing = true;
  }
  toggle(): boolean {
    this.playing = !this.playing;
    return this.playing;
  }
}

/** One instanced mesh for the whole swarm: a blocky car tinted per instance. */
const swarmGeometry = (): THREE.BufferGeometry => {
  const car = blockyCar('hatch');
  const body = car.paint.clone();
  body.deleteAttribute('uv');
  const n = body.getAttribute('position').count;
  body.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
  return mergeGeometries([body, car.trimWithWheels], false) ?? body;
};

const m4 = new THREE.Matrix4();
const q = new THREE.Quaternion();
const up = new THREE.Vector3(0, 1, 0);
const pos = new THREE.Vector3();
const one = new THREE.Vector3(1, 1, 1);
const zero = new THREE.Vector3(0, 0, 0);
const pose: GhostPose = { x: 0, z: 0, yaw: 0, drift: false, finished: false };

const Swarm = ({ state, track, locator }: { state: ReplayState; track: Track; locator: TrackLocator }) => {
  const ref = useRef<THREE.InstancedMesh>(null);
  const geometry = useMemo(() => swarmGeometry(), []);
  const material = useMemo(() => new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.6 }), []);
  const colored = useRef(0);
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material]
  );

  useFrame(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const runs = state.runs;
    for (; colored.current < runs.length; colored.current++) {
      const r = runs[colored.current];
      if (r) mesh.setColorAt(colored.current, r.color);
    }
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    for (let i = 0; i < runs.length; i++) {
      const r = runs[i];
      if (!r) continue;
      // finishers leave after the line; abandoned attempts stay parked where they quit
      if (r.finished && state.t > r.duration + 0.6) {
        m4.compose(pos.set(0, -50, 0), q, zero);
        mesh.setMatrixAt(i, m4);
        continue;
      }
      sampleGhost(r.frames, state.t, pose);
      const loc = locator.locate(pose.x, pose.z, r.hint);
      r.hint = loc.index;
      pos.set(pose.x, groundHeight(track, loc.index, loc.lateral, pose.x, pose.z), pose.z);
      q.setFromAxisAngle(up, pose.yaw);
      m4.compose(pos, q, one);
      mesh.setMatrixAt(i, m4);
    }
    mesh.count = runs.length;
    mesh.instanceMatrix.needsUpdate = true;
  });

  return <instancedMesh ref={ref} args={[geometry, material, MAX_RENDERED]} frustumCulled={false} />;
};

const TopCar = ({ g, state, track, locator }: { g: ReplayState['top'][number]; state: ReplayState; track: Track; locator: TrackLocator }) => {
  const group = useRef<THREE.Group>(null);
  const hint = useRef(-1);
  const p = useRef<GhostPose>({ x: 0, z: 0, yaw: 0, drift: false, finished: false });
  const tag = useMemo(() => ({ username: g.entry.username, rank: g.entry.rank, self: false }), [g.entry.username, g.entry.rank]);
  useFrame(() => {
    const el = group.current;
    if (!el) return;
    sampleGhost(g.frames, state.t, p.current);
    el.visible = state.t <= g.duration + 0.6;
    hint.current = placeOnTrack(el, track, locator, p.current.x, p.current.z, p.current.yaw, hint.current);
  });
  return <CarModel ref={group} livery={g.entry.livery} tag={tag} />;
};

const target = new THREE.Vector3();
const look = new THREE.Vector3();

/** High chase cam on the leader (falls back to the first archived run). */
const FollowCam = ({ state, track, locator }: { state: ReplayState; track: Track; locator: TrackLocator }) => {
  const dir = useRef(0);
  const hint = useRef(-1);
  const first = useRef(true);
  const p = useRef<GhostPose>({ x: 0, z: 0, yaw: 0, drift: false, finished: false });
  useFrame(({ camera, size }, dt) => {
    state.advance(Math.min(dt, 0.05));
    const lead = state.top[0]?.frames ?? state.runs[0]?.frames;
    if (!lead) return;
    sampleGhost(lead, state.t, p.current);
    const loc = locator.locate(p.current.x, p.current.z, hint.current);
    hint.current = loc.index;
    const heading = track.heading[loc.index] ?? p.current.yaw;
    let d = heading - dir.current;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    dir.current += first.current ? d : d * (1 - Math.exp(-2.5 * dt));
    const portrait = size.width < size.height;
    const back = portrait ? 19 : 16;
    const height = portrait ? 17 : 13;
    const gy = track.y[loc.index] ?? 0;
    target.set(p.current.x - Math.sin(dir.current) * back, gy + height, p.current.z - Math.cos(dir.current) * back);
    if (first.current || state.t < 0.05) camera.position.copy(target);
    else camera.position.lerp(target, 1 - Math.exp(-4 * dt));
    first.current = false;
    look.set(p.current.x + Math.sin(dir.current) * 6, gy, p.current.z + Math.cos(dir.current) * 6);
    camera.lookAt(look);
  });
  return null;
};

/**
 * The Daily Paddock replay: every attempt anyone drove on this track, all at once.
 */
export const RecapReplay = ({ day }: { day: DayKey }) => {
  const track = useMemo(() => generateTrack(day), [day]);
  const locator = useMemo(() => new TrackLocator(track), [track]);
  const [state] = useState(() => new ReplayState());
  const [loaded, setLoaded] = useState(0);
  const [total, setTotal] = useState(0);
  const [topCount, setTopCount] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const clock = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      let cursor = 0;
      let pages = 0;
      try {
        do {
          const res = await api.recapRuns(day, cursor);
          if (cancelled) return;
          if (pages === 0) {
            state.setTop(res.top);
            setTopCount(res.top.length);
            setTotal(res.total);
          }
          state.addRuns(res.runs);
          setLoaded(state.runs.length);
          cursor = res.cursor;
          pages++;
        } while (cursor !== 0 && pages < 400 && state.runs.length < MAX_RENDERED);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Could not load the replay');
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [day, state]);

  useEffect(() => {
    let id = 0;
    const tick = () => {
      if (clock.current) clock.current.textContent = formatTime(state.t * 1000);
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [state]);

  const shown = Math.max(total, loaded);

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#f3d7b6]">
      <Canvas
        className="!absolute inset-0"
        dpr={[1, 1.5]}
        camera={{ fov: 52, near: 0.5, far: 700 }}
        onCreated={({ scene }) => {
          scene.background = new THREE.Color('#f3d7b6');
          scene.fog = new THREE.Fog('#ecd2b4', 90, 320);
        }}
      >
        <World track={track} />
        <Swarm state={state} track={track} locator={locator} />
        {topCount > 0 && state.top.map((g) => <TopCar key={g.entry.userId} g={g} state={state} track={track} locator={locator} />)}
        <FollowCam state={state} track={track} locator={locator} />
      </Canvas>

      <div className="pointer-events-none absolute inset-x-0 top-3 flex justify-center">
        <div
          ref={clock}
          className="tabular font-mono text-4xl font-extrabold text-white sm:text-5xl"
          style={{ textShadow: '0 2px 0 rgb(0 0 0 / 0.35), 0 0 18px rgb(0 0 0 / 0.25)' }}
        >
          0:00.000
        </div>
      </div>

      <div className="absolute left-3 top-3 flex gap-1.5">
        <button
          type="button"
          aria-label={playing ? 'Pause replay' : 'Play replay'}
          onClick={() => setPlaying(state.toggle())}
          className="flex h-9 w-9 items-center justify-center rounded-xl bg-pad text-white backdrop-blur-sm"
        >
          {playing ? <Pause size={16} /> : <Play size={16} />}
        </button>
        <button
          type="button"
          aria-label="Restart replay"
          onClick={() => {
            state.restart();
            setPlaying(true);
          }}
          className="flex h-9 w-9 items-center justify-center rounded-xl bg-pad text-white backdrop-blur-sm"
        >
          <RotateCcw size={16} />
        </button>
      </div>

      <div className="pointer-events-none absolute bottom-3 right-3 text-right">
        <div className="font-mono text-[10px] font-bold tracking-[0.2em] text-white/90" style={{ textShadow: '0 1px 2px rgb(0 0 0 / 0.5)' }}>
          {formatDayShort(day)} • DOWNSHIFT
        </div>
        <div className="mt-1 rounded-xl bg-pad px-3 py-1.5 font-display text-xs font-bold uppercase tracking-wider text-white backdrop-blur-sm">
          {error ? error : loaded < shown ? `Loading runs ${loaded.toLocaleString('en-US')} / ${shown.toLocaleString('en-US')}` : `${shown.toLocaleString('en-US')} runs · every attempt`}
        </div>
      </div>
    </div>
  );
};
