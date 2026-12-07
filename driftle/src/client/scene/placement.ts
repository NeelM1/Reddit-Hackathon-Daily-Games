import * as THREE from 'three';
import { WALL, type Track, type TrackLocator } from '../../shared/track';
import { terrainSampler } from './terrain';
import { surfaceY } from './trackGeometry';

/** Ground height under (x, z): the road surface on the course, the terrain off it. */
export const groundHeight = (track: Track, index: number, lateral: number, x: number, z: number): number => {
  const road = surfaceY(track, index, Math.max(-WALL, Math.min(WALL, lateral)));
  const abs = Math.abs(lateral);
  if (abs <= WALL - 0.5) return road;
  const terrain = terrainSampler(track.day);
  if (!terrain) return road;
  const t = Math.min(1, (abs - (WALL - 0.5)) / 2);
  const g = terrain(x, z);
  return road * (1 - t) + Math.max(g.h, g.water - 0.45) * t;
};

const euler = new THREE.Euler(0, 0, 0, 'YXZ');

/**
 * Seats a car on the road surface: height from the track (incl. banking), pitch from the
 * slope ahead/behind, roll from the bank angle. Returns the nearest track index (search hint).
 */
export const placeOnTrack = (
  obj: THREE.Object3D,
  track: Track,
  locator: TrackLocator,
  x: number,
  z: number,
  yaw: number,
  hint: number,
  extraRoll = 0
): number => {
  const loc = locator.locate(x, z, hint);
  const i = loc.index;
  const a = Math.max(0, i - 2);
  const b = Math.min(track.count - 1, i + 2);
  const slope = ((track.y[b] ?? 0) - (track.y[a] ?? 0)) / Math.max(1, b - a);
  // project the track's pitch onto the car's heading
  const along = Math.cos(yaw - (track.heading[i] ?? 0));
  const onRoad = Math.abs(loc.lateral) < WALL - 0.5;
  const y = groundHeight(track, i, loc.lateral, x, z);
  obj.position.set(x, y, z);
  if (onRoad) {
    euler.set(-Math.atan(slope) * along, yaw, -(track.bank[i] ?? 0) * along + extraRoll);
  } else {
    // off-road: tilt with the terrain under the car
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const ahead = groundHeight(track, i, loc.lateral, x + fx * 1.5, z + fz * 1.5);
    const right = groundHeight(track, i, loc.lateral, x - fz * 1.0, z + fx * 1.0);
    euler.set(-Math.atan2(ahead - y, 1.5), yaw, -Math.atan2(right - y, 1.0) + extraRoll);
  }
  obj.quaternion.setFromEuler(euler);
  return i;
};
