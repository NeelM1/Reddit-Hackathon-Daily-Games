import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { poseAt, ROAD_HALF, type Track } from '../../shared/track';
import { BIOMES, biomeForDay, type Biome, type PropId } from '../../shared/biomes';
import { propGeometry } from './props';
import { buildWorld } from './terrain';
import { buildLine, buildMarkings, buildRoad, buildSand, buildShoulders } from './trackGeometry';

const checkerTexture = (): THREE.CanvasTexture => {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 16;
  const ctx = c.getContext('2d');
  if (ctx) {
    for (let x = 0; x < 16; x++) {
      for (let y = 0; y < 2; y++) {
        ctx.fillStyle = (x + y) % 2 === 0 ? '#f8fafc' : '#0f172a';
        ctx.fillRect(x * 8, y * 8, 8, 8);
      }
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
};

/** Glowing cyan arch spanning the road; the light bars pulse gently. */
const Arch = ({ track, s, label }: { track: Track; s: number; label: 'START' | 'FINISH' | 'CP 1' | 'CP 2' }) => {
  const pose = poseAt(track, s);
  const glow = useRef<THREE.MeshStandardMaterial>(null);
  const banner = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 96;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#0b1220';
      ctx.fillRect(0, 0, 512, 96);
      ctx.fillStyle = '#67e8f9';
      ctx.font = '900 64px ui-monospace, Menlo, Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${label} • DOWNSHIFT`, 256, 52, 488);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, [label]);
  useEffect(() => () => banner.dispose(), [banner]);
  useFrame(({ clock }) => {
    if (glow.current) glow.current.emissiveIntensity = 2.2 + Math.sin(clock.elapsedTime * 3) * 0.5;
  });
  const span = ROAD_HALF * 2 + 2.4;
  const height = 6.2;
  return (
    <group position={[pose.x, pose.y, pose.z]} rotation-y={pose.heading}>
      {[-1, 1].map((side) => (
        <group key={side} position={[side * (span / 2), 0, 0]}>
          <mesh position-y={height / 2}>
            <boxGeometry args={[0.7, height, 0.7]} />
            <meshStandardMaterial color="#0f172a" flatShading />
          </mesh>
          <mesh position={[side * -0.36, height / 2, 0]}>
            <boxGeometry args={[0.08, height - 0.4, 0.3]} />
            <meshStandardMaterial ref={side === 1 ? glow : null} color="#22d3ee" emissive="#22d3ee" emissiveIntensity={2.4} toneMapped={false} />
          </mesh>
        </group>
      ))}
      <mesh position-y={height}>
        <boxGeometry args={[span + 0.7, 1.1, 0.8]} />
        <meshStandardMaterial color="#0f172a" flatShading />
      </mesh>
      <mesh position={[0, height, 0.41]} rotation-y={Math.PI}>
        <planeGeometry args={[span * 0.8, 0.95]} />
        <meshBasicMaterial map={banner} toneMapped={false} />
      </mesh>
      <mesh position={[0, height, -0.41]}>
        <planeGeometry args={[span * 0.8, 0.95]} />
        <meshBasicMaterial map={banner} toneMapped={false} />
      </mesh>
      <mesh position={[0, height - 0.6, 0]}>
        <boxGeometry args={[span, 0.1, 0.12]} />
        <meshStandardMaterial color="#22d3ee" emissive="#22d3ee" emissiveIntensity={2.6} toneMapped={false} />
      </mesh>
    </group>
  );
};

const PropLayer = ({ id, matrices }: { id: PropId; matrices: THREE.Matrix4[] }) => {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [matrices]);
  return <instancedMesh ref={ref} args={[propGeometry(id), PROP_MATERIAL, matrices.length]} />;
};

const PROP_MATERIAL = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9 });

/** Sky colour, fog and lighting for the day's biome. */
const Atmosphere = ({ biome }: { biome: Biome }) => (
  <>
    <color attach="background" args={[biome.sky]} />
    <fog attach="fog" args={[biome.fog, 110, 420]} />
    <hemisphereLight args={[biome.hemiSky, biome.hemiGround, 1.15]} />
    <directionalLight position={[-60, 90, 40]} intensity={2.3} color={biome.sun} />
  </>
);
/** The whole course: biome terrain and water, road, shoulders, markings, arches and props. */
export const World = ({ track }: { track: Track }) => {
  const biome = useMemo(() => {
    // dev-only preview: ?biome=<id> in the local harness
    const forced = import.meta.env.DEV ? new URLSearchParams(window.location.search).get('biome') : null;
    return BIOMES.find((b) => b.id === forced) ?? biomeForDay(track.day);
  }, [track]);
  const world = useMemo(() => buildWorld(track, biome), [track, biome]);
  const geo = useMemo(
    () => ({
      road: buildRoad(track),
      shoulders: buildShoulders(track),
      sand: buildSand(track),
      markings: buildMarkings(track),
      start: buildLine(track, track.startS),
      finish: buildLine(track, track.finishS),
    }),
    [track]
  );
  const checker = useMemo(() => checkerTexture(), []);
  useEffect(
    () => () => {
      geo.road.dispose();
      geo.shoulders.forEach((g) => g.dispose());
      geo.sand.forEach((g) => g.dispose());
      geo.markings.dispose();
      geo.start.dispose();
      geo.finish.dispose();
    },
    [geo]
  );
  useEffect(() => () => world.terrain.dispose(), [world]);
  useEffect(() => () => checker.dispose(), [checker]);
  const propLayers = useMemo(() => [...world.props.entries()], [world]);

  return (
    <group>
      <Atmosphere biome={biome} />
      <mesh geometry={world.terrain}>
        <meshStandardMaterial vertexColors flatShading roughness={1} />
      </mesh>
      {biome.water && (
        <mesh rotation-x={-Math.PI / 2} position={[world.center.x, world.waterLevel, world.center.y]}>
          <planeGeometry args={[world.size, world.size]} />
          {biome.lava ? (
            <meshBasicMaterial color={biome.water} toneMapped={false} />
          ) : (
            <meshStandardMaterial color={biome.water} roughness={0.25} metalness={0.1} transparent opacity={0.88} />
          )}
        </mesh>
      )}
      <mesh geometry={geo.road}>
        <meshStandardMaterial color="#3d424f" roughness={0.92} flatShading />
      </mesh>
      {geo.shoulders.map((g, i) => (
        <mesh key={i} geometry={g}>
          <meshStandardMaterial color={biome.dirt} roughness={1} flatShading />
        </mesh>
      ))}
      {geo.sand.map((g, i) => (
        <mesh key={i} geometry={g}>
          <meshStandardMaterial color={biome.sand} roughness={1} polygonOffset polygonOffsetFactor={-1} />
        </mesh>
      ))}
      <mesh geometry={geo.markings}>
        <meshStandardMaterial color="#f1f5f9" roughness={0.7} polygonOffset polygonOffsetFactor={-2} />
      </mesh>
      <mesh geometry={geo.start}>
        <meshStandardMaterial map={checker} polygonOffset polygonOffsetFactor={-3} />
      </mesh>
      <mesh geometry={geo.finish}>
        <meshStandardMaterial map={checker} polygonOffset polygonOffsetFactor={-3} />
      </mesh>
      <Arch track={track} s={track.startS} label="START" />
      <Arch track={track} s={track.splitS[0]} label="CP 1" />
      <Arch track={track} s={track.splitS[1]} label="CP 2" />
      <Arch track={track} s={track.finishS} label="FINISH" />
      {propLayers.map(([id, matrices]) => (
        <PropLayer key={id} id={id} matrices={matrices} />
      ))}
    </group>
  );
};
