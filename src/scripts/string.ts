/**
 * A plucked violin string and a violin body, worked out sample by sample.
 *
 * The string is a delay loop (extended Karplus-Strong). It starts in the shape
 * a finger pulls it into, and each trip round the loop loses a little energy,
 * high notes fastest. The body is a set of wood and air resonances. No browser
 * audio in here, so tools/tuning.ts can check it.
 */

export const A4 = 442;
/** Tuned the way a violinist does it: from A, in pure fifths. G3 D4 A4 E5. */
export const OPEN = [(A4 * 4) / 9, (A4 * 2) / 3, A4, (A4 * 3) / 2];
/** Three hand positions: open, a whole tone up, a fifth up. Also pure intervals. */
export const STOPS = [1, 9 / 8, 3 / 2];

const TAU = Math.PI * 2;

/** Seconds for each open string to fade by 60 dB, at its own pitch and at 3 kHz. */
const RING = [
  [1.9, 0.36],
  [1.6, 0.34],
  [1.3, 0.32],
  [1.0, 0.3],
];

interface Loop {
  line: Float32Array;
  at: number;
  gain: number;
  damp: number;
  low: number;
  tune: number; // all-pass that sets the exact pitch
  tx: number;
  ty: number;
  stiff: number; // all-pass that nudges high overtones sharp, as a stiff string does
  sx: number;
  sy: number;
}

const onePole = (s: number, w: number) => (1 - s) / Math.hypot(1 - s * Math.cos(w), s * Math.sin(w));
const onePoleDelay = (s: number, w: number) => Math.atan2(s * Math.sin(w), 1 - s * Math.cos(w)) / w;
/** Phase delay, in samples, of the all-pass (c + z^-1) / (1 + c z^-1). */
const allPassDelay = (c: number, w: number) =>
  (Math.atan2(Math.sin(w), c + Math.cos(w)) - Math.atan2(c * Math.sin(w), 1 + c * Math.cos(w))) / w;

function makeLoop(rate: number, freq: number, ring: number, ringHigh: number): Loop {
  const w = (TAU * freq) / rate;
  const wHigh = (TAU * 3000) / rate;
  const perTrip = (seconds: number) => 10 ** (-3 / (seconds * freq));
  // Find the damping that makes 3 kHz fade on time relative to the fundamental.
  const want = perTrip(ringHigh) / perTrip(ring);
  let lo = 0;
  let hi = 0.95;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (onePole(mid, wHigh) / onePole(mid, w) > want) lo = mid;
    else hi = mid;
  }
  const damp = lo;
  const stiff = -0.06;
  // Everything in the loop adds delay. What is left over is the string's length.
  const rest = rate / freq - onePoleDelay(damp, w) - allPassDelay(stiff, w);
  const n = Math.floor(rest - 0.3);
  const frac = rest - n;
  let tune = (1 - frac) / (1 + frac);
  for (let i = 0; i < 20; i++) tune += (allPassDelay(tune, w) - frac) * 0.4;
  return {
    line: new Float32Array(n),
    at: 0,
    gain: perTrip(ring) / onePole(damp, w),
    damp,
    low: 0,
    tune,
    tx: 0,
    ty: 0,
    stiff,
    sx: 0,
    sy: 0,
  };
}

function tick(l: Loop, input: number): number {
  const out = l.line[l.at];
  l.low = out * (1 - l.damp) + l.low * l.damp;
  const x = l.low * l.gain;
  const s = l.stiff * (x - l.sy) + l.sx;
  l.sx = x;
  l.sy = s;
  const t = l.tune * (s - l.ty) + l.tx;
  l.tx = s;
  l.ty = t;
  l.line[l.at] = t + input;
  l.at = l.at + 1 === l.line.length ? 0 : l.at + 1;
  return out;
}

/** Pull the string aside at one point and let go. `soft` rounds the corner, like a fingertip. */
function pull(l: Loop, where: number, soft: number, grit: number) {
  const n = l.line.length;
  const edge = where * n;
  for (let i = 0; i < n; i++) {
    // A string held in a triangle pushes on the bridge as an uneven square wave.
    const cover = Math.min(1, Math.max(0, edge - i));
    l.line[i] = cover - where + (Math.random() * 2 - 1) * grit;
  }
  // Round it twice, wrapping at the ends so the loop has no click in it.
  for (let pass = 0; pass < 2; pass++) {
    let y = 0;
    for (let i = 0; i < n * 2; i++) {
      const k = pass ? n - 1 - (i % n) : i % n;
      y = l.line[k] * (1 - soft) + y * soft;
      if (i >= n) l.line[k] = y;
    }
  }
}

/** One pluck as it reaches the bridge. `force` runs from 0 (a brush) to 1 (a snap). */
export function renderPluck(rate: number, string: number, stop: number, force: number): Float32Array {
  const freq = OPEN[string] * STOPS[stop];
  // A finger on the string soaks up energy, so stopped notes are shorter.
  const held = stop === 0 ? 1 : 0.62;
  const [ring, high] = RING[string];
  // Plucked over the end of the fingerboard, never in quite the same place.
  const where = 0.2 + Math.random() * 0.08;
  const soft = Math.exp((-TAU * (1500 + 3200 * force)) / rate);

  // A string swings up-down and side to side. The two drift apart very slightly.
  const main = makeLoop(rate, freq, ring * held, high * held);
  const side = makeLoop(rate, freq * 1.0005, ring * held * 1.5, high * held);
  pull(main, where, soft, 0.05);
  pull(side, where, soft, 0.05);

  // The other open strings hum along, most where they share overtones.
  const others = OPEN.map((f, i) => (i === string ? null : makeLoop(rate, f, RING[i][0], RING[i][1]))).filter(
    (l) => l !== null,
  );

  const out = new Float32Array(Math.ceil(rate * Math.min(2.2, ring * held * 1.25 + 0.2)));
  let thump = 0;
  for (let i = 0; i < out.length; i++) {
    const s = tick(main, 0) + 0.28 * tick(side, 0);
    let hum = 0;
    for (const o of others) hum += tick(o, s * 0.012);
    // The fingertip leaving the string.
    const t = i / rate;
    if (t < 0.03) thump = thump * 0.9 + (Math.random() * 2 - 1) * 0.1 * Math.exp(-t / 0.004);
    else thump *= 0.9;
    out[i] = s + hum * 0.6 + thump * 0.5;
  }
  const rise = Math.floor(rate * 0.0008);
  for (let i = 0; i < rise; i++) out[i] *= i / rise;
  const tail = Math.floor(rate * 0.12);
  for (let i = 0; i < tail; i++) out[out.length - 1 - i] *= i / tail;
  // The body answers high notes less, so lift them a little to keep the strings even.
  const loud = (0.35 + 0.65 * force) * (freq / A4) ** 0.35;
  for (let i = 0; i < out.length; i++) out[i] *= loud;
  return out;
}

/**
 * How a violin body answers a tap on the bridge. The first four are the
 * resonances most violins share: air in the box, then three of the wood. They
 * are broader than on a real violin, so no single note jumps out.
 * Above those the modes crowd together, with a broad rise near 2.4 kHz.
 */
const BODY: [freq: number, q: number, level: number][] = [
  [277, 11, 0.95],
  [405, 14, 0.3],
  [470, 13, 0.5],
  [560, 13, -0.6],
];

export function renderBody(rate: number): Float32Array {
  const out = new Float32Array(Math.floor(rate * 0.22));
  let r = 13;
  const random = () => (r = (r * 16807) % 2147483647) / 2147483647; // the same body every visit
  const modes = BODY.map((m) => [...m, 0]);
  for (let f = 660; f < 7000; f *= 1 + 0.035 + random() * 0.035) {
    const hill = 0.3 * Math.exp(-(Math.log2(f / 2400) ** 2) / 0.35);
    const slope = 0.42 * (660 / f) ** 0.8;
    const roll = 1 / (1 + (f / 4200) ** 4);
    modes.push([f, 16 + random() * 10, (slope + hill) * roll * (0.6 + random() * 0.8), random() * TAU]);
  }
  for (const [f, q, level, phase] of modes) {
    const w = (TAU * f) / rate;
    const fall = Math.exp((-Math.PI * f) / q / rate);
    // Scaled so `level` is the height of the peak, whatever the pitch or sharpness.
    let a = (level * TAU * f) / q / rate;
    for (let i = 0; i < out.length; i++) {
      out[i] += a * Math.sin(w * i + phase);
      a *= fall;
    }
  }
  const tail = Math.floor(out.length * 0.2);
  for (let i = 0; i < tail; i++) out[out.length - 1 - i] *= i / tail;
  return out;
}

/** A small wooden room, left and right. */
export function renderRoom(rate: number): [Float32Array, Float32Array] {
  const n = Math.floor(rate * 0.7);
  const side = () => {
    const d = new Float32Array(n);
    let low = 0;
    const start = Math.floor(rate * 0.009);
    for (let i = start; i < n; i++) {
      const t = (i - start) / rate;
      const keep = Math.min(0.93, 0.55 + t); // later echoes are duller
      low = low * keep + (Math.random() * 2 - 1) * (1 - keep);
      d[i] = low * Math.exp(-t / 0.13);
    }
    return d;
  };
  return [side(), side()];
}
