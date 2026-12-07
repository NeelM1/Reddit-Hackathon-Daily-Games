import { context, showToast } from '@devvit/web/client';
import { dayNumber, isDayKey, utcDayKey, type DayKey } from '../../shared/date';
import { defaultLivery, type Livery } from '../../shared/livery';
import type {
  DayStats,
  LeaderRow,
  PersonalBest,
  Recap,
  RunFinishResponse,
  StreakInfo,
} from '../../shared/api';
import { CarAudio } from '../game/audio';
import { biomeForDay } from '../../shared/biomes';
import { terrainGrid, terrainSampler } from '../scene/terrain';
import { CannonCarPhysics } from '../game/cannonCar';
import { buildGhosts, type GhostRuntime } from '../game/ghosts';
import { bindKeyboard, releaseAll } from '../game/input';
import { RunSession, type Phase, type RunResult } from '../../shared/sim/session';
import { api, ApiError, getJourneyId, setJourneyId } from './api';
import { createStore } from './store';

export type Overlay = 'none' | 'results' | 'garage' | 'board' | 'paddock';

export type FinishState = {
  run: RunResult;
  server: RunFinishResponse | null;
  error: string | null;
  /** PB before this run, for the delta display */
  pbBeforeMs: number | null;
};

export type SplitFlash = { id: number; index: number; ms: number; deltaMs: number | null };

export type GameState = {
  day: DayKey;
  dayNumber: number;
  today: DayKey;
  locked: boolean;
  loggedIn: boolean;
  userId: string | null;
  username: string | null;
  ready: boolean;
  initError: string | null;
  livery: Livery;
  phase: Phase;
  overlay: Overlay;
  finish: FinishState | null;
  pb: PersonalBest | null;
  streak: StreakInfo;
  stats: DayStats;
  top: LeaderRow[];
  rivals: LeaderRow[];
  total: number;
  recap: Recap | null;
  todayPostUrl: string | null;
  ghostsVersion: number;
  muted: boolean;
  attempts: number;
  sharing: boolean;
  shared: boolean;
  split: SplitFlash | null;
  shake: number;
  leaderSplitsMs: [number, number, number] | null;
  camera: CameraMode;
  ghostsVisible: boolean;
};

export type CameraMode = 'chase' | 'high' | 'close';
const CAMERAS: CameraMode[] = ['chase', 'high', 'close'];

const postDay = (): DayKey => {
  const d: unknown = context.postData ? Reflect.get(context.postData, 'day') : undefined;
  return isDayKey(d) ? d : utcDayKey();
};

const EMPTY_STATS: DayStats = { drives: 0, finishes: 0, resets: 0, wrecks: 0, driftMeters: 0, drifters: 0 };

export class Game {
  readonly store;
  session: RunSession;
  readonly audio = new CarAudio();
  ghosts: GhostRuntime[] = [];
  private splitId = 0;
  private unbind: (() => void) | null = null;

  constructor() {
    const day = postDay();
    const livery = defaultLivery(context.userId ?? context.loid ?? 'guest');
    this.store = createStore<GameState>({
      day,
      dayNumber: dayNumber(day),
      today: utcDayKey(),
      locked: day < utcDayKey(),
      loggedIn: Boolean(context.userId),
      userId: context.userId ?? null,
      username: context.username ?? null,
      ready: false,
      initError: null,
      livery,
      phase: 'grid',
      overlay: 'none',
      finish: null,
      pb: null,
      streak: { count: 0, best: 0, lastDay: null },
      stats: EMPTY_STATS,
      top: [],
      rivals: [],
      total: 0,
      recap: null,
      todayPostUrl: null,
      ghostsVersion: 0,
      muted: this.audio.muted,
      attempts: 0,
      sharing: false,
      shared: false,
      split: null,
      shake: 0,
      leaderSplitsMs: null,
      camera: 'chase',
      ghostsVisible: true,
    });
    this.session = this.createSession(day, livery.chassis);
  }

  /** Today's liquid is lava (volcanic / crystal biomes): orange splashes. */
  get biomeLava(): boolean {
    return biomeForDay(this.session.track.day).lava;
  }

  /** Once the 3D world exists, the physics drives on its terrain and water instead of the bare road. */
  linkTerrain(): void {
    const s = this.session;
    if (this.linked === s) return;
    const sampler = terrainSampler(s.track.day);
    if (sampler) s.setGround(sampler);
    // the player drives a real rigid body (cannon-es) on the terrain heightfield, under normal gravity
    const grid = terrainGrid(s.track.day);
    if (grid) {
      s.setPhysics(new CannonCarPhysics(s.track, s.locator, grid, s.spec));
      this.linked = s;
    }
  }

  private linked: RunSession | null = null;

  private createSession(day: DayKey, chassis: Livery['chassis']): RunSession {
    const session = new RunSession(day, chassis);
    session.onSplash((speed) => this.audio.splash(speed));
    session.onPhase((phase) => this.store.set({ phase }));
    session.onStart(() => void this.reportStart());
    session.onFinish((run) => void this.reportFinish(run));
    session.onSplit((index, ms) => this.flashSplit(index, ms));
    session.onImpact((speed) => {
      this.audio.impact(speed);
      if (speed > 6) this.store.set((s) => ({ shake: s.shake + Math.min(1, speed / 20) }));
    });
    // a replaced session (server picked another day) re-links once its world exists
    queueMicrotask(() => this.linkTerrain());
    return session;
  }

  private bindInput(): void {
    this.unbind = bindKeyboard(this.session.input, {
      onRecover: () => this.recover(),
      onRestart: () => this.retry(),
      onCamera: () => this.cycleCamera(),
      onGhosts: () => this.toggleGhosts(),
      onGesture: () => this.audio.unlock(),
      enabled: () => this.store.get().overlay === 'none',
    });
  }

  mount(): () => void {
    this.bindInput();
    void this.load();
    return () => {
      this.unbind?.();
      this.unbind = null;
    };
  }

  private async load(): Promise<void> {
    try {
      const init = await api.init();
      this.ghosts = buildGhosts(init.ghosts);
      if (init.day !== this.session.track.day) {
        // the server is the authority on which day this post shows
        this.unbind?.();
        this.session = this.createSession(init.day, init.livery.chassis);
        this.bindInput();
      } else {
        this.session.setChassis(init.livery.chassis);
      }
      this.store.set((s) => ({
        ready: true,
        day: init.day,
        dayNumber: init.dayNumber,
        today: init.today,
        locked: init.locked,
        loggedIn: init.loggedIn,
        userId: init.userId,
        username: init.username,
        livery: init.livery,
        pb: init.pb,
        streak: init.streak,
        stats: init.stats,
        top: init.top,
        rivals: init.rivals,
        total: init.stats.drifters,
        recap: init.recap,
        todayPostUrl: init.todayPostUrl,
        attempts: init.attemptsToday,
        leaderSplitsMs: init.leaderSplitsMs,
        ghostsVersion: s.ghostsVersion + 1,
        overlay: init.locked && init.recap && s.overlay === 'none' ? 'paddock' : s.overlay,
      }));
    } catch (error) {
      this.store.set({ ready: true, initError: error instanceof ApiError ? error.message : 'Offline' });
    }
  }

  private async reportStart(): Promise<void> {
    this.store.set({ finish: null, split: null });
    try {
      const res = await api.start({ day: this.session.track.day, delta: this.session.takePending() });
      setJourneyId(res.journeyId || null);
      this.store.set((s) => ({ attempts: res.attemptsToday, stats: { ...s.stats, drives: s.stats.drives + 1 } }));
    } catch {
      /* stats are best-effort; the run itself is local */
    }
  }

  private flashSplit(index: number, ms: number): void {
    const pb = this.store.get().pb;
    const ref = pb?.splitsMs[index];
    if (index < 2) this.audio.cue('checkpoint');
    this.store.set({ split: { id: ++this.splitId, index, ms, deltaMs: ref !== undefined ? ms - ref : null } });
  }

  private async reportFinish(run: RunResult): Promise<void> {
    const pbBeforeMs = this.store.get().pb?.timeMs ?? null;
    this.store.set({ finish: { run, server: null, error: null, pbBeforeMs }, shared: false });
    window.setTimeout(() => {
      if (this.store.get().phase === 'finished') {
        releaseAll(this.session.input);
        this.store.set({ overlay: 'results' });
      }
    }, 650);
    try {
      const server = await api.finish({
        day: this.session.track.day,
        timeMs: run.timeMs,
        splitsMs: run.splitsMs,
        topSpeedMph: run.topSpeedMph,
        gearSeconds: run.gearSeconds,
        ghost: run.ghost,
        delta: this.session.takePending(),
        journeyId: getJourneyId(),
      });
      setJourneyId(null);
      this.store.set((s) => {
        if (!s.finish || s.finish.run !== run) return {};
        if (!server.accepted) return { finish: { ...s.finish, server } };
        const pb: PersonalBest | null = server.isPB
          ? { timeMs: server.timeMs, splitsMs: server.splitsMs, rank: server.rank }
          : s.pb
            ? { ...s.pb, rank: server.rank || s.pb.rank }
            : null;
        return {
          finish: { ...s.finish, server },
          pb,
          streak: server.streak,
          top: server.top,
          rivals: server.rivals,
          total: server.total,
          leaderSplitsMs: server.leaderSplitsMs,
        };
      });
      this.audio.cue(!server.accepted ? 'invalid' : server.isPB ? 'new-pb' : 'finish');
      if (server.accepted && server.isPB) void this.refreshGhosts();
    } catch (error) {
      this.store.set((s) =>
        s.finish && s.finish.run === run
          ? { finish: { ...s.finish, error: error instanceof ApiError ? error.message : 'Network error' } }
          : {}
      );
    }
  }

  private async refreshGhosts(): Promise<void> {
    try {
      const res = await api.ghosts(this.session.track.day);
      this.ghosts = buildGhosts(res.ghosts);
      this.store.set((s) => ({ ghostsVersion: s.ghostsVersion + 1 }));
    } catch {
      /* keep the current swarm */
    }
  }

  async refreshBoard(): Promise<void> {
    try {
      const res = await api.leaderboard(this.session.track.day);
      this.store.set({ top: res.top, rivals: res.rivals, total: res.total });
    } catch {
      /* stale board is fine */
    }
  }

  /** R: rescue the car mid-run; on the grid or results it acts as a restart. */
  recover(): void {
    const { overlay } = this.store.get();
    if (overlay === 'garage' || overlay === 'paddock' || overlay === 'board') return;
    if (this.session.phase === 'running') this.session.recover();
    else this.retry();
  }

  cycleCamera(): void {
    const next = CAMERAS[(CAMERAS.indexOf(this.store.get().camera) + 1) % CAMERAS.length] ?? 'chase';
    this.audio.cue('toggle');
    this.store.set({ camera: next });
  }

  toggleGhosts(): void {
    this.audio.cue('toggle');
    this.store.set((s) => ({ ghostsVisible: !s.ghostsVisible }));
  }

  /** Sends a mid-run restart to the recap archive (every attempt shows up in the replay). */
  private archiveAbandoned(): void {
    const ghost = this.session.abandonedGhost();
    if (!ghost) return;
    api.abort({ day: this.session.track.day, ghost }).catch(() => {
      /* archive is best-effort */
    });
  }

  retry(): void {
    const { overlay } = this.store.get();
    if (overlay === 'garage' || overlay === 'paddock') return;
    this.archiveAbandoned();
    this.session.reset(true);
    this.store.set({ overlay: 'none', split: null });
  }

  setOverlay(overlay: Overlay): void {
    releaseAll(this.session.input);
    if (overlay === 'garage' && this.session.phase !== 'grid' && this.session.phase !== 'finished') {
      this.archiveAbandoned();
      this.session.reset(true);
    }
    if (overlay === 'board') void this.refreshBoard();
    this.store.set({ overlay });
  }

  /** Live preview while editing; persisted with saveLivery(). */
  previewLivery(livery: Livery): void {
    if (livery.chassis !== this.store.get().livery.chassis && this.session.phase === 'grid') {
      this.session.setChassis(livery.chassis);
    }
    this.store.set({ livery });
  }

  async saveLivery(livery: Livery): Promise<boolean> {
    this.previewLivery(livery);
    if (!this.store.get().loggedIn) {
      showToast('Log in to save your car. It still shows on this device for now.');
      return false;
    }
    try {
      await api.livery(livery);
      showToast({ text: 'Livery saved. Your ghost now wears it.', appearance: 'success' });
      return true;
    } catch (error) {
      showToast(error instanceof ApiError ? error.message : 'Could not save livery');
      return false;
    }
  }

  async share(): Promise<void> {
    const s = this.store.get();
    if (s.sharing || s.shared) return;
    this.store.set({ sharing: true });
    try {
      const res = await api.share({ day: s.day });
      showToast({ text: res.message, appearance: res.commentPosted || res.flair ? 'success' : 'neutral' });
      this.store.set({ sharing: false, shared: res.commentPosted });
    } catch (error) {
      showToast(error instanceof ApiError ? error.message : 'Could not post your run');
      this.store.set({ sharing: false });
    }
  }

  toggleMute(): void {
    const muted = !this.audio.muted;
    this.audio.setMuted(muted);
    this.store.set({ muted });
  }
}

export const game = new Game();
