/** Tiny synthesized desk sounds (no audio files): paper, stamp, click, lamp, buzz. */
let ctx: AudioContext | null = null;
let muted = (() => {
  try {
    return localStorage.getItem('forgery:mute') === '1';
  } catch {
    return false;
  }
})();

export const isMuted = () => muted;
export function setMuted(m: boolean) {
  muted = m;
  try {
    localStorage.setItem('forgery:mute', m ? '1' : '0');
  } catch {
    /* ignore */
  }
}

function ac() {
  if (muted) return null;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function noise(a: AudioContext, dur: number) {
  const b = a.createBuffer(1, Math.floor(a.sampleRate * dur), a.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const s = a.createBufferSource();
  s.buffer = b;
  return s;
}

function env(a: AudioContext, peak: number, attack: number, decay: number) {
  const g = a.createGain();
  const t = a.currentTime;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  g.connect(a.destination);
  return g;
}

export const sfx = {
  paper() {
    const a = ac();
    if (!a) return;
    const n = noise(a, 0.35);
    const f = a.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(1800, a.currentTime);
    f.frequency.exponentialRampToValueAtTime(600, a.currentTime + 0.3);
    n.connect(f).connect(env(a, 0.18, 0.04, 0.3));
    n.start();
  },
  stamp() {
    const a = ac();
    if (!a) return;
    const o = a.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(140, a.currentTime);
    o.frequency.exponentialRampToValueAtTime(45, a.currentTime + 0.18);
    o.connect(env(a, 0.9, 0.005, 0.25));
    o.start();
    o.stop(a.currentTime + 0.3);
    const n = noise(a, 0.08);
    const f = a.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 900;
    n.connect(f).connect(env(a, 0.5, 0.002, 0.07));
    n.start();
  },
  click() {
    const a = ac();
    if (!a) return;
    const o = a.createOscillator();
    o.type = 'square';
    o.frequency.value = 1400;
    o.connect(env(a, 0.06, 0.001, 0.03));
    o.start();
    o.stop(a.currentTime + 0.05);
  },
  lamp(on: boolean) {
    const a = ac();
    if (!a) return;
    const o = a.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(on ? 90 : 120, a.currentTime);
    o.frequency.linearRampToValueAtTime(on ? 120 : 70, a.currentTime + 0.18);
    const f = a.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 500;
    o.connect(f).connect(env(a, 0.12, 0.01, 0.2));
    o.start();
    o.stop(a.currentTime + 0.25);
  },
  good() {
    const a = ac();
    if (!a) return;
    [660, 990].forEach((hz, i) => {
      const o = a.createOscillator();
      o.type = 'triangle';
      o.frequency.value = hz;
      const g = a.createGain();
      const t = a.currentTime + i * 0.09;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.15, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      o.connect(g).connect(a.destination);
      o.start(t);
      o.stop(t + 0.25);
    });
  },
  bad() {
    const a = ac();
    if (!a) return;
    const o = a.createOscillator();
    o.type = 'square';
    o.frequency.value = 110;
    const f = a.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 700;
    o.connect(f).connect(env(a, 0.12, 0.005, 0.28));
    o.start();
    o.stop(a.currentTime + 0.32);
  },
};
