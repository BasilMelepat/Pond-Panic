// Tiny synthesized sound effects. No audio files, so nothing to cache or download.

let ctx = null;
let muted = false;
try {
  muted = localStorage.getItem('pp-muted') === '1';
} catch {
  /* storage can be blocked */
}

function ac() {
  if (!ctx) {
    try {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) return null;
      ctx = new Ctor();
    } catch {
      return null;
    }
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

export const unlockAudio = () => {
  ac();
};
export const isMuted = () => muted;
export function setMuted(value) {
  muted = value;
  try {
    localStorage.setItem('pp-muted', value ? '1' : '0');
  } catch {
    /* ignore */
  }
}

function tone(c, freq, dur, { type = 'square', vol = 0.07, slide = 0, delay = 0 } = {}) {
  const t0 = c.currentTime + delay;
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
  gain.gain.setValueAtTime(vol, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain).connect(c.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

function noise(c, dur, vol = 0.25) {
  const len = Math.floor(c.sampleRate * dur);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = c.createBufferSource();
  src.buffer = buf;
  const gain = c.createGain();
  gain.gain.value = vol;
  src.connect(gain).connect(c.destination);
  src.start();
}

export function sfx(name) {
  if (muted) return;
  const c = ac();
  if (!c) return;
  switch (name) {
    case 'tick':
      tone(c, 880, 0.06, { vol: 0.05 });
      break;
    case 'pass':
      tone(c, 420, 0.12, { type: 'triangle', slide: 360, vol: 0.09 });
      break;
    case 'whiff':
      tone(c, 260, 0.1, { type: 'sine', slide: -120, vol: 0.05 });
      break;
    case 'boom':
      noise(c, 0.5, 0.3);
      tone(c, 160, 0.4, { type: 'sawtooth', slide: -120, vol: 0.12 });
      break;
    case 'go':
      tone(c, 523, 0.12, { vol: 0.07 });
      tone(c, 784, 0.2, { vol: 0.07, delay: 0.12 });
      break;
    case 'count':
      tone(c, 440, 0.1, { type: 'triangle', vol: 0.07 });
      break;
    case 'round':
      tone(c, 392, 0.14, { type: 'triangle', vol: 0.08 });
      tone(c, 523, 0.18, { type: 'triangle', vol: 0.08, delay: 0.14 });
      break;
    case 'win':
      [523, 659, 784, 1047].forEach((f, i) => tone(c, f, 0.16, { type: 'triangle', vol: 0.08, delay: i * 0.13 }));
      break;
    case 'duck':
      tone(c, 700, 0.07, { type: 'sawtooth', vol: 0.05, slide: -200 });
      tone(c, 640, 0.07, { type: 'sawtooth', vol: 0.05, slide: -200, delay: 0.09 });
      break;
    default:
  }
}
