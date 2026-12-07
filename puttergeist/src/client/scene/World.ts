import * as THREE from 'three';
import { CELL, cellAt, type Course, type Rect, type Seg } from '../../shared/course';
import { mulberry32, hashString } from '../../shared/rng';
import { BALL_R, CUP_R, MILL_PHASE, MILL_REV_TICKS, groundHeight } from '../../shared/sim/physics';
import { PALETTES, type Palette } from './palette';

/**
 * The floating-island diorama: a low-poly slab of turf with a dirt skirt and hanging rock spikes,
 * the fairway tiles in a two-tone check, timber rails along every wall, and the hole's props.
 * World owns the three.js scene, the camera rig and the ball/ghost/aim visuals; game logic
 * lives in the round controller and only pushes positions in.
 */

const FAIR_Y = 0.06;
const RAIL_H = 0.26;
const RAIL_T = 0.17;
const ISLAND_MARGIN = 1.1;

const lambert = (color: string, extra: THREE.MeshLambertMaterialParameters = {}) => new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra });

type GhostVis = { mesh: THREE.Mesh; mat: THREE.MeshLambertMaterial; shadow: THREE.Mesh };

export type WorldOptions = { preview?: boolean; maxDpr?: number };

export class World {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(32, 1, 0.1, 400);
  readonly course: Course;
  private readonly pal: Palette;
  private readonly preview: boolean;

  private readonly ball: THREE.Mesh;
  private readonly ballShadow: THREE.Mesh;
  private readonly aim = new THREE.Group();
  private readonly aimArrow: THREE.Mesh;
  private readonly aimDots: THREE.InstancedMesh;
  private readonly aimRing: THREE.Mesh;
  private blades: THREE.Group | null = null;
  private flag: THREE.Mesh | null = null;
  private flagGroup = new THREE.Group();
  private readonly ghosts: GhostVis[] = [];
  private readonly ghostGeo = new THREE.SphereGeometry(BALL_R, 14, 10);
  private readonly fx: Array<{ mesh: THREE.Object3D; life: number; max: number; update: (k: number) => void }> = [];
  private readonly waterMats: THREE.MeshLambertMaterial[] = [];

  private width = 1;
  private height = 1;
  private az = Math.PI / 4;
  private readonly elev = 0.92;
  private fitDist = 30;
  zoom = 1;
  private readonly center = new THREE.Vector3();
  private readonly focus = new THREE.Vector3();
  private readonly ray = new THREE.Raycaster();
  private readonly ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), -FAIR_Y);
  private time = 0;
  private orbit = 0;

  constructor(canvas: HTMLCanvasElement, course: Course, opts: WorldOptions = {}) {
    this.course = course;
    this.pal = PALETTES[course.theme];
    this.preview = Boolean(opts.preview);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, opts.maxDpr ?? 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.scene.background = new THREE.Color(this.pal.ocean);

    this.buildLights();
    this.buildOcean();
    this.buildIsland();
    this.buildFairway();
    this.buildRails();
    this.buildHazards();
    this.buildWindmill();
    this.buildCupAndFlag();
    this.buildScenery();

    // ball
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 20, 14), new THREE.MeshLambertMaterial({ color: '#ffffff' }));
    this.ball.castShadow = true;
    this.scene.add(this.ball);
    this.ballShadow = new THREE.Mesh(new THREE.CircleGeometry(BALL_R * 1.1, 16), new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.22, depthWrite: false }));
    this.ballShadow.rotation.x = -Math.PI / 2;
    this.scene.add(this.ballShadow);
    this.setBall(course.tee.x, course.tee.z, true);

    // aim: arrow + dotted guide + ring
    const arrowShape = new THREE.Shape();
    arrowShape.moveTo(0, -0.07);
    arrowShape.lineTo(0.75, -0.07);
    arrowShape.lineTo(0.75, -0.17);
    arrowShape.lineTo(1, 0);
    arrowShape.lineTo(0.75, 0.17);
    arrowShape.lineTo(0.75, 0.07);
    arrowShape.lineTo(0, 0.07);
    this.aimArrow = new THREE.Mesh(new THREE.ShapeGeometry(arrowShape), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.95, depthWrite: false }));
    this.aimArrow.rotation.x = -Math.PI / 2;
    this.aimDots = new THREE.InstancedMesh(new THREE.CircleGeometry(0.045, 10), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85, depthWrite: false }), 24);
    this.aimRing = new THREE.Mesh(new THREE.RingGeometry(BALL_R * 1.9, BALL_R * 2.4, 32), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9, depthWrite: false }));
    this.aimRing.rotation.x = -Math.PI / 2;
    this.aim.add(this.aimArrow, this.aimDots, this.aimRing);
    this.aim.visible = false;
    this.aim.renderOrder = 5;
    this.scene.add(this.aim);

    this.center.set((course.bounds.minX + course.bounds.maxX) / 2, 0, (course.bounds.minZ + course.bounds.maxZ) / 2);
    this.focus.copy(this.center);
  }

  /* ───────────────────────────── build ───────────────────────────── */

  private buildLights(): void {
    this.scene.add(new THREE.HemisphereLight('#e8f6ff', '#5a7f3a', 1.35));
    const sun = new THREE.DirectionalLight('#fff4dc', 2.1);
    const { minX, maxX, minZ, maxZ } = this.course.bounds;
    const span = Math.max(maxX - minX, maxZ - minZ) / 2 + 4;
    sun.position.set(-8, 18, -6);
    sun.target.position.set(0, 0, 0);
    sun.castShadow = true;
    sun.shadow.mapSize.set(this.preview ? 1024 : 2048, this.preview ? 1024 : 2048);
    sun.shadow.camera.left = -span;
    sun.shadow.camera.right = span;
    sun.shadow.camera.top = span;
    sun.shadow.camera.bottom = -span;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 60;
    sun.shadow.bias = -0.0008;
    sun.shadow.normalBias = 0.02;
    this.scene.add(sun, sun.target);
  }

  private islandRect(): Rect {
    const b = this.course.bounds;
    return { minX: b.minX - ISLAND_MARGIN, maxX: b.maxX + ISLAND_MARGIN, minZ: b.minZ - ISLAND_MARGIN, maxZ: b.maxZ + ISLAND_MARGIN };
  }

  private buildOcean(): void {
    const size = 260;
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d');
    if (g) {
      const grad = g.createRadialGradient(128, 128, 10, 128, 128, 128);
      grad.addColorStop(0, '#3cc0ee');
      grad.addColorStop(0.35, this.pal.ocean);
      grad.addColorStop(1, this.pal.oceanDeep);
      g.fillStyle = grad;
      g.fillRect(0, 0, 256, 256);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const ocean = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map: tex }));
    ocean.rotation.x = -Math.PI / 2;
    ocean.position.y = -7;
    this.scene.add(ocean);
    this.scene.background = new THREE.Color(this.pal.oceanDeep);

    // the island's soft shadow on the sea, offset away from the sun
    const r = this.islandRect();
    const sc = document.createElement('canvas');
    sc.width = sc.height = 128;
    const sg = sc.getContext('2d');
    if (sg) {
      const grad = sg.createRadialGradient(64, 64, 8, 64, 64, 64);
      grad.addColorStop(0, 'rgba(8,60,110,0.55)');
      grad.addColorStop(0.6, 'rgba(8,60,110,0.32)');
      grad.addColorStop(1, 'rgba(8,60,110,0)');
      sg.fillStyle = grad;
      sg.fillRect(0, 0, 128, 128);
    }
    const stex = new THREE.CanvasTexture(sc);
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry((r.maxX - r.minX) * 1.5, (r.maxZ - r.minZ) * 1.5), new THREE.MeshBasicMaterial({ map: stex, transparent: true, depthWrite: false }));
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.set((r.minX + r.maxX) / 2 + 4.5, -6.95, (r.minZ + r.maxZ) / 2 + 3.5);
    this.scene.add(shadow);

    // a couple of tiny islets keep the sea from feeling empty
    const rng = mulberry32(hashString(`${this.course.key}:islets`));
    for (let i = 0; i < 3; i++) {
      const ang = rng.range(0, Math.PI * 2);
      const dist = Math.max(r.maxX - r.minX, r.maxZ - r.minZ) * 0.5 + rng.range(4, 9);
      const x = (r.minX + r.maxX) / 2 + Math.cos(ang) * dist;
      const z = (r.minZ + r.maxZ) / 2 + Math.sin(ang) * dist;
      const islet = new THREE.Group();
      const top = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 0.9, 0.35, 7), lambert(this.pal.grass));
      top.receiveShadow = true;
      const under = new THREE.Mesh(new THREE.ConeGeometry(0.9, 1.6, 7), lambert(this.pal.dirt));
      under.rotation.x = Math.PI;
      under.position.y = -0.97;
      islet.add(top, under);
      islet.add(this.tree(rng.range(-0.3, 0.3), 0.17, rng.range(-0.3, 0.3), 0.9, rng));
      islet.position.set(x, -5.2 + rng.range(-0.6, 0.6), z);
      this.scene.add(islet);
    }
  }

  private buildIsland(): void {
    const r = this.islandRect();
    const w = r.maxX - r.minX;
    const d = r.maxZ - r.minZ;
    const cx = (r.minX + r.maxX) / 2;
    const cz = (r.minZ + r.maxZ) / 2;
    const top = new THREE.Mesh(new THREE.BoxGeometry(w, 0.35, d), lambert(this.pal.grass));
    top.position.set(cx, -0.175, cz);
    top.receiveShadow = true;
    this.scene.add(top);
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(w - 0.12, 0.7, d - 0.12), lambert(this.pal.dirt));
    skirt.position.set(cx, -0.7, cz);
    this.scene.add(skirt);

    // hanging rock spikes under the slab
    const rng = mulberry32(hashString(`${this.course.key}:spikes`));
    const spikeMat = lambert('#7a4c2b');
    const spikeMat2 = lambert('#5e3a22');
    const n = Math.round((w * d) / 3.2);
    for (let i = 0; i < n; i++) {
      const x = r.minX + rng.range(0.4, w - 0.4);
      const z = r.minZ + rng.range(0.4, d - 0.4);
      // longer toward the middle
      const nx = (x - cx) / (w / 2);
      const nz = (z - cz) / (d / 2);
      const centre = 1 - Math.min(1, Math.sqrt(nx * nx + nz * nz));
      const len = 0.8 + centre * rng.range(2.2, 4.4) + rng.range(0, 0.8);
      const rad = rng.range(0.45, 0.95);
      const spike = new THREE.Mesh(new THREE.ConeGeometry(rad, len, 5), rng.next() < 0.5 ? spikeMat : spikeMat2);
      spike.rotation.x = Math.PI;
      spike.rotation.y = rng.range(0, Math.PI);
      spike.position.set(x, -1.05 - len / 2 + 0.05, z);
      this.scene.add(spike);
    }

    // a lighter strip of grass mowed in lines across the rough
    const stripes = new THREE.Group();
    const stripeMat = lambert(this.pal.grassAlt);
    for (let x = r.minX + 0.5; x < r.maxX; x += 1.2) {
      const s = new THREE.Mesh(new THREE.PlaneGeometry(0.6, d - 0.02), stripeMat);
      s.rotation.x = -Math.PI / 2;
      s.position.set(x, 0.002, cz);
      s.receiveShadow = true;
      stripes.add(s);
    }
    this.scene.add(stripes);
  }

  private buildFairway(): void {
    const matA = lambert(this.pal.fairA);
    const matB = lambert(this.pal.fairB);
    const half = CELL / 2;
    const geo = new THREE.BoxGeometry(half, 0.08, half);
    const mound = this.course.mounds.filter((m) => m.h > 0);
    for (const c of this.course.cells) {
      for (let i = 0; i < 2; i++)
        for (let j = 0; j < 2; j++) {
          const tile = new THREE.Mesh(geo, (i + j + c.gx + c.gz) % 2 ? matA : matB);
          tile.position.set(c.x - half / 2 + i * half, FAIR_Y - 0.04, c.z - half / 2 + j * half);
          tile.receiveShadow = true;
          this.scene.add(tile);
        }
    }
    // mounds: a displaced disc that matches groundHeight()
    for (const m of mound) {
      const g = new THREE.CircleGeometry(m.r, 28, 0, Math.PI * 2);
      g.rotateX(-Math.PI / 2);
      const pos = g.attributes.position;
      if (pos) {
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i) + m.x;
          const z = pos.getZ(i) + m.z;
          pos.setY(i, groundHeight(this.course, x, z));
        }
        pos.needsUpdate = true;
      }
      g.computeVertexNormals();
      const mesh = new THREE.Mesh(g, lambert(this.pal.fairA));
      mesh.position.set(m.x, FAIR_Y + 0.003, m.z);
      mesh.receiveShadow = true;
      this.scene.add(mesh);
    }
  }

  private buildRails(): void {
    const mat = lambert(this.pal.rail);
    const capMat = lambert(this.pal.railTop);
    for (const s of this.course.walls) {
      if (s.mill) continue;
      this.rail(s, mat, capMat);
    }
  }

  private rail(s: Seg, mat: THREE.Material, capMat: THREE.Material): void {
    const dx = s.bx - s.ax;
    const dz = s.bz - s.az;
    const len = Math.sqrt(dx * dx + dz * dz);
    if (len < 0.01) return;
    // push the rail outward so its inner face sits on the collision line
    const nx = -dz / len;
    const nz = dx / len;
    const mx = (s.ax + s.bx) / 2;
    const mz = (s.az + s.bz) / 2;
    const inA = cellAt(this.course, mx + nx * 0.3, mz + nz * 0.3) >= 0;
    const inB = cellAt(this.course, mx - nx * 0.3, mz - nz * 0.3) >= 0;
    const side = inA && !inB ? -1 : !inA && inB ? 1 : 0;
    const off = (side * RAIL_T) / 2;
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(len + RAIL_T, RAIL_H, RAIL_T), mat);
    body.position.y = RAIL_H / 2;
    body.castShadow = true;
    body.receiveShadow = true;
    const cap = new THREE.Mesh(new THREE.BoxGeometry(len + RAIL_T + 0.02, 0.04, RAIL_T + 0.04), capMat);
    cap.position.y = RAIL_H + 0.02;
    g.add(body, cap);
    // posts every ~1.5 units
    const posts = Math.max(2, Math.round(len / 1.5) + 1);
    for (let i = 0; i < posts; i++) {
      const t = posts === 1 ? 0.5 : i / (posts - 1);
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.2, RAIL_H + 0.08, 0.22), capMat);
      post.position.set(-len / 2 + t * len, (RAIL_H + 0.08) / 2, 0);
      post.castShadow = true;
      g.add(post);
    }
    g.position.set(mx + nx * off, FAIR_Y - 0.02, mz + nz * off);
    g.rotation.y = -Math.atan2(dz, dx);
    this.scene.add(g);
  }

  private flatRect(r: Rect, y: number, mat: THREE.Material, inset = 0, radius = 0.12): THREE.Mesh {
    const w = r.maxX - r.minX - inset * 2;
    const d = r.maxZ - r.minZ - inset * 2;
    const shape = new THREE.Shape();
    const rr = Math.min(radius, w / 2, d / 2);
    shape.moveTo(-w / 2 + rr, -d / 2);
    shape.lineTo(w / 2 - rr, -d / 2);
    shape.quadraticCurveTo(w / 2, -d / 2, w / 2, -d / 2 + rr);
    shape.lineTo(w / 2, d / 2 - rr);
    shape.quadraticCurveTo(w / 2, d / 2, w / 2 - rr, d / 2);
    shape.lineTo(-w / 2 + rr, d / 2);
    shape.quadraticCurveTo(-w / 2, d / 2, -w / 2, d / 2 - rr);
    shape.lineTo(-w / 2, -d / 2 + rr);
    shape.quadraticCurveTo(-w / 2, -d / 2, -w / 2 + rr, -d / 2);
    const m = new THREE.Mesh(new THREE.ShapeGeometry(shape, 4), mat);
    m.rotation.x = -Math.PI / 2;
    m.position.set((r.minX + r.maxX) / 2, y, (r.minZ + r.maxZ) / 2);
    m.receiveShadow = true;
    this.scene.add(m);
    return m;
  }

  private buildHazards(): void {
    const sandMat = lambert(this.pal.sand);
    for (const s of this.course.sand) this.flatRect(s, FAIR_Y + 0.004, sandMat, 0, 0.35);

    // brook: the water strip continues across the rough to the island edge, then falls off it
    const island = this.islandRect();
    const waterMat = new THREE.MeshLambertMaterial({ color: this.pal.water, transparent: true, opacity: 0.95 });
    this.waterMats.push(waterMat);
    const bedMat = lambert('#3f9fc4');
    for (const w of this.course.water) {
      this.flatRect(w, FAIR_Y + 0.002, bedMat, 0, 0.02);
      this.flatRect(w, FAIR_Y + 0.006, waterMat, 0.05, 0.08);
    }
    if (this.course.water.length && this.course.bridges[0]) {
      const br = this.course.bridges[0];
      const across = br.maxX - br.minX > br.maxZ - br.minZ ? 'z' : 'x';
      // across = the axis the brook runs along (perpendicular to travel)
      const w0 = this.course.water[0];
      if (w0) {
        const strip: Rect =
          across === 'x'
            ? { minX: island.minX, maxX: island.maxX, minZ: w0.minZ, maxZ: w0.maxZ }
            : { minX: w0.minX, maxX: w0.maxX, minZ: island.minZ, maxZ: island.maxZ };
        // draw it in runs that skip every fairway cell (only the brook cell's water is real)
        const along = across === 'x' ? [strip.minX, strip.maxX] : [strip.minZ, strip.maxZ];
        const mid = across === 'x' ? (strip.minZ + strip.maxZ) / 2 : (strip.minX + strip.maxX) / 2;
        const step = 0.05;
        let runStart: number | null = null;
        const flush = (end: number) => {
          if (runStart === null || end - runStart < 0.05) return;
          const piece: Rect = across === 'x' ? { minX: runStart, maxX: end, minZ: strip.minZ, maxZ: strip.maxZ } : { minX: strip.minX, maxX: strip.maxX, minZ: runStart, maxZ: end };
          this.flatRect(piece, 0.004, bedMat, 0, 0.02);
          this.flatRect(piece, 0.008, waterMat, 0.04, 0.02);
        };
        for (let a = along[0] ?? 0; a <= (along[1] ?? 0) + 1e-6; a += step) {
          const onFair = across === 'x' ? cellAt(this.course, a, mid) >= 0 : cellAt(this.course, mid, a) >= 0;
          if (!onFair && runStart === null) runStart = a;
          if (onFair && runStart !== null) {
            flush(a - RAIL_T);
            runStart = null;
          } else if (!onFair && runStart !== null && a === runStart) runStart = a > (along[0] ?? 0) ? a + RAIL_T : a;
        }
        flush(along[1] ?? 0);
        // waterfalls off both edges
        const fallMat = new THREE.MeshLambertMaterial({ color: '#bff0ff', transparent: true, opacity: 0.75, side: THREE.DoubleSide });
        this.waterMats.push(fallMat);
        for (const end of [-1, 1]) {
          const len = 6;
          const fall = new THREE.Mesh(new THREE.PlaneGeometry(across === 'x' ? strip.maxZ - strip.minZ : strip.maxX - strip.minX, len), fallMat);
          if (across === 'x') {
            fall.rotation.y = Math.PI / 2;
            fall.position.set(end < 0 ? island.minX - 0.02 : island.maxX + 0.02, -len / 2, (strip.minZ + strip.maxZ) / 2);
          } else {
            fall.position.set((strip.minX + strip.maxX) / 2, -len / 2, end < 0 ? island.minZ - 0.02 : island.maxZ + 0.02);
          }
          this.scene.add(fall);
        }
      }
      // bridge planks with little side rails
      const plankMat = lambert('#c98a4b');
      const plankDark = lambert('#a86c35');
      const bw = br.maxX - br.minX;
      const bd = br.maxZ - br.minZ;
      const alongX = bw > bd; // planks laid across the walking direction
      const len = alongX ? bw : bd;
      const width = alongX ? bd : bw;
      const n = Math.max(4, Math.round(len / 0.22));
      for (let i = 0; i < n; i++) {
        const t = -len / 2 + (i + 0.5) * (len / n);
        const plank = new THREE.Mesh(new THREE.BoxGeometry(alongX ? len / n - 0.03 : width, 0.05, alongX ? width : len / n - 0.03), i % 2 ? plankMat : plankDark);
        plank.position.set((br.minX + br.maxX) / 2 + (alongX ? t : 0), FAIR_Y + 0.03, (br.minZ + br.maxZ) / 2 + (alongX ? 0 : t));
        plank.receiveShadow = true;
        plank.castShadow = true;
        this.scene.add(plank);
      }
    }

    // bumpers: striped posts
    const red = lambert('#e2483d');
    const white = lambert('#fbfbf6');
    for (const b of this.course.bumpers) {
      const g = new THREE.Group();
      for (let i = 0; i < 3; i++) {
        const seg = new THREE.Mesh(new THREE.CylinderGeometry(b.r, b.r, 0.13, 16), i % 2 ? white : red);
        seg.position.y = 0.065 + i * 0.13;
        seg.castShadow = true;
        g.add(seg);
      }
      const top = new THREE.Mesh(new THREE.SphereGeometry(b.r, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), red);
      top.position.y = 0.39;
      top.castShadow = true;
      g.add(top);
      g.position.set(b.x, FAIR_Y, b.z);
      this.scene.add(g);
    }
  }

  private buildWindmill(): void {
    const m = this.course.windmill;
    if (!m) return;
    const stone = lambert('#c9c2b4');
    const stoneDark = lambert('#a59d8e');
    const roof = lambert('#e0563a');
    const g = new THREE.Group();
    const half = CELL / 2;
    const sideW = half - m.tunnel / 2;
    // two side blocks + lintel, built in the windmill's local frame (u = +x local)
    for (const side of [-1, 1]) {
      const block = new THREE.Mesh(new THREE.BoxGeometry(m.depth, 0.9, sideW), stone);
      block.position.set(0, 0.45, side * (m.tunnel / 2 + sideW / 2));
      block.castShadow = true;
      block.receiveShadow = true;
      g.add(block);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(m.depth, 0.42, m.tunnel + 0.02), stoneDark);
    lintel.position.set(0, 0.69, 0);
    lintel.castShadow = true;
    g.add(lintel);
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.85, 1.35, 8), stone);
    tower.position.set(0, 0.9 + 0.67, 0);
    tower.castShadow = true;
    g.add(tower);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.85, 0.9, 8), roof);
    cap.position.set(0, 0.9 + 1.35 + 0.45, 0);
    cap.castShadow = true;
    g.add(cap);
    // little window
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.28, 0.22), lambert('#5b3a22'));
    win.position.set(-0.66, 1.7, 0);
    g.add(win);

    // blades on the upstream face, spinning in the plane across the tunnel
    const blades = new THREE.Group();
    const bladeMat = lambert('#f4efe2');
    const frameMat = lambert('#8a5a33');
    for (let k = 0; k < 4; k++) {
      const arm = new THREE.Group();
      const spar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.5, 0.07), frameMat);
      spar.position.y = -0.75;
      const sail = new THREE.Mesh(new THREE.BoxGeometry(0.03, 1.15, 0.36), bladeMat);
      sail.position.set(0, -0.85, 0.2);
      sail.castShadow = true;
      arm.add(spar, sail);
      arm.rotation.x = (k * Math.PI) / 2;
      blades.add(arm);
    }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.16, 8), frameMat);
    hub.rotation.z = Math.PI / 2;
    blades.add(hub);
    blades.position.set(-m.depth / 2 - 0.35, 1.62, 0);
    g.add(blades);
    this.blades = blades;

    g.position.set(m.x, FAIR_Y, m.z);
    g.rotation.y = -Math.atan2(m.uz, m.ux);
    this.scene.add(g);
    this.setMillTick(0);
  }

  private buildCupAndFlag(): void {
    const { x, z } = this.course.cup;
    const rim = new THREE.Mesh(new THREE.RingGeometry(CUP_R, CUP_R + 0.05, 28), lambert('#f5f5f0'));
    rim.rotation.x = -Math.PI / 2;
    rim.position.set(x, FAIR_Y + 0.006, z);
    const hole = new THREE.Mesh(new THREE.CircleGeometry(CUP_R, 28), new THREE.MeshBasicMaterial({ color: '#163a1e' }));
    hole.rotation.x = -Math.PI / 2;
    hole.position.set(x, FAIR_Y + 0.005, z);
    this.scene.add(rim, hole);

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.5, 6), lambert('#f7f7f2'));
    pole.position.y = 0.75;
    pole.castShadow = true;
    const flagGeo = new THREE.PlaneGeometry(0.6, 0.36, 8, 2);
    flagGeo.translate(0.3, 0, 0);
    const flag = new THREE.Mesh(flagGeo, new THREE.MeshLambertMaterial({ color: '#e8402f', side: THREE.DoubleSide }));
    flag.position.y = 1.3;
    flag.castShadow = true;
    this.flag = flag;
    this.flagGroup.add(pole, flag);
    this.flagGroup.position.set(x, FAIR_Y, z);
    this.scene.add(this.flagGroup);
  }

  private tree(x: number, y: number, z: number, scale: number, rng: ReturnType<typeof mulberry32>): THREE.Group {
    const g = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 0.35, 5), lambert(this.pal.trunk));
    trunk.position.y = 0.17;
    trunk.castShadow = true;
    g.add(trunk);
    const color = this.pal.trees[rng.int(0, this.pal.trees.length - 1)] ?? '#2b8a3e';
    const round = this.course.theme === 'blossom' || (this.course.theme === 'autumn' && rng.next() < 0.6);
    if (round) {
      const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 0), lambert(color));
      crown.position.y = 0.68;
      crown.castShadow = true;
      g.add(crown);
    } else {
      for (let i = 0; i < 3; i++) {
        const cone = new THREE.Mesh(new THREE.ConeGeometry(0.46 - i * 0.11, 0.55, 7), lambert(color));
        cone.position.y = 0.48 + i * 0.3;
        cone.castShadow = true;
        g.add(cone);
        if (this.pal.snowCaps && i === 2) {
          const snow = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.2, 7), lambert('#ffffff'));
          snow.position.y = 0.48 + i * 0.3 + 0.2;
          g.add(snow);
        }
      }
    }
    g.position.set(x, y, z);
    g.scale.setScalar(scale);
    g.rotation.y = rng.range(0, Math.PI * 2);
    return g;
  }

  private buildScenery(): void {
    const rng = mulberry32(hashString(`${this.course.key}:scenery`));
    const r = this.islandRect();
    const nearFairway = (x: number, z: number, pad: number) =>
      cellAt(this.course, x, z) >= 0 ||
      cellAt(this.course, x + pad, z) >= 0 ||
      cellAt(this.course, x - pad, z) >= 0 ||
      cellAt(this.course, x, z + pad) >= 0 ||
      cellAt(this.course, x, z - pad) >= 0;
    const area = (r.maxX - r.minX) * (r.maxZ - r.minZ);
    const placed: Array<[number, number]> = [];
    const rockMat = lambert(this.pal.rock);
    const tries = Math.round(area / 2.2);
    for (let i = 0; i < tries; i++) {
      const x = rng.range(r.minX + 0.35, r.maxX - 0.35);
      const z = rng.range(r.minZ + 0.35, r.maxZ - 0.35);
      if (nearFairway(x, z, 0.45)) continue;
      if (this.course.water.length && this.onBrookStrip(x, z)) continue;
      if (placed.some(([px, pz]) => (px - x) ** 2 + (pz - z) ** 2 < 0.6)) continue;
      placed.push([x, z]);
      if (rng.next() < 0.72) this.scene.add(this.tree(x, 0, z, rng.range(0.75, 1.15), rng));
      else {
        const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(rng.range(0.12, 0.24), 0), rockMat);
        rock.position.set(x, 0.08, z);
        rock.rotation.set(rng.range(0, 3), rng.range(0, 3), 0);
        rock.castShadow = true;
        this.scene.add(rock);
      }
    }
    // tee marker
    const tee = new THREE.Mesh(new THREE.CircleGeometry(0.32, 20), new THREE.MeshLambertMaterial({ color: '#d9f7c8', transparent: true, opacity: 0.85 }));
    tee.rotation.x = -Math.PI / 2;
    tee.position.set(this.course.tee.x, FAIR_Y + 0.004, this.course.tee.z);
    this.scene.add(tee);
  }

  private onBrookStrip(x: number, z: number): boolean {
    const w = this.course.water[0];
    const br = this.course.bridges[0];
    if (!w || !br) return false;
    const across = br.maxX - br.minX > br.maxZ - br.minZ ? 'z' : 'x';
    return across === 'x' ? z >= w.minZ - 0.3 && z <= w.maxZ + 0.3 : x >= w.minX - 0.3 && x <= w.maxX + 0.3;
  }

  /* ───────────────────────────── camera ───────────────────────────── */

  resize(width: number, height: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.renderer.setSize(this.width, this.height, false);
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
    this.chooseView();
  }

  /** Picks the diagonal view that fits the island largest, preferring the tee nearest the camera. */
  private chooseView(): void {
    const r = this.islandRect();
    const corners: THREE.Vector3[] = [];
    for (const x of [r.minX, r.maxX]) for (const z of [r.minZ, r.maxZ]) for (const y of [0.8, -1.2]) corners.push(new THREE.Vector3(x, y, z));
    let best = { az: this.az, dist: Infinity, score: Infinity };
    for (let k = 0; k < 16; k++) {
      if (k % 2 === 0) continue; // odd eighths only: always a three-quarter diorama view, never square-on
      const az = (k * Math.PI) / 8;
      const dist = this.fitDistance(az, corners);
      // tee toward the viewer reads naturally ("putt away from you")
      const teeDepth = Math.sin(az) * (this.course.tee.x - this.center.x) + Math.cos(az) * (this.course.tee.z - this.center.z);
      const score = dist - teeDepth * 0.25;
      if (score < best.score) best = { az, dist, score };
    }
    this.az = best.az;
    this.fitDist = best.dist;
  }

  private fitDistance(az: number, corners: THREE.Vector3[]): number {
    const cam = new THREE.PerspectiveCamera(this.camera.fov, this.camera.aspect, 0.1, 400);
    // binary search the distance that keeps every corner inside a padded frustum
    let lo = 5;
    let hi = 150;
    const v = new THREE.Vector3();
    const padX = 0.97;
    const padTop = 0.62; // leave room for the HUD cards
    const padBottom = 0.78;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      this.placeCamera(cam, az, mid, this.center);
      cam.updateMatrixWorld();
      let ok = true;
      for (const c of corners) {
        v.copy(c).project(cam);
        if (Math.abs(v.x) > padX || v.y > padTop || v.y < -padBottom) {
          ok = false;
          break;
        }
      }
      if (ok) hi = mid;
      else lo = mid;
    }
    return hi;
  }

  private placeCamera(cam: THREE.PerspectiveCamera, az: number, dist: number, target: THREE.Vector3): void {
    const y = Math.sin(this.elev) * dist;
    const h = Math.cos(this.elev) * dist;
    cam.position.set(target.x + Math.sin(az) * h, target.y + y, target.z + Math.cos(az) * h);
    cam.lookAt(target.x, target.y - 0.4, target.z);
  }

  zoomBy(factor: number): void {
    this.zoom = Math.max(1, Math.min(2.8, this.zoom * factor));
  }

  /** Screen (CSS px relative to the canvas) → point on the turf plane. */
  screenToGround(px: number, py: number): THREE.Vector3 | null {
    const ndc = new THREE.Vector2((px / this.width) * 2 - 1, -(py / this.height) * 2 + 1);
    this.ray.setFromCamera(ndc, this.camera);
    const out = new THREE.Vector3();
    return this.ray.ray.intersectPlane(this.ground, out);
  }

  /** World → CSS px (for nametags). Returns null when behind the camera. */
  project(x: number, y: number, z: number, out: { x: number; y: number }): boolean {
    const v = new THREE.Vector3(x, y, z).project(this.camera);
    if (v.z > 1) return false;
    out.x = (v.x * 0.5 + 0.5) * this.width;
    out.y = (-v.y * 0.5 + 0.5) * this.height;
    return true;
  }

  /* ───────────────────────────── dynamic bits ───────────────────────────── */

  ballY(x: number, z: number): number {
    return FAIR_Y + BALL_R + Math.max(0, groundHeight(this.course, x, z));
  }

  setBall(x: number, z: number, visible: boolean, sinkDepth = 0): void {
    this.ball.visible = visible;
    this.ballShadow.visible = visible && sinkDepth === 0;
    const y = this.ballY(x, z) - sinkDepth;
    this.ball.position.set(x, y, z);
    this.ballShadow.position.set(x + 0.05, FAIR_Y + 0.004 + Math.max(0, groundHeight(this.course, x, z)), z + 0.04);
  }

  /** dir must be a unit vector; power 0..1, null hides the aim. */
  setAim(x: number, z: number, dirX: number, dirZ: number, power: number | null): void {
    if (power === null) {
      this.aim.visible = false;
      return;
    }
    this.aim.visible = true;
    const y = this.ballY(x, z) - BALL_R + 0.012;
    this.aim.position.set(x, y, z);
    const len = 0.35 + power * 1.9;
    const angle = Math.atan2(dirZ, dirX);
    this.aimArrow.scale.set(len, 1, 1);
    this.aimArrow.position.set(dirX * BALL_R * 2.3, 0, dirZ * BALL_R * 2.3);
    this.aimArrow.rotation.set(-Math.PI / 2, 0, angle);
    // the arrow is rotated around X first, so its in-plane angle needs flipping
    this.aimArrow.rotation.z = -angle;
    const col = new THREE.Color().setHSL((1 - power) * 0.33, 0.9, 0.58);
    (this.aimArrow.material as THREE.MeshBasicMaterial).color.copy(col);
    (this.aimRing.material as THREE.MeshBasicMaterial).color.copy(col);
    // dotted guide beyond the arrow, fading out
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
    const dots = Math.round(4 + power * 18);
    for (let i = 0; i < 24; i++) {
      const d = BALL_R * 2.3 + len + 0.18 + i * 0.22;
      const s = i < dots ? 1 - i / (dots + 2) : 0;
      m.compose(new THREE.Vector3(dirX * d, 0, dirZ * d), q, new THREE.Vector3(s, s, s));
      this.aimDots.setMatrixAt(i, m);
    }
    this.aimDots.instanceMatrix.needsUpdate = true;
  }

  setMillTick(tick: number): void {
    if (!this.blades) return;
    this.blades.rotation.x = ((tick + MILL_PHASE) / MILL_REV_TICKS) * Math.PI * 2;
  }

  ensureGhosts(colors: string[]): void {
    while (this.ghosts.length < colors.length) {
      const mat = new THREE.MeshLambertMaterial({ color: '#ffffff', transparent: true, opacity: 0.55, depthWrite: false });
      const mesh = new THREE.Mesh(this.ghostGeo, mat);
      const shadow = new THREE.Mesh(new THREE.CircleGeometry(BALL_R, 12), new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.1, depthWrite: false }));
      shadow.rotation.x = -Math.PI / 2;
      this.scene.add(mesh, shadow);
      this.ghosts.push({ mesh, mat, shadow });
    }
    this.ghosts.forEach((g, i) => {
      const c = colors[i];
      g.mesh.visible = Boolean(c);
      g.shadow.visible = Boolean(c);
      if (c) g.mat.color.set(c);
    });
  }

  setGhost(i: number, x: number, z: number, visible: boolean, sink = 0): void {
    const g = this.ghosts[i];
    if (!g) return;
    g.mesh.visible = visible;
    g.shadow.visible = visible && sink === 0;
    g.mesh.position.set(x, this.ballY(x, z) - sink, z);
    g.shadow.position.set(x + 0.04, FAIR_Y + 0.003 + Math.max(0, groundHeight(this.course, x, z)), z + 0.03);
  }

  /** Expanding ring + droplets where the ball went in the brook. */
  splash(x: number, z: number): void {
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.1, 0.16, 24), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, FAIR_Y + 0.02, z);
    this.scene.add(ring);
    this.fx.push({
      mesh: ring,
      life: 0,
      max: 0.7,
      update: (k) => {
        ring.scale.setScalar(1 + k * 5);
        (ring.material as THREE.MeshBasicMaterial).opacity = 1 - k;
      },
    });
    for (let i = 0; i < 9; i++) {
      const drop = new THREE.Mesh(new THREE.SphereGeometry(0.04, 6, 4), new THREE.MeshBasicMaterial({ color: '#dff7ff', transparent: true }));
      const a = (i / 9) * Math.PI * 2;
      const vx = Math.cos(a) * 1.1;
      const vz = Math.sin(a) * 1.1;
      this.scene.add(drop);
      this.fx.push({
        mesh: drop,
        life: 0,
        max: 0.55,
        update: (k) => {
          const t = k * 0.55;
          drop.position.set(x + vx * t, FAIR_Y + 2.6 * t - 6 * t * t + 0.05, z + vz * t);
          (drop.material as THREE.MeshBasicMaterial).opacity = 1 - k;
        },
      });
    }
  }

  /** A little confetti pop over the cup. */
  celebrate(big: boolean): void {
    const { x, z } = this.course.cup;
    const colors = ['#ffd23f', '#ff5d73', '#3ddc97', '#4cc9f0', '#ffffff'];
    const n = big ? 60 : 26;
    for (let i = 0; i < n; i++) {
      const bit = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 0.05), new THREE.MeshBasicMaterial({ color: colors[i % colors.length] ?? '#ffffff', side: THREE.DoubleSide, transparent: true }));
      const a = Math.random() * Math.PI * 2;
      const sp = 0.8 + Math.random() * (big ? 2.4 : 1.4);
      const up = 3 + Math.random() * (big ? 4 : 2.5);
      const spin = Math.random() * 10;
      this.scene.add(bit);
      this.fx.push({
        mesh: bit,
        life: 0,
        max: 1.6,
        update: (k) => {
          const t = k * 1.6;
          bit.position.set(x + Math.cos(a) * sp * t, FAIR_Y + 0.2 + up * t - 4.5 * t * t, z + Math.sin(a) * sp * t);
          if (bit.position.y < FAIR_Y + 0.02) bit.position.y = FAIR_Y + 0.02;
          bit.rotation.set(spin * t, spin * 0.7 * t, 0);
          (bit.material as THREE.MeshBasicMaterial).opacity = k > 0.75 ? (1 - k) * 4 : 1;
        },
      });
    }
  }

  /** Small grass puff (wall hits, landing). */
  puff(x: number, z: number): void {
    for (let i = 0; i < 5; i++) {
      const p = new THREE.Mesh(new THREE.SphereGeometry(0.035, 5, 4), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.8 }));
      const a = Math.random() * Math.PI * 2;
      this.scene.add(p);
      this.fx.push({
        mesh: p,
        life: 0,
        max: 0.35,
        update: (k) => {
          p.position.set(x + Math.cos(a) * 0.3 * k, FAIR_Y + 0.08 + 0.15 * k, z + Math.sin(a) * 0.3 * k);
          (p.material as THREE.MeshBasicMaterial).opacity = 0.8 * (1 - k);
        },
      });
    }
  }

  /** Renders a frame. follow = point the zoomed camera drifts toward (the ball). */
  render(dt: number, followX: number, followZ: number): void {
    this.time += dt;
    if (this.flag) {
      const pos = (this.flag.geometry as THREE.BufferGeometry).attributes.position;
      if (pos) {
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i);
          pos.setZ(i, Math.sin(this.time * 6 - x * 7) * 0.05 * x);
        }
        pos.needsUpdate = true;
      }
      this.flagGroup.rotation.y = Math.sin(this.time * 0.6) * 0.25 - this.az + Math.PI / 2;
    }
    for (let i = this.fx.length - 1; i >= 0; i--) {
      const f = this.fx[i];
      if (!f) continue;
      f.life += dt;
      const k = Math.min(1, f.life / f.max);
      f.update(k);
      if (k >= 1) {
        this.scene.remove(f.mesh);
        this.fx.splice(i, 1);
      }
    }
    for (const m of this.waterMats) m.opacity = 0.86 + Math.sin(this.time * 2.2) * 0.06;

    // camera: zoom pulls in toward the ball, eased
    const z = this.zoom;
    const blend = Math.min(1, (z - 1) / 0.8);
    const tx = this.center.x + (followX - this.center.x) * blend;
    const tz = this.center.z + (followZ - this.center.z) * blend;
    const ease = 1 - Math.exp(-dt * 5);
    this.focus.x += (tx - this.focus.x) * ease;
    this.focus.z += (tz - this.focus.z) * ease;
    let az = this.az;
    if (this.preview) {
      this.orbit += dt * 0.12;
      az += Math.sin(this.orbit) * 0.35;
    }
    this.placeCamera(this.camera, az, this.fitDist / z, this.focus);
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.renderer.dispose();
    this.scene.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) m.dispose();
      }
    });
  }
}
