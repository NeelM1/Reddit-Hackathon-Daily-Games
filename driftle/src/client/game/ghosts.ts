import { decodeGhost, sampleGhost, type GhostFrames, type GhostPose } from '../../shared/ghost';
import type { GhostEntry } from '../../shared/api';

export type GhostRuntime = {
  entry: GhostEntry;
  frames: GhostFrames;
  duration: number;
  pose: GhostPose;
  /** stable small offset so the parked swarm doesn't z-fight on the grid */
  jitter: number;
  /** nametag budget: only the closest few (plus the podium) show a tag */
  showTag: boolean;
};

export const buildGhosts = (entries: GhostEntry[]): GhostRuntime[] => {
  const out: GhostRuntime[] = [];
  for (const entry of entries) {
    const frames = decodeGhost(entry.ghost);
    if (!frames) continue;
    const pose: GhostPose = { x: 0, z: 0, yaw: 0, drift: false, finished: false };
    sampleGhost(frames, 0, pose);
    let h = 0;
    for (let i = 0; i < entry.userId.length; i++) h = (h * 31 + entry.userId.charCodeAt(i)) % 997;
    out.push({ entry, frames, duration: (frames.x.length - 1) / frames.hz, pose, jitter: h / 997, showTag: true });
  }
  // fastest first so the leaders render on top of the pile at the grid
  return out.sort((a, b) => a.entry.rank - b.entry.rank);
};

const TAG_BUDGET = 10;
const order: GhostRuntime[] = [];

export const updateGhosts = (ghosts: GhostRuntime[], t: number, px: number, pz: number): void => {
  for (const g of ghosts) sampleGhost(g.frames, t, g.pose);
  order.length = 0;
  order.push(...ghosts);
  order.sort((a, b) => Math.hypot(a.pose.x - px, a.pose.z - pz) - Math.hypot(b.pose.x - px, b.pose.z - pz));
  order.forEach((g, i) => {
    g.showTag = i < TAG_BUDGET || g.entry.rank <= 3 || g.entry.self;
  });
};
