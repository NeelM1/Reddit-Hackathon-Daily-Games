/**
 * Tiny synthesized sound kit (no audio files): putter tock, rail knock, bumper boing,
 * blade whack, splash, cup rattle and a little fanfare. Starts on the first user gesture.
 */
export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  muted = false;

  unlock(): void {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    try {
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.55;
      this.master.connect(this.ctx.destination);
    } catch {
      this.ctx = null;
    }
  }

  private now(): number {
    return this.ctx?.currentTime ?? 0;
  }

  private tone(freq: number, dur: number, type: OscillatorType, vol: number, slideTo?: number, delay = 0): void {
    if (!this.ctx || !this.master || this.muted) return;
    const t = this.now() + delay;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private noise(dur: number, vol: number, filterFreq: number, q = 1, delay = 0): void {
    if (!this.ctx || !this.master || this.muted) return;
    const t = this.now() + delay;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = filterFreq;
    f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.value = vol;
    src.connect(f).connect(g).connect(this.master);
    src.start(t);
  }

  putt(power: number): void {
    this.tone(1250 - power * 300, 0.07, 'triangle', 0.35 + power * 0.25);
    this.noise(0.04, 0.25 + power * 0.3, 2400, 2);
  }

  wall(impact: number): void {
    const v = Math.min(1, impact / 8);
    if (v < 0.05) return;
    this.tone(320 + v * 120, 0.09, 'square', 0.08 + v * 0.18, 180);
    this.noise(0.05, 0.15 + v * 0.3, 900, 3);
  }

  bumper(): void {
    this.tone(520, 0.22, 'sine', 0.3, 980);
  }

  blade(): void {
    this.noise(0.12, 0.45, 600, 1.5);
    this.tone(200, 0.12, 'sawtooth', 0.12, 90);
  }

  splash(): void {
    this.noise(0.45, 0.6, 700, 0.6);
    this.noise(0.3, 0.35, 2600, 1, 0.05);
  }

  cup(): void {
    this.tone(700, 0.06, 'triangle', 0.3);
    this.tone(520, 0.06, 'triangle', 0.28, undefined, 0.07);
    this.tone(380, 0.18, 'sine', 0.3, 160, 0.13);
  }

  fanfare(good: boolean): void {
    const notes = good ? [523, 659, 784, 1047] : [523, 659, 784];
    notes.forEach((n, i) => this.tone(n, 0.25, 'triangle', 0.22, undefined, 0.25 + i * 0.11));
  }

  tick(): void {
    this.tone(1800, 0.02, 'square', 0.04);
  }
}
