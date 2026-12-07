import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { Livery } from '../../shared/livery';
import { updateGhosts, type GhostRuntime } from '../game/ghosts';
import type { Pose } from '../../shared/sim/session';
import { game } from '../state/game';
import { useStore } from '../state/store';
import { CarModel } from './CarModel';
import { placeOnTrack } from './placement';
import { FX } from './Effects';

const pose: Pose = { x: 0, z: 0, yaw: 0, y: 0 };

/** The player's car: interpolated physics pose, spinning/steering wheels, body lean, smoke and skids. */
export const PlayerCar = ({ livery }: { livery: Livery }) => {
  const group = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const wheels = useRef<Array<THREE.Object3D | null>>([]);
  const spin = useRef(0);
  const hint = useRef(-1);
  const marker = useRef<THREE.Mesh>(null);
  const brake = useRef<THREE.Group>(null);
  const wasWet = useRef(false);
  const you = useRef<THREE.Group>(null);

  useFrame(({ clock }) => {
    const s = game.session;
    const g = group.current;
    if (!g) return;
    s.renderPose(pose);
    hint.current = placeOnTrack(g, s.track, s.locator, pose.x, pose.z, pose.yaw, hint.current);
    // real height from the physics (jumps, wading)
    g.position.y = pose.y;
    const o = s.car.orientation;
    if (o) {
      // rigid-body physics: the chassis pitches, rolls and tumbles exactly as simulated
      g.quaternion.set(o[0], o[1], o[2], o[3]);
    } else if (s.car.airborne) {
      const v = Math.max(4, Math.hypot(s.car.vx, s.car.vz));
      g.rotation.order = 'YXZ';
      g.rotation.set(-Math.atan2(s.car.vy, v) * 0.7, pose.yaw, g.rotation.z * 0.9);
    }
    if (body.current) body.current.rotation.z = s.car.lean;
    spin.current += (s.car.speed / 0.36) * (1 / 60);
    wheels.current.forEach((w) => {
      if (!w) return;
      w.rotation.order = 'YXZ';
      w.rotation.x = spin.current;
      w.rotation.y = w.userData.front === true ? s.car.steer * 0.9 : 0;
    });
    if (brake.current) {
      const braking = s.input.brake || (s.input.down && s.car.speed > 1);
      brake.current.visible = braking && s.phase !== 'grid';
    }
    if (marker.current) {
      const pulse = s.phase === 'grid' ? 0.6 + Math.sin(clock.elapsedTime * 4) * 0.25 : 0;
      marker.current.visible = pulse > 0;
      marker.current.position.set(pose.x, g.position.y + 0.06, pose.z);
      marker.current.scale.setScalar(1 + pulse * 0.2);
    }
    if (you.current) {
      you.current.visible = s.phase === 'grid';
      you.current.position.set(pose.x, g.position.y + 3.4 + Math.sin(clock.elapsedTime * 3) * 0.2, pose.z);
      you.current.rotation.y = clock.elapsedTime * 1.5;
    }
    const spd = Math.hypot(s.car.vx, s.car.vz);
    const wet = s.car.waterDepth > 0.05;
    if (wet && !wasWet.current) FX.spray(g, spd, game.biomeLava, 10 + spd);
    wasWet.current = wet;
    if (wet) FX.spray(g, spd, game.biomeLava);
    else if (!s.car.airborne) FX.emitCar(g, s.car.drifting || Math.abs(s.car.slip) > 0.22, s.car.surface !== 'asphalt', spd, true);
    else FX.emitCar(g, false, false, 0, true);
  });

  return (
    <group>
      <CarModel ref={group} livery={livery} liveWheels wheelRefs={wheels} bodyRef={body} brakeRef={brake} />
      <mesh ref={marker} rotation-x={-Math.PI / 2} position-y={0.05}>
        <ringGeometry args={[2.2, 2.6, 32]} />
        <meshBasicMaterial color="#22d3ee" transparent opacity={0.8} toneMapped={false} />
      </mesh>
      <group ref={you}>
        <mesh rotation-x={Math.PI}>
          <coneGeometry args={[0.55, 1.1, 4]} />
          <meshBasicMaterial color="#22d3ee" toneMapped={false} />
        </mesh>
      </group>
    </group>
  );
};

/** One ghost car following its replay. Parked at the grid until your timer starts. */
const Ghost = ({ ghost }: { ghost: GhostRuntime }) => {
  const group = useRef<THREE.Group>(null);
  const fade = useRef(1);
  const tagRef = useRef<THREE.Sprite>(null);
  const hint = useRef(-1);
  const tag = useMemo(
    () => ({ username: ghost.entry.username, rank: ghost.entry.rank, self: ghost.entry.self }),
    [ghost.entry.username, ghost.entry.rank, ghost.entry.self]
  );
  useFrame(({ camera }) => {
    const g = group.current;
    if (!g) return;
    const s = game.session;
    const p = ghost.pose;
    // fan the parked swarm out a little so 30 cars on the grid read as a crowd, not one blob
    const parked = s.phase === 'grid';
    const offset = parked ? (ghost.jitter - 0.5) * 2.4 : 0;
    const back = parked ? ghost.jitter * 1.5 : 0;
    const x = p.x + Math.cos(p.yaw) * -offset - Math.sin(p.yaw) * back;
    const z = p.z + Math.sin(p.yaw) * offset - Math.cos(p.yaw) * back;
    hint.current = placeOnTrack(g, s.track, s.locator, x, z, p.yaw, hint.current);
    // finished ghosts vanish after a beat
    const gone = p.finished && s.displayMs() / 1000 > ghost.duration + 1.2;
    g.visible = !gone;
    // overlapping the player → see-through, so your own car always reads
    const near = Math.hypot(x - s.car.x, z - s.car.z) < 9;
    const targetOpacity = ghost.entry.self ? 0.45 : near ? 0.16 : 1;
    fade.current += (targetOpacity - fade.current) * 0.2;
    const list: THREE.Material[] = [];
    g.traverse((o) => {
      if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshStandardMaterial) list.push(o.material);
    });
    for (const m of list) {
      m.opacity = fade.current;
      m.depthWrite = fade.current > 0.95;
    }
    if (tagRef.current) {
      const d = camera.position.distanceTo(g.position);
      tagRef.current.visible = ghost.showTag && d < 75 && (!near || ghost.entry.rank <= 3);
    }
    if (!gone && p.drift && s.phase !== 'grid' && game.store.get().ghostsVisible) FX.emitCar(g, true, false, 18, false);
  });

  return (
    <CarModel
      ref={group}
      livery={ghost.entry.livery}
      fadeable
      tag={tag}
      tagRef={tagRef}
    />
  );
};

/** Up to 30 asynchronous ghosts. No car-to-car collision, so the start is pure chaos. */
export const GhostSwarm = ({ version }: { version: number }) => {
  const ghosts = useMemo(() => [...game.ghosts], [version]); // eslint-disable-line react-hooks/exhaustive-deps
  const showroom = useStore(game.store, (s) => s.overlay === 'garage');
  const visible = useStore(game.store, (s) => s.ghostsVisible);
  useFrame(() => {
    const s = game.session;
    const t = s.phase === 'grid' ? 0 : s.displayMs() / 1000;
    updateGhosts(ghosts, t, s.car.x, s.car.z);
  }, -1);
  return (
    <group visible={!showroom && visible}>
      {ghosts.map((g) => (
        <Ghost key={`${g.entry.userId}:${g.entry.timeMs}`} ghost={g} />
      ))}
    </group>
  );
};
