// Every sound is made in code, so there are no files to license or download: short knocks, wooden notes
// and card flicks played in a small room.
let ctx: AudioContext | undefined; // made on the first click, see ready()
let room: GainNode;
let out: GainNode; // where the sound being started right now goes; sets its volume
let hissing: AudioBuffer;

const gain = (v: number) => { const g = ctx!.createGain(); g.gain.value = v; return g; };
function noise(seconds: number, shape: (x: number) => number) {
  const b = ctx!.createBuffer(1, ctx!.sampleRate * seconds, ctx!.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * shape(i / d.length);
  return b;
}

function open() {
  ctx = new AudioContext();
  room = gain(1);
  const comp = ctx.createDynamicsCompressor();
  const echo = ctx.createConvolver();
  echo.buffer = noise(0.45, (x) => (1 - x) ** 4);
  room.connect(comp);
  room.connect(echo).connect(gain(0.5)).connect(comp);
  comp.connect(gain(0.8)).connect(ctx.destination);
  hissing = noise(1, () => 1);
}

// ---- building blocks: at = seconds from now, v = loudness, to = pitch it slides to ----
function envelope(t: number, v: number, dur: number, attack = 0.003) {
  const g = ctx!.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(v, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  g.connect(out);
  return g;
}
function tone(f: number, at: number, dur: number, v: number, type: OscillatorType = 'sine', to?: number) {
  const t = ctx!.currentTime + at;
  const o = ctx!.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  o.connect(envelope(t, v, dur));
  o.start(t);
  o.stop(t + dur + 0.02);
}
function hiss(f: number, at: number, dur: number, v: number, q = 1, to?: number, attack?: number) {
  const t = ctx!.currentTime + at;
  const s = ctx!.createBufferSource();
  const b = ctx!.createBiquadFilter();
  s.buffer = hissing;
  s.loop = true;
  b.type = 'bandpass';
  b.Q.value = q;
  b.frequency.setValueAtTime(f, t);
  if (to) b.frequency.exponentialRampToValueAtTime(to, t + dur);
  s.connect(b).connect(envelope(t, v, dur, attack));
  s.start(t, Math.random() * 0.5);
  s.stop(t + dur + 0.02);
}
const die = (at: number, v: number, pitch = 1150) => {
  const f = pitch * (0.9 + Math.random() * 0.2);
  hiss(4600, at, 0.016, v * 1.5); tone(f, at, 0.045, v * 0.5); tone(f * 2.41, at, 0.025, v * 0.25); tone(185, at, 0.07, v * 0.45, 'sine', 120);
};
const hammer = (at: number, v = 0.7, f = 330) => {
  hiss(2200, at, 0.03, v * 1.3, 0.9); tone(f, at, 0.11, v * 0.8, 'sine', f * 0.82); tone(f * 2.7, at, 0.05, v * 0.3); tone(95, at, 0.1, v * 0.6, 'sine', 60);
};
const note = (f: number, at: number, v = 0.4) => { tone(f, at, 0.6, v); tone(f * 3.93, at, 0.1, v * 0.3); hiss(2600, at, 0.012, v * 0.5); };
const flick = (at: number, v = 0.6) => hiss(5200, at, 0.09, v, 0.7, 1900, 0.012);
const coin = (at: number, f: number, v = 0.12) => [1, 1.51, 2.12, 2.74].forEach((m, i) => tone(f * m, at, 0.3 - i * 0.05, v / (i + 1)));

// ---- the sounds ----
const SOUNDS = {
  roll: () => {
    [0, 0.06, 0.11, 0.17, 0.22].forEach((t) => die(t, 0.22, 1500));
    die(0.66, 0.85, 980); die(0.75, 0.75, 1120);
    [[0.84, 0.4], [0.9, 0.26], [0.95, 0.16], [0.985, 0.1]].forEach(([t, v]) => die(t, v, 1250));
  },
  gain: (n = 0) => { flick(0, 0.3); note([523, 587, 659, 784, 880][n % 5], 0.03, 0.4); },
  road: () => { hammer(0, 0.7, 360); hammer(0.15, 0.6, 400); },
  village: () => { hammer(0.2, 0.9, 250); hammer(0.38, 0.5, 390); note(392, 0.5, 0.32); note(587, 0.6, 0.32); },
  town: () => { hammer(0, 0.9, 210); hammer(0.13, 0.7, 260); [392, 494, 587, 784].forEach((f, i) => note(f, 0.26 + i * 0.09, 0.34)); note(1175, 0.66, 0.14); },
  reveal: () => { hiss(500, 0, 0.32, 0.5, 0.7, 2600, 0.16); note(587, 0.2, 0.26); note(880, 0.3, 0.26); },
  trade: () => [[0, 2093], [0.08, 2637], [0.19, 2349], [0.25, 2794]].forEach(([t, f]) => coin(t, f)),
  buy: () => { flick(0, 0.6); flick(0.42, 0.5); note(659, 0.5, 0.32); },
  play: () => { for (let i = 0; i < 6; i++) flick(i * 0.035, 0.22 + i * 0.05); [440, 554, 659].forEach((f, i) => note(f, 0.3 + i * 0.05, 0.28)); },
  bandit: () => { [165, 175, 165, 185].forEach((f, i) => { tone(f, i * 0.13, 0.16, 0.55, 'triangle'); hiss(900, i * 0.13, 0.02, 0.3); }); hammer(0.56, 0.8, 140); },
  steal: () => { hiss(700, 0, 0.26, 0.9, 0.8, 4200, 0.12); tone(880, 0.2, 0.16, 0.2, 'triangle', 440); },
  discard: () => [0, 0.09, 0.18].forEach((t) => flick(t, 0.55)),
  award: () => [523, 659, 784, 1047].forEach((f, i) => note(f, i * 0.08, 0.32)),
  react: () => { tone(480, 0, 0.08, 0.26, 'sine', 760); tone(700, 0.09, 0.1, 0.2, 'sine', 1040); },
  turn: () => { note(659, 0, 0.4); note(988, 0.14, 0.38); tone(1976, 0.14, 0.7, 0.04); },
  win: () => {
    [523, 523, 523, 698, 880, 784, 880, 1047].forEach((f, i) => note(f, [0, 0.14, 0.28, 0.42, 0.7, 0.98, 1.12, 1.26][i], 0.42));
    [262, 349, 440, 523, 698].forEach((f) => tone(f, 1.26, 1.6, 0.13, 'triangle'));
    [1568, 2093].forEach((f, i) => coin(1.4 + i * 0.12, f, 0.08));
  },
};
export type Sound = keyof typeof SOUNDS;

const KEY = 'hexsettlers.muted';
export const isMuted = () => localStorage.getItem(KEY) === '1';
export const setMuted = (m: boolean) => localStorage.setItem(KEY, m ? '1' : '0');

/** Browsers only allow sound after a click, so the first click anywhere gets it ready. */
const ready = () => {
  try {
    if (!ctx) open();
    if (ctx!.state !== 'running') void ctx!.resume();
  } catch { /* no audio on this device */ }
};
document.addEventListener('click', ready, true);

/** In a background tab only your turn and the end of the game make a sound. */
export function play(sound: Sound, volume = 1, n?: number) {
  if (isMuted() || ctx?.state !== 'running' || (document.hidden && sound !== 'turn' && sound !== 'win')) return;
  out = gain(volume);
  out.connect(room);
  SOUNDS[sound](n);
}
