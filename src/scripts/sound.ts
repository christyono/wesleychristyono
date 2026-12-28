/** Plucked strings, made in the browser with a short noise loop that decays (Karplus-Strong). */
const OPEN = [196, 293.66, 440, 659.25]; // G3 D4 A4 E5
const STEPS = [0, 2, 7]; // semitones above the open string for each hand position

let ctx: AudioContext | null = null;
let out: AudioNode | null = null;
const cache = new Map<string, AudioBuffer>();

function start(): AudioContext {
  if (ctx) return ctx;
  ctx = new AudioContext();
  const gain = ctx.createGain();
  gain.gain.value = 0.5;
  // Rough body resonances of a violin, so it sounds like wood and not wire.
  let node: AudioNode = gain;
  for (const [f, q, g] of [
    [280, 3, 6],
    [460, 4, 5],
    [2400, 1.2, 3],
  ]) {
    const eq = ctx.createBiquadFilter();
    eq.type = 'peaking';
    eq.frequency.value = f;
    eq.Q.value = q;
    eq.gain.value = g;
    node.connect(eq);
    node = eq;
  }
  const limit = ctx.createDynamicsCompressor();
  node.connect(limit).connect(ctx.destination);
  out = gain;
  return ctx;
}

function note(ac: AudioContext, string: number, zone: number): AudioBuffer {
  const key = `${string}.${zone}`;
  const had = cache.get(key);
  if (had) return had;
  const rate = ac.sampleRate;
  const freq = OPEN[string] * 2 ** (STEPS[zone] / 12);
  const len = Math.floor(rate * 2.4);
  const buf = ac.createBuffer(1, len, rate);
  const d = buf.getChannelData(0);
  const period = rate / freq - 0.5;
  const n = Math.floor(period);
  const frac = period - n;
  let prev = 0;
  for (let i = 0; i <= n; i++) {
    prev = prev * 0.45 + (Math.random() * 2 - 1) * 0.55;
    d[i] = prev;
  }
  const keep = 0.9965 - string * 0.0008;
  for (let i = n + 2; i < len; i++) {
    const a = d[i - n] * (1 - frac) + d[i - n - 1] * frac;
    const b = d[i - n - 1] * (1 - frac) + d[i - n - 2] * frac;
    d[i] = keep * 0.5 * (a + b);
  }
  const tail = Math.floor(rate * 0.3);
  for (let i = 0; i < tail; i++) d[len - 1 - i] *= i / tail;
  cache.set(key, buf);
  return buf;
}

export function pluck(string: number, zone: number, loud = 1) {
  const ac = start();
  if (ac.state === 'suspended') void ac.resume();
  const src = ac.createBufferSource();
  const g = ac.createGain();
  g.gain.value = loud;
  src.buffer = note(ac, string, zone);
  src.connect(g).connect(out!);
  src.start();
}
