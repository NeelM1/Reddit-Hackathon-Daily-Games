/** Tiny Web Audio kit: card taps, marker squeaks, the declare buzzer. No files. */
const MUTE_KEY = 'tally:muted';

let ctx: AudioContext | null = null;
let muted = (() => {
  try {
    return localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
})();

const ensure = (): AudioContext | null => {
  if (muted) return null;
  try {
    ctx ??= new AudioContext();
  } catch {
    return null;
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
};

const tone = (freq: number, dur: number, type: OscillatorType = 'triangle', gain = 0.18, delay = 0, slide?: number) => {
  const c = ensure();
  if (!c) return;
  const t = c.currentTime + delay;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(c.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
};

const noise = (dur: number, freq: number, gain = 0.12, delay = 0) => {
  const c = ensure();
  if (!c) return;
  const t = c.currentTime + delay;
  const buf = c.createBuffer(1, Math.ceil(c.sampleRate * dur), c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  const s = c.createBufferSource();
  s.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = freq;
  f.Q.value = 1.4;
  const g = c.createGain();
  g.gain.value = gain;
  s.connect(f).connect(g).connect(c.destination);
  s.start(t);
};

export const sfx = {
  tap: () => noise(0.04, 2200, 0.18),
  op: () => tone(520, 0.07, 'square', 0.05),
  write: () => {
    noise(0.12, 3800, 0.08);
    noise(0.1, 3200, 0.06, 0.13);
  },
  nope: () => tone(160, 0.18, 'sawtooth', 0.07, 0, 120),
  undo: () => tone(420, 0.08, 'triangle', 0.1, 0, 300),
  tick: () => tone(1500, 0.02, 'square', 0.03),
  land: () => tone(880, 0.12, 'sine', 0.12),
  exact: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.25, 'triangle', 0.16, i * 0.09)),
  buzzer: () => {
    tone(196, 0.45, 'sawtooth', 0.09);
    tone(247, 0.45, 'square', 0.04);
  },
};

export const isMuted = () => muted;
export const setMuted = (m: boolean) => {
  muted = m;
  try {
    localStorage.setItem(MUTE_KEY, m ? '1' : '0');
  } catch {
    /* ignore */
  }
};
