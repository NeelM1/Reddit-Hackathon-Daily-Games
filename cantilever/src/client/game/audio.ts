/**
 * Procedural sound: wooden clacks, stone thuds, brass clinks, clay tocks, the load-test tick and
 * the lock-in chord. Web Audio only, no files. Everything is optional: muted or unsupported
 * browsers just stay silent.
 */
import type { MaterialId } from '../../shared/shapes';

const MUTE_KEY = 'cantilever:muted';

class Sfx {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private last: Record<string, number> = {};
  muted = false;

  constructor() {
    try {
      this.muted = localStorage.getItem(MUTE_KEY) === '1';
    } catch {
      /* storage blocked */
    }
  }

  /** Call from a user gesture. */
  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    try {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 4;
      this.out = this.ctx.createGain();
      this.out.gain.value = this.muted ? 0 : 0.8;
      this.out.connect(comp).connect(this.ctx.destination);
      const len = this.ctx.sampleRate * 0.5;
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    } catch {
      this.ctx = null;
    }
  }

  setMuted(m: boolean): void {
    this.muted = m;
    try {
      localStorage.setItem(MUTE_KEY, m ? '1' : '0');
    } catch {
      /* ignore */
    }
    if (this.out && this.ctx) this.out.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.02);
  }

  private ready(): AudioContext | null {
    if (!this.ctx || !this.out || this.muted) return null;
    return this.ctx;
  }

  private throttle(key: string, ms: number): boolean {
    const now = performance.now();
    if (now - (this.last[key] ?? 0) < ms) return false;
    this.last[key] = now;
    return true;
  }

  private burst(t: number, dur: number, gain: number, filter: BiquadFilterType, freq: number, q: number): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = filter;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.out!);
    src.start(t, Math.random() * 0.3);
    src.stop(t + dur + 0.02);
  }

  private tone(t: number, freq: number, dur: number, gain: number, type: OscillatorType = 'sine', attack = 0.002, bend = 1): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (bend !== 1) o.frequency.exponentialRampToValueAtTime(freq * bend, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.out!);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  /** A block hits something. Louder and lower with speed. */
  impact(mats: MaterialId[], speed: number): void {
    const ctx = this.ready();
    if (!ctx) return;
    const m: MaterialId = mats.includes('brass') ? 'brass' : mats.includes('slate') ? 'slate' : mats.includes('terra') ? 'terra' : 'oak';
    if (!this.throttle(m, 45)) return;
    const v = Math.min(1, speed / 9);
    const t = ctx.currentTime;
    const jit = 0.94 + Math.random() * 0.12;
    if (m === 'oak') {
      // hollow wood block: two resonant bands on a click
      this.burst(t, 0.07, 0.5 * v + 0.08, 'bandpass', 620 * jit, 9);
      this.burst(t, 0.045, 0.35 * v + 0.05, 'bandpass', 1480 * jit, 12);
      this.tone(t, 300 * jit, 0.08, 0.18 * v + 0.04, 'triangle', 0.001, 0.85);
    } else if (m === 'slate') {
      this.burst(t, 0.16, 0.7 * v + 0.1, 'lowpass', 260 * jit, 1.2);
      this.tone(t, 95 * jit, 0.2, 0.45 * v + 0.08, 'sine', 0.002, 0.6);
      this.burst(t, 0.04, 0.2 * v, 'bandpass', 900, 3);
    } else if (m === 'brass') {
      const base = 1180 * jit;
      for (const [r, g, d] of [
        [1, 0.16, 0.5],
        [2.76, 0.08, 0.32],
        [5.4, 0.05, 0.2],
        [8.93, 0.025, 0.12],
      ] as const)
        this.tone(t, base * r, d * (0.6 + v * 0.6), g * (0.4 + v), 'sine', 0.001);
      this.burst(t, 0.03, 0.25 * v, 'highpass', 3000, 1);
    } else {
      // terracotta: dry clay tock
      this.burst(t, 0.06, 0.45 * v + 0.07, 'bandpass', 900 * jit, 3.5);
      this.tone(t, 420 * jit, 0.06, 0.16 * v + 0.03, 'triangle', 0.001, 0.75);
    }
  }

  rotate(): void {
    const ctx = this.ready();
    if (!ctx || !this.throttle('rot', 40)) return;
    const t = ctx.currentTime;
    this.burst(t, 0.025, 0.12, 'bandpass', 2600, 6);
  }

  drop(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    this.burst(t, 0.12, 0.06, 'bandpass', 700, 0.8);
  }

  /** Load-test tick; `p` 0..1 raises pitch and level. */
  tick(p: number): void {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    this.tone(t, 1300 + p * 900, 0.035, 0.08 + p * 0.1, 'square', 0.001);
    this.tone(t, 110 + p * 70, 0.12, 0.12 + p * 0.18, 'sine', 0.003, 0.8);
  }

  /** Warm major-seventh chord with a soft attack. */
  lockIn(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    const notes = [261.63, 329.63, 392.0, 493.88, 523.25];
    notes.forEach((f, i) => {
      this.tone(t + i * 0.035, f, 2.2, 0.11, 'triangle', 0.03);
      this.tone(t + i * 0.035, f * 2.003, 1.4, 0.025, 'sine', 0.02);
    });
    this.tone(t, 130.81, 2.4, 0.12, 'sine', 0.04);
  }

  collapse(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    this.tone(t, 160, 0.6, 0.3, 'sine', 0.005, 0.4);
    this.burst(t, 0.5, 0.25, 'lowpass', 400, 0.8);
    this.tone(t + 0.12, 220, 0.4, 0.08, 'triangle', 0.005, 0.7);
  }

  click(): void {
    const ctx = this.ready();
    if (!ctx || !this.throttle('click', 30)) return;
    this.burst(ctx.currentTime, 0.03, 0.1, 'bandpass', 1800, 4);
  }
}

export const sfx = new Sfx();
