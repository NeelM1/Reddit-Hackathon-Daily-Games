/**
 * Procedural mechanical-safe sounds, Web Audio only (no files). Every sound is built from three
 * ingredients: a band-passed noise transient (the strike), a short sine/triangle body (the mass)
 * and a couple of inharmonic partials (the ring of steel).
 */
const MUTE_KEY = 'tumbler:muted';

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noise: AudioBuffer | null = null;
let muted = (() => {
  try {
    return localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
})();

const ensure = (): AudioContext | null => {
  if (muted) return null;
  if (!ctx) {
    try {
      ctx = new AudioContext();
    } catch {
      return null;
    }
    master = ctx.createGain();
    master.gain.value = 0.8;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    master.connect(comp).connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
};

/** Call from any user gesture so the first real sound isn't swallowed. */
export const unlockAudio = () => void ensure();

export const isMuted = () => muted;
export const setMuted = (m: boolean) => {
  muted = m;
  try {
    localStorage.setItem(MUTE_KEY, m ? '1' : '0');
  } catch {
    /* ignore */
  }
  if (m && ctx) void ctx.suspend();
  if (!m) ensure();
};

const env = (c: AudioContext, t: number, peak: number, attack: number, decay: number): GainNode => {
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  g.connect(master!);
  return g;
};

const burst = (c: AudioContext, t: number, o: { freq: number; q: number; gain: number; decay: number; type?: BiquadFilterType }) => {
  const src = c.createBufferSource();
  src.buffer = noise;
  src.playbackRate.value = 0.8 + Math.random() * 0.4;
  const f = c.createBiquadFilter();
  f.type = o.type ?? 'bandpass';
  f.frequency.value = o.freq;
  f.Q.value = o.q;
  src.connect(f).connect(env(c, t, o.gain, 0.001, o.decay));
  src.start(t, Math.random() * 0.5, o.decay + 0.05);
};

const tone = (
  c: AudioContext,
  t: number,
  o: { freq: number; to?: number; gain: number; decay: number; type?: OscillatorType; attack?: number },
) => {
  const osc = c.createOscillator();
  osc.type = o.type ?? 'sine';
  osc.frequency.setValueAtTime(o.freq, t);
  if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + o.decay);
  osc.connect(env(c, t, o.gain, o.attack ?? 0.002, o.decay));
  osc.start(t);
  osc.stop(t + (o.attack ?? 0.002) + o.decay + 0.05);
  return osc;
};

const jitter = (f: number, amt = 0.04) => f * (1 + (Math.random() * 2 - 1) * amt);

/** Ratchet click on every notch; `major` is the deeper resonant clack on multiples of 5. */
export const tick = (major: boolean) => {
  const c = ensure();
  if (!c) return;
  const t = c.currentTime;
  if (!major) {
    burst(c, t, { freq: jitter(3600), q: 7, gain: 0.32, decay: 0.014 });
    tone(c, t, { freq: jitter(5400), gain: 0.035, decay: 0.022 });
    return;
  }
  burst(c, t, { freq: jitter(1700), q: 4, gain: 0.5, decay: 0.03 });
  tone(c, t, { freq: 400, to: 290, gain: 0.22, decay: 0.05 });
  tone(c, t, { freq: jitter(2350, 0.01), gain: 0.045, decay: 0.16 });
  tone(c, t, { freq: jitter(3470, 0.01), gain: 0.03, decay: 0.12 });
};

/** Latch: the slot catches the number. */
export const setPin = () => {
  const c = ensure();
  if (!c) return;
  const t = c.currentTime;
  burst(c, t, { freq: 2600, q: 5, gain: 0.35, decay: 0.02 });
  burst(c, t + 0.028, { freq: 1500, q: 4, gain: 0.4, decay: 0.03 });
  tone(c, t + 0.028, { freq: 180, to: 120, gain: 0.25, decay: 0.07 });
};

export const unsetPin = () => {
  const c = ensure();
  if (!c) return;
  const t = c.currentTime;
  burst(c, t, { freq: 1300, q: 4, gain: 0.3, decay: 0.025 });
  tone(c, t, { freq: 140, to: 200, gain: 0.15, decay: 0.06 });
};

/** Spring-loaded ping when a pin drops onto the shear line. */
export const ping = () => {
  const c = ensure();
  if (!c) return;
  const t = c.currentTime;
  burst(c, t, { freq: 4200, q: 6, gain: 0.3, decay: 0.012 });
  const osc = tone(c, t, { freq: 1980, to: 1880, gain: 0.16, decay: 0.42, type: 'triangle' });
  const lfo = c.createOscillator();
  const depth = c.createGain();
  lfo.frequency.value = 26;
  depth.gain.setValueAtTime(70, t);
  depth.gain.exponentialRampToValueAtTime(1, t + 0.35);
  lfo.connect(depth).connect(osc.frequency);
  lfo.start(t);
  lfo.stop(t + 0.5);
  tone(c, t, { freq: 3960, gain: 0.04, decay: 0.25 });
};

/** Pin rattles but doesn't catch: pitch rises the closer it was. */
export const pinTap = (heat: 'hot' | 'warm' | 'cold') => {
  const c = ensure();
  if (!c) return;
  const t = c.currentTime;
  const f = heat === 'hot' ? 1250 : heat === 'warm' ? 900 : 620;
  burst(c, t, { freq: f * 2, q: 5, gain: 0.25, decay: 0.02 });
  tone(c, t, { freq: f, to: f * 0.85, gain: 0.12, decay: 0.08, type: 'triangle' });
};

/** Dull mechanical thud on a pull that doesn't open. */
export const thud = () => {
  const c = ensure();
  if (!c) return;
  const t = c.currentTime;
  tone(c, t, { freq: 115, to: 46, gain: 0.55, decay: 0.28 });
  burst(c, t, { freq: 420, q: 0.8, gain: 0.35, decay: 0.12, type: 'lowpass' });
  burst(c, t + 0.01, { freq: 1100, q: 3, gain: 0.12, decay: 0.05 });
};

/** Heavy lever: a quick run of ratchet teeth, then the stop. */
export const lever = () => {
  const c = ensure();
  if (!c) return;
  const t = c.currentTime;
  for (let i = 0; i < 6; i++) burst(c, t + i * 0.032, { freq: 2200 + i * 260, q: 6, gain: 0.22, decay: 0.012 });
  burst(c, t + 0.21, { freq: 900, q: 2, gain: 0.45, decay: 0.05 });
  tone(c, t + 0.21, { freq: 160, to: 90, gain: 0.3, decay: 0.12 });
};

/** Vault door: four bolts clunk back, then the seal breaks with a hiss and the hinge groans. */
export const vaultOpen = () => {
  const c = ensure();
  if (!c) return;
  const t = c.currentTime;
  for (let i = 0; i < 4; i++) {
    const s = t + i * 0.13;
    tone(c, s, { freq: 95, to: 58, gain: 0.5, decay: 0.16 });
    burst(c, s, { freq: 850, q: 2.5, gain: 0.4, decay: 0.05 });
    tone(c, s, { freq: jitter(1240, 0.02), gain: 0.05, decay: 0.2 });
  }
  const h = t + 0.62;
  const src = c.createBufferSource();
  src.buffer = noise;
  src.loop = true;
  const bp = c.createBiquadFilter();
  bp.type = 'bandpass';
  bp.Q.value = 0.9;
  bp.frequency.setValueAtTime(6500, h);
  bp.frequency.exponentialRampToValueAtTime(1400, h + 1.3);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, h);
  g.gain.exponentialRampToValueAtTime(0.32, h + 0.08);
  g.gain.exponentialRampToValueAtTime(0.0001, h + 1.4);
  src.connect(bp).connect(g).connect(master!);
  src.start(h);
  src.stop(h + 1.5);
  const groan = c.createOscillator();
  groan.type = 'sawtooth';
  groan.frequency.setValueAtTime(62, h + 0.15);
  groan.frequency.linearRampToValueAtTime(44, h + 1.4);
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 340;
  groan.connect(lp).connect(env(c, h + 0.15, 0.09, 0.25, 1.1));
  groan.start(h + 0.15);
  groan.stop(h + 1.6);
};
