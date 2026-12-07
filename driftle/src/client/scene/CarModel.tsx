import { forwardRef, useEffect, useMemo, type RefObject } from 'react';
import * as THREE from 'three';
import type { Livery } from '../../shared/livery';
import { blockyCar } from './blockyCar';
import { blobShadowTexture, nametagTexture } from './carAssets';
import { acquirePaintTexture, releasePaintTexture } from './paintTexture';

type CarModelProps = {
  livery: Livery;
  /** separate wheel meshes (player car: they spin and steer) */
  liveWheels?: boolean;
  opacity?: number;
  /** ghosts fade when they overlap the player, so their materials must support transparency */
  fadeable?: boolean;
  tag?: { username: string; rank: number; self: boolean } | null;
  wheelRefs?: RefObject<Array<THREE.Object3D | null>>;
  tagRef?: RefObject<THREE.Sprite | null>;
  bodyRef?: RefObject<THREE.Group | null>;
  /** red brake-light glow, shown by the caller while braking or on the handbrake */
  brakeRef?: RefObject<THREE.Group | null>;
  /** override the paint texture (the garage passes its live editing canvas) */
  paintMap?: THREE.Texture | null;
  /** lets the garage raycast onto the painted body */
  paintMeshRef?: RefObject<THREE.Mesh | null>;
  shadow?: boolean;
};

const brakeMaterial = new THREE.MeshBasicMaterial({ color: '#ff2d55', toneMapped: false });

/**
 * A blocky, fully pixel-painted car (see blockyCar.ts) with a blob shadow, brake lights and an
 * optional billboard nametag. The outer group is positioned by the caller each frame.
 */
export const CarModel = forwardRef<THREE.Group, CarModelProps>(function CarModel(
  {
    livery,
    liveWheels = false,
    opacity = 1,
    fadeable = false,
    tag = null,
    wheelRefs,
    tagRef,
    bodyRef,
    brakeRef,
    paintMap = null,
    paintMeshRef,
    shadow = true,
  },
  ref
) {
  const car = blockyCar(livery.chassis);
  const transparent = opacity < 1 || fadeable;

  const sharedTex = useMemo(() => (paintMap ? null : acquirePaintTexture(livery.paint)), [paintMap, livery.paint]);
  useEffect(() => () => {
    if (sharedTex) releasePaintTexture(livery.paint);
  }, [sharedTex, livery.paint]);

  const paintMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        map: paintMap ?? sharedTex,
        flatShading: true,
        roughness: 0.55,
        metalness: 0.05,
        transparent,
        opacity,
        depthWrite: !transparent,
      }),
    [paintMap, sharedTex, transparent, opacity]
  );
  const trimMat = useMemo(
    () => new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.4, metalness: 0.1, transparent, opacity, depthWrite: !transparent }),
    [transparent, opacity]
  );
  const shadowMat = useMemo(
    () => new THREE.MeshBasicMaterial({ map: blobShadowTexture(), transparent: true, depthWrite: false, opacity: opacity < 1 ? 0.4 : 1 }),
    [opacity]
  );
  const tagAsset = useMemo(() => (tag ? nametagTexture(tag.username, tag.rank, tag.self) : null), [tag]);
  const tagMat = useMemo(
    () => (tagAsset ? new THREE.SpriteMaterial({ map: tagAsset.texture, depthTest: false, depthWrite: false, transparent: true }) : null),
    [tagAsset]
  );

  useEffect(() => () => paintMat.dispose(), [paintMat]);
  useEffect(() => () => trimMat.dispose(), [trimMat]);
  useEffect(() => () => shadowMat.dispose(), [shadowMat]);
  useEffect(
    () => () => {
      tagAsset?.texture.dispose();
      tagMat?.dispose();
    },
    [tagAsset, tagMat]
  );

  return (
    <group ref={ref}>
      {shadow && (
        <mesh rotation-x={-Math.PI / 2} position-y={0.03} material={shadowMat} renderOrder={1}>
          <planeGeometry args={[car.width * 1.35, car.length * 1.15]} />
        </mesh>
      )}
      <group ref={bodyRef ?? null}>
        <mesh ref={paintMeshRef ?? null} geometry={car.paint} material={paintMat} />
        <mesh geometry={liveWheels ? car.trim : car.trimWithWheels} material={trimMat} />
        {liveWheels &&
          car.wheels.map((w, i) => (
            <group
              key={i}
              position={w.position}
              userData={{ front: w.front }}
              ref={(el) => {
                if (wheelRefs?.current) wheelRefs.current[i] = el;
              }}
            >
              <mesh geometry={car.wheel} material={trimMat} />
            </group>
          ))}
        {brakeRef && (
          <group ref={brakeRef} visible={false}>
            {[-1, 1].map((side) => (
              <mesh key={side} position={[side * car.rear.halfWidth, car.rear.y, car.rear.z - 0.05]} material={brakeMaterial}>
                <boxGeometry args={[0.42, 0.15, 0.04]} />
              </mesh>
            ))}
          </group>
        )}
      </group>
      {tagMat && tagAsset && (
        <sprite ref={tagRef ?? null} material={tagMat} position={[0, car.roofY + 1.1, 0]} scale={[0.42 * tagAsset.aspect, 0.42, 1]} renderOrder={10} />
      )}
    </group>
  );
});
