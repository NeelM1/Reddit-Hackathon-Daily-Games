/**
 * Procedural sonar synth on the Web Audio API — no audio files.
 *   ping     1100 Hz sine through a resonant bandpass, slight pitch fall, fed into a damped echo loop
 *   tick     sub-10 ms filtered noise blip as each LiDAR dot lands (rate-limited)
 *   shimmer  stacked harmonics with vibrato when a ping reaches the hidden target
 *   lock     mechanical two-stage clack when the pin is locked in
 *   reveal   filtered noise sweep as the lights come on
 *   thud     dull low blip for a tap that lands inside a wall
 * Everything is optional: the game is fully playable muted.
 */
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let echoIn: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;
let muted = false;
let lastTick = 0;

const MUTE_KEY = 'echo:muted';
try {
  muted = localStorage.getItem(MUTE_KEY) === '1';
} catch {
  /* storage blocked */
}

export const isMuted = () => muted;

export const setMuted = (m: boolean) => {
  muted = m;
  try {
    localStorage.setItem(MUTE_KEY, m ? '1' : '0');
  } catch {
    /* ignore */
  }
  if (master && ctx) master.gain.setTargetAtTime(m ? 0 : 0.8, ctx.currentTime, 0.02);
};

/** Must be called from a user gesture before the first sound. */
export const unlockAudio = () => {
  if (ctx) {
    if (ctx.state === 'suspended') void ctx.resume();
    return;
  }
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.8;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14;
  comp.ratio.value = 4;
  master.connect(comp).connect(ctx.destination);

  // Echo loop: delay -> lowpass -> feedback gain -> delay, tapped to master.
  echoIn = ctx.createGain();
  const delay = ctx.createDelay(1);
  delay.delayTime.value = 0.19;
  const damp = ctx.createBiquadFilter();
  damp.type = 'lowpass';
  damp.frequency.value = 2400;
  const fb = ctx.createGain();
  fb.gain.value = 0.38;
  const wet = ctx.createGain();
  wet.gain.value = 0.42;
  echoIn.connect(delay);
  delay.connect(damp).connect(fb).connect(delay);
  damp.connect(wet).connect(master);

  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
  const ch = noiseBuf.getChannelData(0);
  for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
};

const ready = () => ctx !== null && master !== null && !muted;

const env = (g: GainNode, t: number, peak: number, attack: number, decay: number) => {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
};

export const playPing = () => {
  if (!ready()) return;
  const c = ctx!;
  const t = c.currentTime;
  const osc = c.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(1100, t);
  osc.frequency.exponentialRampToValueAtTime(1062, t + 0.9);
  const bp = c.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 1100;
  bp.Q.value = 18;
  const g = c.createGain();
  env(g, t, 0.9, 0.003, 1.1);
  // A faint low body so it reads as a hull-mounted transducer, not a beep.
  const body = c.createOscillator();
  body.type = 'sine';
  body.frequency.value = 550;
  const bg = c.createGain();
  env(bg, t, 0.12, 0.004, 0.35);
  osc.connect(bp).connect(g);
  g.connect(master!);
  g.connect(echoIn!);
  body.connect(bg).connect(master!);
  osc.start(t);
  osc.stop(t + 1.3);
  body.start(t);
  body.stop(t + 0.5);
};

export const playTick = (distance: number) => {
  if (!ready() || !noiseBuf) return;
  const c = ctx!;
  const now = performance.now();
  if (now - lastTick < 22) return;
  lastTick = now;
  const t = c.currentTime;
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  src.playbackRate.value = 0.8 + Math.random() * 0.5;
  const hp = c.createBiquadFilter();
  hp.type = 'bandpass';
  hp.frequency.value = 3600 + Math.random() * 1800;
  hp.Q.value = 6;
  const g = c.createGain();
  const vol = Math.max(0.05, 0.28 - distance / 2600);
  env(g, t, vol, 0.0008, 0.012);
  src.connect(hp).connect(g).connect(master!);
  src.start(t, Math.random() * 0.4, 0.03);
};

export const playShimmer = () => {
  if (!ready()) return;
  const c = ctx!;
  const t = c.currentTime;
  const out = c.createGain();
  env(out, t, 0.5, 0.06, 1.4);
  out.connect(master!);
  out.connect(echoIn!);
  const lfo = c.createOscillator();
  lfo.frequency.value = 6.5;
  const lfoG = c.createGain();
  lfoG.gain.value = 7;
  lfo.connect(lfoG);
  [1320, 1980, 2640, 3300].forEach((f, k) => {
    const o = c.createOscillator();
    o.type = 'sine';
    o.frequency.value = f;
    lfoG.connect(o.frequency);
    const g = c.createGain();
    g.gain.value = 0.32 / (k + 1);
    o.connect(g).connect(out);
    o.start(t + k * 0.035);
    o.stop(t + 1.6);
  });
  lfo.start(t);
  lfo.stop(t + 1.6);
};

export const playLock = () => {
  if (!ready() || !noiseBuf) return;
  const c = ctx!;
  const t = c.currentTime;
  const clack = (at: number, freq: number, vol: number) => {
    const src = c.createBufferSource();
    src.buffer = noiseBuf;
    const lp = c.createBiquadFilter();
    lp.type = 'bandpass';
    lp.frequency.value = freq;
    lp.Q.value = 2.5;
    const g = c.createGain();
    env(g, at, vol, 0.001, 0.05);
    src.connect(lp).connect(g).connect(master!);
    src.start(at, 0, 0.08);
  };
  clack(t, 1800, 0.7);
  clack(t + 0.07, 900, 0.9);
  const thunk = c.createOscillator();
  thunk.type = 'square';
  thunk.frequency.setValueAtTime(180, t + 0.07);
  thunk.frequency.exponentialRampToValueAtTime(70, t + 0.2);
  const tl = c.createBiquadFilter();
  tl.type = 'lowpass';
  tl.frequency.value = 600;
  const tg = c.createGain();
  env(tg, t + 0.07, 0.35, 0.002, 0.16);
  thunk.connect(tl).connect(tg).connect(master!);
  thunk.start(t + 0.07);
  thunk.stop(t + 0.3);
  const tone = c.createOscillator();
  tone.type = 'sine';
  tone.frequency.value = 880;
  const og = c.createGain();
  env(og, t + 0.09, 0.22, 0.004, 0.5);
  tone.connect(og).connect(master!);
  og.connect(echoIn!);
  tone.start(t + 0.09);
  tone.stop(t + 0.7);
};

export const playReveal = () => {
  if (!ready() || !noiseBuf) return;
  const c = ctx!;
  const t = c.currentTime;
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;
  const bp = c.createBiquadFilter();
  bp.type = 'bandpass';
  bp.Q.value = 3;
  bp.frequency.setValueAtTime(300, t);
  bp.frequency.exponentialRampToValueAtTime(5000, t + 0.9);
  const g = c.createGain();
  env(g, t, 0.18, 0.25, 0.75);
  src.connect(bp).connect(g).connect(master!);
  src.start(t);
  src.stop(t + 1.1);
};

export const playThud = () => {
  if (!ready()) return;
  const c = ctx!;
  const t = c.currentTime;
  const o = c.createOscillator();
  o.type = 'triangle';
  o.frequency.setValueAtTime(150, t);
  o.frequency.exponentialRampToValueAtTime(90, t + 0.12);
  const g = c.createGain();
  env(g, t, 0.4, 0.002, 0.14);
  o.connect(g).connect(master!);
  o.start(t);
  o.stop(t + 0.2);
};

export const playClick = () => {
  if (!ready() || !noiseBuf) return;
  const c = ctx!;
  const t = c.currentTime;
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  const bp = c.createBiquadFilter();
  bp.type = 'highpass';
  bp.frequency.value = 2500;
  const g = c.createGain();
  env(g, t, 0.25, 0.0005, 0.02);
  src.connect(bp).connect(g).connect(master!);
  src.start(t, 0, 0.03);
};
