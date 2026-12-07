/**
 * Car audio built from open-source samples (served from /public/sounds):
 *   engine.mp3, tire-brake.mp3, crash.mp3 — CC0, from pmndrs/racing-game (MIT, CC0 assets)
 *   checkpoint / finish / new-pb / ui-click / toggle / invalid — Kenney "Interface Sounds" (CC0)
 *
 * The engine is one looping sample re-pitched by RPM and gear (the classic arcade-racer trick);
 * the skid loop fades with slip angle and doubles as the handbrake squeal. Audio only starts
 * after a user gesture, mutes while the tab is hidden, and the mute choice is remembered.
 */
const MUTE_KEY = 'downshift:muted';

type Cue = 'checkpoint' | 'finish' | 'new-pb' | 'ui-click' | 'toggle' | 'invalid';
const FILES = ['engine', 'tire-brake', 'crash', 'checkpoint', 'finish', 'new-pb', 'ui-click', 'toggle', 'invalid'] as const;
type SampleName = (typeof FILES)[number];

const readMuted = (): boolean => {
  try {
    return window.localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
};

type Loop = { src: AudioBufferSourceNode; gain: GainNode };

export class CarAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private buffers = new Map<SampleName, AudioBuffer>();
  private engine: Loop | null = null;
  private churn: { gain: GainNode; filter: BiquadFilterNode } | null = null;
  private noise: AudioBuffer | null = null;
  private skid: Loop | null = null;
  private lastCrash = 0;
  muted = readMuted();
  private hidden = false;

  constructor() {
    document.addEventListener('visibilitychange', () => {
      this.hidden = document.visibilityState === 'hidden';
      this.applyMaster();
    });
  }

  /** Must be called from a user gesture. */
  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const Ctor = window.AudioContext;
    if (!Ctor) return;
    const ctx = new Ctor();
    this.ctx = ctx;
    const master = ctx.createGain();
    master.connect(ctx.destination);
    this.master = master;
    this.applyMaster();
    void this.loadAll(ctx);
  }

  private async loadAll(ctx: AudioContext): Promise<void> {
    await Promise.all(
      FILES.map(async (name) => {
        try {
          const res = await fetch(`/sounds/${name}.mp3`);
          const buf = await ctx.decodeAudioData(await res.arrayBuffer());
          this.buffers.set(name, buf);
        } catch (error) {
          console.warn(`[audio] ${name} failed`, error);
        }
      })
    );
    this.engine = this.startLoop('engine');
    this.skid = this.startLoop('tire-brake');
    this.startChurn(ctx);
  }

  /** Filtered noise: the rumble of water around the wheels while wading. */
  private startChurn(ctx: AudioContext): void {
    if (!this.master) return;
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noise = buf;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 600;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(filter).connect(gain).connect(this.master);
    src.start();
    this.churn = { gain, filter };
  }

  /** A whoosh of white noise when the car hits water/lava. */
  splash(speed: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.noise) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 900;
    f.Q.value = 0.7;
    const g = ctx.createGain();
    const v = Math.min(0.9, 0.25 + speed / 40);
    g.gain.setValueAtTime(v, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.7);
    src.connect(f).connect(g).connect(this.master);
    src.start();
    src.stop(ctx.currentTime + 0.75);
  }

  private startLoop(name: SampleName): Loop | null {
    const ctx = this.ctx;
    const buf = this.buffers.get(name);
    if (!ctx || !buf || !this.master) return null;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(gain).connect(this.master);
    src.start();
    return { src, gain };
  }

  private oneShot(name: SampleName, volume: number, rate = 1): void {
    const ctx = this.ctx;
    const buf = this.buffers.get(name);
    if (!ctx || !buf || !this.master) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const gain = ctx.createGain();
    gain.gain.value = volume;
    src.connect(gain).connect(this.master);
    src.start();
  }

  private applyMaster(): void {
    if (!this.master || !this.ctx) return;
    const target = this.muted || this.hidden ? 0 : 0.6;
    this.master.gain.setTargetAtTime(target, this.ctx.currentTime, 0.05);
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    try {
      window.localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
    } catch {
      /* storage unavailable: preference lasts for this session only */
    }
    this.applyMaster();
  }

  /** Called every frame while driving. */
  update(rpm: number, gear: number, throttle: boolean, speed: number, slip: number, drifting: boolean, handbrake: boolean, waterDepth = 0, airborne = false): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    if (this.churn) {
      this.churn.gain.gain.setTargetAtTime(waterDepth > 0.05 ? Math.min(0.5, 0.12 + speed / 50) : 0, t, 0.08);
      this.churn.filter.frequency.setTargetAtTime(300 + speed * 25, t, 0.1);
    }
    // wheels off the ground: the engine revs freely and the tyres go quiet
    if (airborne) rpm = Math.min(1, rpm + 0.25);
    if (this.engine) {
      // each gear restarts the sweep a little higher, so shifts are audible
      const rate = 0.55 + rpm * 1.05 + gear * 0.06;
      this.engine.src.playbackRate.setTargetAtTime(rate, t, 0.05);
      this.engine.gain.gain.setTargetAtTime(0.32 + (throttle ? 0.22 : 0) + Math.min(0.15, speed / 300), t, 0.08);
    }
    if (this.skid) {
      const sliding = (drifting || handbrake) && speed > 5 && !airborne && waterDepth < 0.05;
      const amount = sliding ? Math.min(0.75, 0.25 + Math.abs(slip) * 0.9 + (handbrake ? 0.15 : 0)) : 0;
      this.skid.gain.gain.setTargetAtTime(amount, t, 0.06);
      this.skid.src.playbackRate.setTargetAtTime(0.9 + Math.min(0.3, speed / 120), t, 0.1);
    }
  }

  idle(): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (this.engine) {
      this.engine.src.playbackRate.setTargetAtTime(0.55, t, 0.1);
      this.engine.gain.gain.setTargetAtTime(0.22, t, 0.1);
    }
    if (this.skid) this.skid.gain.gain.setTargetAtTime(0, t, 0.05);
    if (this.churn) this.churn.gain.gain.setTargetAtTime(0, t, 0.05);
  }

  impact(strength: number): void {
    const now = performance.now();
    if (now - this.lastCrash < 180) return;
    this.lastCrash = now;
    this.oneShot('crash', Math.min(0.9, strength / 20), 0.9 + Math.random() * 0.2);
  }

  cue(name: Cue): void {
    this.oneShot(name, name === 'ui-click' || name === 'toggle' ? 0.35 : 0.6);
  }
}
