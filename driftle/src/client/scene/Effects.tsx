import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

const SKID_MAX = 2400;

type Tint = 'smoke' | 'dust' | 'water' | 'lava';
const TINTS: Record<Tint, THREE.Color> = {
  smoke: new THREE.Color('#f8fafc'),
  dust: new THREE.Color('#d6a874'),
  water: new THREE.Color('#e0f4ff'),
  lava: new THREE.Color('#ff7a2e'),
};
const SMOKE_MAX = 260;
const FOG = new THREE.Color('#ecd2b4');

type Wheels = { lx: number; lz: number; ly: number; rx: number; rz: number; ry: number; ok: boolean; carry: number };

const tmpL = new THREE.Vector3();
const tmpR = new THREE.Vector3();
const m4 = new THREE.Matrix4();
const q = new THREE.Quaternion();
const up = new THREE.Vector3(0, 1, 0);
const v3 = new THREE.Vector3();
const s3 = new THREE.Vector3();

type Particle = { x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; life: number; size: number; dust: boolean; tint: Tint };

/**
 * Pooled skidmarks + tire smoke shared by the player and every ghost.
 * Ring buffers keep allocation at zero during play.
 */
class EffectsPool {
  skid: THREE.InstancedMesh | null = null;
  smoke: THREE.InstancedMesh | null = null;
  private skidHead = 0;
  private skidDirty = false;
  private wheels = new WeakMap<THREE.Object3D, Wheels>();
  private particles: Particle[] = Array.from({ length: SMOKE_MAX }, () => ({
    x: 0, y: -999, z: 0, vx: 0, vy: 0, vz: 0, age: 1, life: 1, size: 1, dust: false, tint: 'smoke',
  }));
  private smokeHead = 0;

  private addSkid(ax: number, ay: number, az: number, bx: number, by: number, bz: number): void {
    const mesh = this.skid;
    if (!mesh) return;
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz);
    if (len < 0.05 || len > 3) return;
    q.setFromAxisAngle(up, Math.atan2(dx, dz));
    v3.set((ax + bx) / 2, (ay + by) / 2 + 0.035, (az + bz) / 2);
    s3.set(0.26, 1, len + 0.05);
    m4.compose(v3, q, s3);
    mesh.setMatrixAt(this.skidHead, m4);
    this.skidHead = (this.skidHead + 1) % SKID_MAX;
    this.skidDirty = true;
  }

  private puff(x: number, y: number, z: number, dust: boolean, strength: number, tint: Tint = dust ? 'dust' : 'smoke'): void {
    const p = this.particles[this.smokeHead];
    this.smokeHead = (this.smokeHead + 1) % SMOKE_MAX;
    if (!p) return;
    p.x = x + (Math.random() - 0.5) * 0.4;
    p.y = y + 0.25;
    p.z = z + (Math.random() - 0.5) * 0.4;
    p.vx = (Math.random() - 0.5) * 1.2;
    p.vy = 0.8 + Math.random() * 0.9;
    p.vz = (Math.random() - 0.5) * 1.2;
    p.age = 0;
    p.life = 0.8 + Math.random() * 0.6;
    p.size = (dust ? 0.9 : 0.6) * strength;
    p.dust = dust;
    p.tint = tint;
    if (tint === 'water' || tint === 'lava') {
      p.vy = 2.5 + Math.random() * 2.5;
      p.vx *= 2.2;
      p.vz *= 2.2;
      p.life = 0.55 + Math.random() * 0.35;
    }
  }

  /** Called once per frame per car. */
  emitCar(car: THREE.Object3D, sliding: boolean, dusty: boolean, speed: number, player: boolean): void {
    let w = this.wheels.get(car);
    if (!w) {
      w = { lx: 0, lz: 0, ly: 0, rx: 0, rz: 0, ry: 0, ok: false, carry: 0 };
      this.wheels.set(car, w);
    }
    const active = sliding && speed > 5;
    if (!active && !(dusty && speed > 8 && player)) {
      w.ok = false;
      return;
    }
    tmpL.set(0.78, 0, -1.15);
    tmpR.set(-0.78, 0, -1.15);
    car.localToWorld(tmpL);
    car.localToWorld(tmpR);
    if (active) {
      if (w.ok) {
        this.addSkid(w.lx, w.ly, w.lz, tmpL.x, tmpL.y, tmpL.z);
        this.addSkid(w.rx, w.ry, w.rz, tmpR.x, tmpR.y, tmpR.z);
      }
      w.lx = tmpL.x;
      w.ly = tmpL.y;
      w.lz = tmpL.z;
      w.rx = tmpR.x;
      w.ry = tmpR.y;
      w.rz = tmpR.z;
      w.ok = true;
    } else {
      w.ok = false;
    }
    // smoke rate: player 36/s, ghosts 5/s (assuming ~60 fps)
    w.carry += player ? 0.6 : 0.085;
    while (w.carry >= 1) {
      w.carry -= 1;
      const side = Math.random() < 0.5 ? tmpL : tmpR;
      this.puff(side.x, side.y, side.z, dusty, player ? 1 : 0.8);
    }
  }

  update(dt: number): void {
    if (this.skid && this.skidDirty) {
      this.skid.instanceMatrix.needsUpdate = true;
      this.skidDirty = false;
    }
    const mesh = this.smoke;
    if (!mesh) return;
    const c = new THREE.Color();
    this.particles.forEach((p, i) => {
      p.age += dt;
      const t = p.age / p.life;
      if (t >= 1) {
        s3.set(0, 0, 0);
        v3.set(0, -999, 0);
      } else {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        p.vy *= 0.97;
        const size = p.size * (0.5 + t * 2.4) * (t > 0.75 ? (1 - t) * 4 : 1);
        s3.set(size, size, size);
        v3.set(p.x, p.y, p.z);
        c.copy(TINTS[p.tint]).lerp(FOG, t * 0.85);
        mesh.setColorAt(i, c);
      }
      q.identity();
      m4.compose(v3, q, s3);
      mesh.setMatrixAt(i, m4);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  /** Spray thrown up while wading (continuous) or a burst when hitting liquid. */
  spray(car: THREE.Object3D, speed: number, lava: boolean, burst = 0): void {
    const n = burst > 0 ? Math.min(40, Math.round(burst)) : speed > 3 ? (Math.random() < Math.min(1, speed / 25) ? 2 : 0) : 0;
    for (let k = 0; k < n; k++) {
      tmpL.set((Math.random() - 0.5) * 2, 0.2, (Math.random() - 0.5) * 3.5);
      car.localToWorld(tmpL);
      this.puff(tmpL.x, tmpL.y, tmpL.z, false, burst > 0 ? 1.4 : 1, lava ? 'lava' : 'water');
    }
  }

  clearSkids(): void {
    const mesh = this.skid;
    if (!mesh) return;
    m4.makeScale(0, 0, 0);
    for (let i = 0; i < SKID_MAX; i++) mesh.setMatrixAt(i, m4);
    mesh.instanceMatrix.needsUpdate = true;
    this.skidHead = 0;
  }
}

export const FX = new EffectsPool();

export const Effects = () => {
  const skid = useRef<THREE.InstancedMesh>(null);
  const smoke = useRef<THREE.InstancedMesh>(null);
  const skidGeo = useMemo(() => {
    const g = new THREE.PlaneGeometry(1, 1);
    g.rotateX(-Math.PI / 2);
    return g;
  }, []);

  useLayoutEffect(() => {
    FX.skid = skid.current;
    FX.smoke = smoke.current;
    FX.clearSkids();
    const mesh = smoke.current;
    if (mesh) {
      const zero = new THREE.Matrix4().makeScale(0, 0, 0);
      const c = new THREE.Color('#ffffff');
      for (let i = 0; i < SMOKE_MAX; i++) {
        mesh.setMatrixAt(i, zero);
        mesh.setColorAt(i, c);
      }
    }
    return () => {
      FX.skid = null;
      FX.smoke = null;
    };
  }, []);

  useFrame((_, dt) => FX.update(Math.min(dt, 0.05)));

  return (
    <>
      <instancedMesh ref={skid} args={[skidGeo, undefined, SKID_MAX]} frustumCulled={false} renderOrder={2}>
        <meshBasicMaterial color="#1f2937" transparent opacity={0.42} depthWrite={false} polygonOffset polygonOffsetFactor={-4} />
      </instancedMesh>
      <instancedMesh ref={smoke} args={[undefined, undefined, SMOKE_MAX]} frustumCulled={false}>
        <icosahedronGeometry args={[0.6, 0]} />
        <meshStandardMaterial flatShading transparent opacity={0.6} depthWrite={false} roughness={1} />
      </instancedMesh>
    </>
  );
};
