/**
 * Procedural sound: wooden pawn clacks, a low thrum on clashes, marimba chimes on satisfied
 * guests, and a warm chord when the room is settled. No audio files.
 */
type Ctx = AudioContext;

let ctx: Ctx | null = null;
let master: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;
let muted = false;

try {
  muted = localStorage.getItem('sc-muted') === '1';
} catch {
  muted = false;
}

export const isMuted = () => muted;

export const setMuted = (m: boolean) => {
  muted = m;
  try {
    localStorage.setItem('sc-muted', m ? '1' : '0');
  } catch {
    /* storage blocked */
  }
  if (master && ctx) master.gain.setTargetAtTime(m ? 0 : 0.8, ctx.currentTime, 0.02);
};

/** Must run inside a user gesture (the PLAY tap). */
export const unlockAudio = () => {
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.8;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 3;
    master.connect(comp).connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.25, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3);
  }
  if (ctx.state === 'suspended') void ctx.resume();
};

const ready = (): [Ctx, GainNode] | null => (ctx && master && !muted ? [ctx, master] : null);

const env = (g: GainNode, t: number, peak: number, attack: number, decay: number) => {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
};

/** A wooden pawn knocking the board: filtered noise transient + a short hollow body tone. */
export const clack = (pitch = 1, when = 0) => {
  const r = ready();
  if (!r || !noiseBuf) return;
  const [c, out] = r;
  const t = c.currentTime + when;
  const n = c.createBufferSource();
  n.buffer = noiseBuf;
  const bp = c.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 2200 * pitch;
  bp.Q.value = 3.5;
  const ng = c.createGain();
  env(ng, t, 0.55, 0.002, 0.05);
  n.connect(bp).connect(ng).connect(out);
  n.start(t);
  n.stop(t + 0.12);

  const o = c.createOscillator();
  o.type = 'triangle';
  o.frequency.setValueAtTime(420 * pitch, t);
  o.frequency.exponentialRampToValueAtTime(260 * pitch, t + 0.06);
  const og = c.createGain();
  env(og, t, 0.35, 0.002, 0.08);
  o.connect(og).connect(out);
  o.start(t);
  o.stop(t + 0.12);
};

export const pickUp = () => clack(1.25);
export const swapClack = () => {
  clack(1.0);
  clack(0.86, 0.075);
};

/** Low, soft thrum: two detuned sines with a slow tremolo. */
export const thrum = () => {
  const r = ready();
  if (!r) return;
  const [c, out] = r;
  const t = c.currentTime + 0.05;
  const g = c.createGain();
  env(g, t, 0.32, 0.04, 0.45);
  const lfo = c.createOscillator();
  lfo.frequency.value = 9;
  const lfoGain = c.createGain();
  lfoGain.gain.value = 0.12;
  lfo.connect(lfoGain).connect(g.gain);
  for (const [f, type] of [
    [73, 'sine'],
    [110.5, 'triangle'],
  ] as const) {
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f * 1.04, t);
    o.frequency.exponentialRampToValueAtTime(f, t + 0.25);
    o.connect(g);
    o.start(t);
    o.stop(t + 0.55);
  }
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 500;
  g.connect(lp).connect(out);
  lfo.start(t);
  lfo.stop(t + 0.55);
};

const PENTA = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
const noteHz = (semi: number) => 392 * Math.pow(2, semi / 12);

/** Marimba: sine fundamental + quickly-decaying 4x partial, rosewood-ish. */
export const marimba = (step: number, when = 0, gain = 0.4) => {
  const r = ready();
  if (!r) return;
  const [c, out] = r;
  const t = c.currentTime + when;
  const f = noteHz(PENTA[Math.max(0, Math.min(PENTA.length - 1, step))]!);
  const g = c.createGain();
  env(g, t, gain, 0.004, 0.7);
  const o1 = c.createOscillator();
  o1.type = 'sine';
  o1.frequency.value = f;
  o1.connect(g);
  const g2 = c.createGain();
  env(g2, t, gain * 0.35, 0.002, 0.12);
  const o2 = c.createOscillator();
  o2.type = 'sine';
  o2.frequency.value = f * 3.98;
  o2.connect(g2).connect(out);
  g.connect(out);
  o1.start(t);
  o2.start(t);
  o1.stop(t + 0.8);
  o2.stop(t + 0.2);
};

export const tick = () => marimba(0, 0, 0.12);

/** Bright celebratory chord: marimba arpeggio up, then a soft sustained triad. */
export const celebrate = () => {
  const r = ready();
  if (!r) return;
  const [c, out] = r;
  [0, 2, 3, 5, 7, 8].forEach((s, i) => marimba(s, i * 0.07, 0.35));
  const t = c.currentTime + 0.42;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.16, t + 0.08);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 1.8);
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 2400;
  g.connect(lp).connect(out);
  for (const semi of [0, 4, 7, 12]) {
    const o = c.createOscillator();
    o.type = 'triangle';
    o.frequency.value = noteHz(semi) / 2;
    o.connect(g);
    o.start(t);
    o.stop(t + 1.9);
  }
};
