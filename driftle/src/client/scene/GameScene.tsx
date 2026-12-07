import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { game } from '../state/game';
import { useStore } from '../state/store';
import { Effects, FX } from './Effects';
import { GhostSwarm, PlayerCar } from './Vehicles';
import { World } from './World';
import { groundHeight } from './placement';

const SKY = '#f3d7b6';

/** Drives the fixed-timestep simulation from the render loop, plus audio. Runs first each frame. */
const Loop = () => {
  useFrame((_, dt) => {
    const s = game.session;
    s.advance(dt);
    const c = s.car;
    if (s.phase === 'grid') game.audio.idle();
    else game.audio.update(c.rpm, c.gear, s.input.up, Math.hypot(c.vx, c.vz), c.slip, c.drifting, c.handbrake, c.waterDepth, c.airborne);
  }, -2);
  return null;
};

const desired = new THREE.Vector3();
const look = new THREE.Vector3();

/**
 * Elevated chase cam. It trails the car's *velocity* direction rather than its nose, so a
 * drift shows the car's angle against the road. Portrait screens get a higher, longer view.
 * In the garage it swings into a slow showroom orbit.
 */
const CameraRig = () => {
  const overlay = useStore(game.store, (s) => s.overlay);
  const mode = useStore(game.store, (s) => s.camera);
  const shakeCount = useStore(game.store, (s) => s.shake);
  const trauma = useRef(0);
  const dir = useRef(0);
  const first = useRef(true);
  const followY = useRef(0);
  const lastShake = useRef(shakeCount);

  useEffect(() => {
    trauma.current = Math.min(1, trauma.current + (shakeCount - lastShake.current));
    lastShake.current = shakeCount;
  }, [shakeCount]);

  useFrame(({ clock, camera, size }, dt) => {
    const s = game.session;
    const c = s.car;
    const speed = Math.hypot(c.vx, c.vz);
    const portrait = size.width < size.height;
    const cam = camera instanceof THREE.PerspectiveCamera ? camera : null;

    if (overlay === 'garage') {
      // sweep across the rear three-quarter view (a full orbit would clip the arch posts)
      const a = c.yaw + Math.PI + Math.sin(clock.elapsedTime * 0.45) * 1.05;
      const groundY = groundHeight(s.track, c.trackIndex, c.lateral, c.x, c.z);
      desired.set(c.x + Math.sin(a) * 7, groundY + 3.6, c.z + Math.cos(a) * 7);
      look.set(c.x, groundY + 0.8, c.z);
      camera.position.lerp(desired, 1 - Math.exp(-4 * dt));
      camera.lookAt(look);
      if (cam) {
        cam.fov = 42;
        // frame the car in the part of the screen the drawer leaves free
        if (portrait) cam.setViewOffset(size.width, size.height, 0, size.height * 0.3, size.width, size.height);
        else cam.setViewOffset(size.width, size.height, 184, 0, size.width, size.height);
        cam.updateProjectionMatrix();
      }
      first.current = true;
      return;
    }
    // portrait: lift the car above the thumb controls; landscape: plain centered view
    if (cam && portrait) cam.setViewOffset(size.width, size.height, 0, size.height * 0.1, size.width, size.height);
    else if (cam?.view?.enabled) cam.clearViewOffset();

    const heading = speed > 4 ? Math.atan2(c.vx, c.vz) : c.yaw;
    if (first.current) {
      dir.current = heading;
      first.current = false;
    }
    let d = heading - dir.current;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    dir.current += d * (1 - Math.exp(-(speed > 4 ? 3.2 : 6) * dt));

    // C cycles: elevated chase (default) · high overhead · low close chase
    const rig = {
      chase: { back: portrait ? 15 : 12.5, height: portrait ? 12 : 9, ahead: portrait ? 9 : 8 },
      high: { back: portrait ? 10 : 9, height: portrait ? 26 : 22, ahead: portrait ? 6 : 5 },
      close: { back: portrait ? 8.5 : 7, height: portrait ? 4.2 : 3.2, ahead: 12 },
    }[mode];
    const back = rig.back;
    const height = rig.height;
    const fx = Math.sin(dir.current);
    const fz = Math.cos(dir.current);
    // follow the car's real height (jumps, dips), smoothed so suspension bounce doesn't shake the view
    const target = Number.isFinite(c.y) ? c.y : groundHeight(s.track, c.trackIndex, c.lateral, c.x, c.z);
    if (s.phase === 'grid' && clock.elapsedTime < 0.2) followY.current = target;
    followY.current += (target - followY.current) * (1 - Math.exp(-(c.airborne ? 2.5 : 6) * dt));
    const groundY = followY.current;
    desired.set(c.x - fx * back, groundY + height, c.z - fz * back);
    if (s.phase === 'grid' && clock.elapsedTime < 0.2) camera.position.copy(desired);
    else camera.position.lerp(desired, 1 - Math.exp(-7 * dt));

    look.set(c.x + fx * rig.ahead, groundY + (mode === 'close' ? 1 : 0), c.z + fz * rig.ahead);
    trauma.current = Math.max(0, trauma.current - dt * 1.8);
    const shake = trauma.current * trauma.current * 0.6;
    if (shake > 0) {
      const t = clock.elapsedTime * 40;
      camera.position.x += Math.sin(t * 1.3) * shake;
      camera.position.y += Math.sin(t * 1.7 + 1) * shake * 0.6;
    }
    camera.lookAt(look);
    if (cam) {
      cam.fov = THREE.MathUtils.lerp(cam.fov, (portrait ? 62 : 56) + Math.min(10, speed * 0.22), 1 - Math.exp(-3 * dt));
      cam.updateProjectionMatrix();
    }
  });
  return null;
};

/** Hands the freshly built terrain to the physics (World builds it during render). */
const GroundLink = ({ day }: { day: string }) => {
  useEffect(() => {
    game.linkTerrain();
  }, [day]);
  return null;
};

/** Clears old skidmarks whenever the player returns to the grid. */
const SkidReset = () => {
  const phase = useStore(game.store, (s) => s.phase);
  const prev = useRef(phase);
  useEffect(() => {
    if (phase === 'grid' && prev.current !== 'grid') FX.clearSkids();
    prev.current = phase;
  }, [phase]);
  return null;
};


export const GameScene = () => {
  const day = useStore(game.store, (s) => s.day);
  const livery = useStore(game.store, (s) => s.livery);
  const ghostsVersion = useStore(game.store, (s) => s.ghostsVersion);
  // the garage has its own showroom canvas; pause the race scene underneath it
  const paused = useStore(game.store, (s) => s.overlay === 'garage');
  // day changes only if the server corrects it; track comes from the (possibly new) session
  const track = useMemo(() => game.session.track, [day]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Canvas
      className="!absolute inset-0"
      frameloop={paused ? 'never' : 'always'}
      dpr={[1, 1.75]}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
      camera={{ fov: 58, near: 0.5, far: 900, position: [0, 8, -10] }}
      onCreated={({ scene }) => {
        scene.background = new THREE.Color(SKY);
        scene.fog = new THREE.Fog('#ecd2b4', 90, 330);
      }}
    >
      <Loop />
      <CameraRig />
      <SkidReset />
      <World track={track} />
      <GroundLink day={day} />
      <Effects />
      <GhostSwarm version={ghostsVersion} />
      <PlayerCar livery={livery} />
    </Canvas>
  );
};
