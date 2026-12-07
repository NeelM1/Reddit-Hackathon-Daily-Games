/**
 * First-person 3D LiDAR world on three.js. Only point-cloud dots are drawn during play; the room's
 * solid geometry appears at the reveal. Each ping sprays PING_RAYS rays in a sphere from the player's
 * eye; a dot's spawn time is its hit distance / WAVE_SPEED, so dots pop in as the wavefront travels.
 * Fading, colour and sizing run in the shader from per-point spawn time and kind.
 */
import * as THREE from 'three';
import type { P } from '../../shared/api';
import { C, clearance, R, ROOM, W, WALL_H, type RoomShape } from '../../shared/geometry';
import type { Room } from '../../shared/rooms';
import { fmtOffset } from '../../shared/scoring';
import { playReveal, playShimmer, playTick } from './audio';
import { buildScene3, cast3, K_TARGET, sphereDirs, type Scene3 } from './raycast3d';

export const PING_RAYS = 12000;
export const WAVE_SPEED = 420;
export const EYE = 160;
const PLAYER_R = 14;
const MOVE_SPEED = 170;
const MAX_POINTS = PING_RAYS * 6;

const DEMO_ROOM: RoomShape = {
  polys: [R(170, 170, 60, 60), R(380, 370, 60, 60), W(300, 0, 300, 130), W(0, 430, 170, 430)],
  circles: [C(430, 170, 30)],
};

const VERT = /* glsl */ `
attribute float aSpawn;
attribute float aKind;
uniform float uTime;
uniform float uPx;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  float age = uTime - aSpawn;
  if (age < 0.0) { gl_PointSize = 0.0; vAlpha = 0.0; vColor = vec3(0.0); return; }
  float fresh = exp(-age / 650.0);
  float jit = fract(sin(dot(position.xz + position.y, vec2(12.9898, 78.233))) * 43758.5453);
  vec3 cyan = mix(vec3(0.16, 0.56, 0.86), vec3(0.30, 0.84, 0.98), jit);
  vec3 ice = vec3(0.886, 0.945, 1.0);
  vec3 amber = vec3(0.96, 0.62, 0.04);
  float b;
  if (aKind > 2.5) {
    vColor = mix(amber, vec3(1.0, 0.85, 0.5), fresh * 0.5);
    b = 0.55 + 0.45 * exp(-age / 1400.0);
  } else {
    vColor = mix(cyan, ice, fresh);
    b = (0.25 + 0.75 * fresh) * (0.7 + 0.45 * jit);
    if (aKind > 1.5) b *= 0.32; else if (aKind > 0.5) b *= 0.62;
  }
  float dist = max(-mv.z, 1.0);
  b *= clamp(1.45 - dist / 650.0, 0.28, 1.0);
  vAlpha = b;
  float pop = 1.0 + 0.9 * exp(-age / 140.0);
  gl_PointSize = clamp(uPx * pop * (680.0 / dist), 1.3 * uPx, 6.0 * uPx);
}`;

const FRAG = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
void main() {
  gl_FragColor = vec4(vColor, vAlpha);
}`;

interface PingTrack {
  times: Float32Array; // sorted spawn times (subsampled) for tick audio
  next: number;
  targetAt: number | null;
}

export type WorldMode = 'demo' | 'play' | 'reveal';

export interface Hud {
  x: number;
  z: number;
  yaw: number;
}

export class World {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private geo = new THREE.BufferGeometry();
  private pos = new Float32Array(MAX_POINTS * 3);
  private spawn = new Float32Array(MAX_POINTS);
  private kind = new Float32Array(MAX_POINTS);
  private count = 0;
  private mat: THREE.ShaderMaterial;
  private t0 = performance.now();
  private raf = 0;
  private last = performance.now();

  private room: Room | null = null;
  private sc: Scene3 | null = null;
  private demoSc: Scene3;
  private demoNext = 0;
  private demoN = 0;
  mode: WorldMode = 'demo';

  // player
  x = 300;
  z = 300;
  yaw = -Math.PI / 2;
  pitch = -0.08;
  private keys = new Set<string>();
  private joy = { x: 0, y: 0 };

  private tracks: PingTrack[] = [];
  private originMarks = new THREE.Group();
  private pinGroup = new THREE.Group();
  private pin: P | null = null;

  // reveal
  private revealGroup = new THREE.Group();
  private revealMats: { m: THREE.Material & { opacity: number }; o: number }[] = [];
  private revealT0 = 0;
  private heatGroup = new THREE.Group();
  private measure: THREE.Line | null = null;
  private orbitYaw = 0;
  private camFrom = { p: new THREE.Vector3(), l: new THREE.Vector3() };
  private camTo = { p: new THREE.Vector3(), l: new THREE.Vector3() };
  private labelMid = new THREE.Vector3();
  private focus = 0;
  private focusGoal = 0;
  private size = { w: 1, h: 1 };

  onHud: ((h: Hud) => void) | null = null;

  constructor(
    private canvas: HTMLCanvasElement,
    private label: HTMLElement,
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.setClearColor(0x0a0d10, 1);
    this.camera = new THREE.PerspectiveCamera(74, 1, 1, 4000);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aSpawn', new THREE.BufferAttribute(this.spawn, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aKind', new THREE.BufferAttribute(this.kind, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setDrawRange(0, 0);
    this.geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(300, 130, 300), 2000);
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: { uTime: { value: 0 }, uPx: { value: 1 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const points = new THREE.Points(this.geo, this.mat);
    points.frustumCulled = false;
    points.renderOrder = 2;
    this.scene.add(this.revealGroup, this.heatGroup, this.originMarks, this.pinGroup, points);
    this.demoSc = buildScene3(DEMO_ROOM, { x: -900, y: -900 }, 'demo');
    this.loop = this.loop.bind(this);
    this.raf = requestAnimationFrame(this.loop);
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    this.renderer.dispose();
  }

  resize(w: number, h: number) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.size = { w, h };
    this.camera.aspect = w / h;
    this.applyFocus();
    this.mat.uniforms.uPx!.value = dpr * Math.max(0.7, Math.min(1.4, h / 620));
  }

  private applyFocus() {
    const { w, h } = this.size;
    if (this.focus > 0.001) this.camera.setViewOffset(w, h, 0, h * this.focus, w, h);
    else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
  }

  private now() {
    return performance.now() - this.t0;
  }

  /* ───────── setup ───────── */

  private clearPoints() {
    this.count = 0;
    this.tracks = [];
    this.geo.setDrawRange(0, 0);
  }

  private clearGroup(g: THREE.Group) {
    for (const c of [...g.children]) {
      g.remove(c);
      c.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
        else mat?.dispose();
      });
    }
  }

  setRoom(room: Room) {
    this.room = room;
    this.sc = buildScene3(room, room.target, room.code);
    this.clearPoints();
    this.clearGroup(this.revealGroup);
    this.clearGroup(this.heatGroup);
    this.clearGroup(this.originMarks);
    this.clearGroup(this.pinGroup);
    this.revealMats = [];
    this.measure = null;
    this.pin = null;
    this.label.style.display = 'none';
    this.focus = 0;
    this.focusGoal = 0;
    this.applyFocus();
    const s = this.spawnPoint(room);
    this.x = s.x;
    this.z = s.y;
    this.yaw = -Math.PI / 2;
    this.pitch = -0.08;
  }

  /** Room centre, or the nearest open floor to it. */
  private spawnPoint(shape: RoomShape): P {
    if (clearance(shape, 300, 300) >= PLAYER_R + 4) return { x: 300, y: 300 };
    for (let r = 4; r < 300; r += 4) {
      for (let k = 0; k < 32; k++) {
        const a = (k / 32) * Math.PI * 2;
        const x = 300 + Math.cos(a) * r;
        const y = 300 + Math.sin(a) * r;
        if (clearance(shape, x, y) >= PLAYER_R + 4) return { x, y };
      }
    }
    return { x: 300, y: 300 };
  }

  setMode(m: WorldMode) {
    this.mode = m;
    if (m === 'demo') {
      this.clearPoints();
      this.demoNext = 0;
      this.x = 300;
      this.z = 300;
      this.pitch = -0.12;
    }
    if (m === 'play') {
      this.clearPoints();
      if (this.room) {
        const s = this.spawnPoint(this.room);
        this.x = s.x;
        this.z = s.y;
      }
    }
  }

  /* ───────── input ───────── */

  look(dx: number, dy: number) {
    if (this.mode === 'reveal') {
      this.orbitYaw -= dx * 0.006;
      return;
    }
    if (this.mode !== 'play') return;
    this.yaw += dx * 0.0055;
    this.pitch = Math.max(-1.3, Math.min(1.3, this.pitch - dy * 0.0045));
  }

  key(code: string, down: boolean) {
    if (down) this.keys.add(code);
    else this.keys.delete(code);
  }

  setJoy(x: number, y: number) {
    this.joy.x = x;
    this.joy.y = y;
  }

  /** Room-floor point under a screen position (the pin), via the LiDAR raycaster. */
  pick(clientX: number, clientY: number): P | null {
    if (!this.sc) return null;
    const r = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.camera);
    const o = ray.ray.origin;
    const d = ray.ray.direction;
    const h = cast3(this.sc, o.x, o.y, o.z, d.x, d.y, d.z);
    return { x: Math.max(0, Math.min(ROOM, h.x)), y: Math.max(0, Math.min(ROOM, h.z)) };
  }

  /* ───────── pings ───────── */

  /** Fire a ping from the player's eye (or a given floor point). Returns whether it lit the target. */
  ping(at?: P, instant = false): boolean {
    const sc = this.mode === 'demo' ? this.demoSc : this.sc;
    if (!sc) return false;
    const ox = at ? at.x : this.x;
    const oz = at ? at.y : this.z;
    const n = this.mode === 'demo' ? 7000 : PING_RAYS;
    if (this.count + n > MAX_POINTS) return false;
    const dirs = sphereDirs(n, this.tracks.length + 1 + (this.room ? Number(this.room.code) * 13 : 0));
    const now = this.now();
    const ticks: number[] = [];
    let targetAt: number | null = null;
    for (let i = 0; i < n; i++) {
      const h = cast3(sc, ox, EYE, oz, dirs[i * 3]!, dirs[i * 3 + 1]!, dirs[i * 3 + 2]!);
      const k = this.count + i;
      this.pos[k * 3] = h.x;
      this.pos[k * 3 + 1] = h.y;
      this.pos[k * 3 + 2] = h.z;
      const t = instant ? now - 6000 : now + (h.t / WAVE_SPEED) * 1000;
      this.spawn[k] = t;
      this.kind[k] = h.kind;
      if (h.kind === K_TARGET && (targetAt === null || t < targetAt)) targetAt = t;
      if (i % 24 === 0) ticks.push(t);
    }
    const start = this.count;
    this.count += n;
    for (const name of ['position', 'aSpawn', 'aKind'] as const) {
      const a = this.geo.getAttribute(name) as THREE.BufferAttribute;
      a.clearUpdateRanges();
      a.addUpdateRange(start * a.itemSize, n * a.itemSize);
      a.needsUpdate = true;
    }
    this.geo.setDrawRange(0, this.count);
    if (!instant && this.mode !== 'demo') this.tracks.push({ times: Float32Array.from(ticks.sort((a, b) => a - b)), next: 0, targetAt });
    else this.tracks.push({ times: new Float32Array(0), next: 0, targetAt: null });
    if (this.mode !== 'demo') this.addOriginMark(ox, oz, this.tracks.length);
    return targetAt !== null;
  }

  private addOriginMark(x: number, z: number, n: number) {
    const ring = new THREE.LineLoop(circleGeo(9, 24), new THREE.LineBasicMaterial({ color: 0x5b6b7a, transparent: true, opacity: 0.7 }));
    ring.position.set(x, 1, z);
    this.originMarks.add(ring);
    const tick = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 26 + n * 2, 0)]), new THREE.LineBasicMaterial({ color: 0x5b6b7a, transparent: true, opacity: 0.6 }));
    tick.position.set(x, 0, z);
    this.originMarks.add(tick);
  }

  setPin(p: P | null) {
    this.pin = p;
    this.clearGroup(this.pinGroup);
    if (!p) return;
    const white = () => new THREE.LineBasicMaterial({ color: 0xe2f1ff, transparent: true, opacity: 0.95 });
    const ring = new THREE.LineLoop(circleGeo(12, 32), white());
    ring.position.set(p.x, 1.5, p.y);
    const ring2 = new THREE.LineLoop(circleGeo(20, 32), new THREE.LineBasicMaterial({ color: 0xe2f1ff, transparent: true, opacity: 0.3 }));
    ring2.position.set(p.x, 1.5, p.y);
    const beam = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(p.x, 0, p.y), new THREE.Vector3(p.x, 120, p.y)]), white());
    const cross = new THREE.LineSegments(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(p.x - 18, 1.5, p.y),
        new THREE.Vector3(p.x + 18, 1.5, p.y),
        new THREE.Vector3(p.x, 1.5, p.y - 18),
        new THREE.Vector3(p.x, 1.5, p.y + 18),
      ]),
      white(),
    );
    this.pinGroup.add(ring, ring2, beam, cross);
  }

  /* ───────── reveal ───────── */

  reveal(instant = false) {
    if (!this.room || !this.sc) return;
    this.mode = 'reveal';
    this.revealT0 = instant ? this.now() - 5000 : this.now();
    this.buildReveal();
    // Camera: from the player's eye up to an angled overhead view of the whole room.
    this.camFrom.p.copy(this.camera.position);
    const f = this.forward();
    this.camFrom.l.set(this.x + f.x * 100, EYE + f.y * 100, this.z + f.z * 100);
    this.orbitYaw = 0;
    this.overhead(this.camTo.p, this.camTo.l);
    if (!instant) playReveal();
  }

  private overhead(p: THREE.Vector3, l: THREE.Vector3) {
    const narrow = this.camera.aspect < 0.8;
    const dist = narrow ? 1300 : 1060;
    l.set(300, 0, 300);
    p.set(300 + Math.sin(this.orbitYaw) * dist * 0.3, dist, 300 + Math.cos(this.orbitYaw) * dist * 0.3);
  }

  /** Shift the image up so the room sits above the result card (0 = centred). */
  setFocusTop(on: boolean) {
    this.focusGoal = on ? 0.24 : 0;
  }

  private track<T extends THREE.Material & { opacity: number }>(m: T, o: number): T {
    m.transparent = true;
    m.opacity = 0;
    m.depthWrite = false;
    this.revealMats.push({ m, o });
    return m;
  }

  private buildReveal() {
    const room = this.room!;
    const g = this.revealGroup;
    const cyan = 0x38bdf8;
    // floor + grid
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(ROOM, ROOM).rotateX(-Math.PI / 2), this.track(new THREE.MeshBasicMaterial({ color: 0x0c1218 }), 1));
    floor.position.set(300, 0, 300);
    g.add(floor);
    const gp: THREE.Vector3[] = [];
    for (let v = 50; v < ROOM; v += 50) {
      gp.push(new THREE.Vector3(v, 0.5, 0), new THREE.Vector3(v, 0.5, ROOM), new THREE.Vector3(0, 0.5, v), new THREE.Vector3(ROOM, 0.5, v));
    }
    g.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(gp), this.track(new THREE.LineBasicMaterial({ color: cyan }), 0.09)));
    // outer shell edges
    const shell = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(ROOM, WALL_H, ROOM)), this.track(new THREE.LineBasicMaterial({ color: cyan }), 0.35));
    shell.position.set(300, WALL_H / 2, 300);
    g.add(shell);
    const fill = this.track(new THREE.MeshBasicMaterial({ color: 0x14202b, side: THREE.DoubleSide }), 0.5);
    const edge = this.track(new THREE.LineBasicMaterial({ color: cyan }), 0.75);
    for (const poly of room.polys) {
      const shape = new THREE.Shape(poly.map((p) => new THREE.Vector2(p.x, -p.y)));
      const geo = new THREE.ExtrudeGeometry(shape, { depth: WALL_H, bevelEnabled: false }).rotateX(-Math.PI / 2);
      g.add(new THREE.Mesh(geo, fill), new THREE.LineSegments(new THREE.EdgesGeometry(geo), edge));
    }
    for (const c of room.circles) {
      const geo = new THREE.CylinderGeometry(c.r, c.r, WALL_H, 40, 1, false).translate(c.x, WALL_H / 2, c.y);
      g.add(new THREE.Mesh(geo, fill), new THREE.LineSegments(new THREE.EdgesGeometry(geo, 30), edge));
      const ringT = new THREE.LineLoop(circleGeo(c.r, 40), edge);
      ringT.position.set(c.x, WALL_H, c.y);
      const ringB = new THREE.LineLoop(circleGeo(c.r, 40), edge);
      ringB.position.set(c.x, 0.5, c.y);
      g.add(ringT, ringB);
    }
    // the figure
    const amberMat = this.track(new THREE.MeshBasicMaterial({ color: 0xf59e0b }), 0.85);
    for (const s of this.sc!.figure) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(s.r, 12, 8), amberMat);
      m.position.set(s.x, s.y, s.z);
      g.add(m);
    }
    const tRing = new THREE.LineLoop(circleGeo(26, 40), this.track(new THREE.LineBasicMaterial({ color: 0xf59e0b }), 0.9));
    tRing.position.set(room.target.x, 1, room.target.y);
    g.add(tRing);
    // measurement line pin -> target
    if (this.pin) {
      const a = new THREE.Vector3(this.pin.x, 2, this.pin.y);
      const b = new THREE.Vector3(room.target.x, 2, room.target.y);
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, b]), this.track(new THREE.LineDashedMaterial({ color: 0xe2f1ff, dashSize: 6, gapSize: 6 }), 0.9));
      line.computeLineDistances();
      g.add(line);
      this.measure = line;
      this.labelMid.copy(a).add(b).multiplyScalar(0.5);
      const d = Math.hypot(this.pin.x - room.target.x, this.pin.y - room.target.y);
      this.label.textContent = `${fmtOffset(d)} off`;
      this.label.dataset.hit = d <= 18 ? '1' : '0';
    }
  }

  setHeat(heat: P[][] | null, show: boolean) {
    this.clearGroup(this.heatGroup);
    if (!heat || !show) return;
    const mat = new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.32, depthWrite: false });
    const geo = circleGeo(18, 28);
    const dot = new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.12, depthWrite: false });
    const geo2 = circleGeo(34, 28);
    for (const set of heat) {
      for (const p of set) {
        const r = new THREE.LineLoop(geo, mat);
        r.position.set(p.x, 1.2, p.y);
        const r2 = new THREE.LineLoop(geo2, dot);
        r2.position.set(p.x, 1.2, p.y);
        this.heatGroup.add(r, r2);
      }
    }
  }

  /* ───────── frame ───────── */

  private forward() {
    return new THREE.Vector3(Math.cos(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), Math.sin(this.yaw) * Math.cos(this.pitch));
  }

  private loop(t: number) {
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, (t - this.last) / 1000);
    this.last = t;
    const now = this.now();
    this.mat.uniforms.uTime!.value = now;

    if (this.mode === 'demo') this.stepDemo(now, dt);
    else if (this.mode === 'play') this.stepMove(dt);

    // audio for travelling wavefronts
    for (const tr of this.tracks) {
      let n = 0;
      while (tr.next < tr.times.length && tr.times[tr.next]! <= now) {
        tr.next++;
        n++;
      }
      if (n > 0) playTick(((tr.times[tr.next - 1]! - now) / 1000) * WAVE_SPEED + 200);
      if (tr.targetAt !== null && tr.targetAt <= now) {
        tr.targetAt = null;
        playShimmer();
      }
    }

    if (Math.abs(this.focus - this.focusGoal) > 0.001) {
      this.focus += (this.focusGoal - this.focus) * Math.min(1, dt * 6);
      this.applyFocus();
    }
    if (this.mode === 'reveal') {
      const p = Math.min(1, (now - this.revealT0) / 1500);
      const e = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
      this.overhead(this.camTo.p, this.camTo.l);
      this.camera.position.lerpVectors(this.camFrom.p, this.camTo.p, e);
      const l = new THREE.Vector3().lerpVectors(this.camFrom.l, this.camTo.l, e);
      this.camera.lookAt(l);
      const fade = Math.min(1, Math.max(0, (now - this.revealT0 - 250) / 900));
      for (const { m, o } of this.revealMats) m.opacity = o * fade;
      this.placeLabel(Math.min(1, Math.max(0, (now - this.revealT0 - 900) / 400)));
    } else {
      this.camera.position.set(this.x, EYE, this.z);
      const f = this.forward();
      this.camera.lookAt(this.x + f.x, EYE + f.y, this.z + f.z);
    }
    this.renderer.render(this.scene, this.camera);
    this.onHud?.({ x: this.x, z: this.z, yaw: this.yaw });
  }

  private placeLabel(alpha: number) {
    if (!this.measure || alpha <= 0) {
      this.label.style.display = 'none';
      return;
    }
    const v = this.labelMid.clone().project(this.camera);
    const r = this.canvas.getBoundingClientRect();
    const parent = this.label.offsetParent?.getBoundingClientRect() ?? r;
    this.label.style.display = 'block';
    this.label.style.opacity = String(alpha);
    this.label.style.left = `${r.left - parent.left + ((v.x + 1) / 2) * r.width}px`;
    this.label.style.top = `${r.top - parent.top + ((1 - v.y) / 2) * r.height - 22}px`;
  }

  private stepMove(dt: number) {
    if (!this.room) return;
    let f = this.joy.y;
    let s = this.joy.x;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) f += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) f -= 1;
    if (this.keys.has('KeyD')) s += 1;
    if (this.keys.has('KeyA')) s -= 1;
    if (this.keys.has('ArrowLeft')) this.yaw -= 2.2 * dt;
    if (this.keys.has('ArrowRight')) this.yaw += 2.2 * dt;
    const len = Math.hypot(f, s);
    if (len < 0.01) return;
    const k = (Math.min(1, len) / len) * MOVE_SPEED * dt;
    const fx = Math.cos(this.yaw);
    const fz = Math.sin(this.yaw);
    const dx = (fx * f - fz * s) * k;
    const dz = (fz * f + fx * s) * k;
    if (clearance(this.room, this.x + dx, this.z) >= PLAYER_R) this.x += dx;
    if (clearance(this.room, this.x, this.z + dz) >= PLAYER_R) this.z += dz;
  }

  private stepDemo(now: number, dt: number) {
    this.yaw += dt * 0.18;
    if (now >= this.demoNext) {
      if (this.demoN % 2 === 0) this.clearPoints();
      const spots: P[] = [
        { x: 300, y: 300 },
        { x: 250, y: 330 },
      ];
      this.ping(spots[this.demoN % 2]);
      this.demoN++;
      this.demoNext = now + 2600;
    }
  }
}

const circleGeo = (r: number, n: number) => {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r));
  }
  return new THREE.BufferGeometry().setFromPoints(pts);
};
