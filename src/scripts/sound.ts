/** Plays the plucked string through the violin body and a little room. */
import { renderBody, renderPluck, renderRoom } from './string';

let ctx: AudioContext | null = null;
let bridge: AudioNode | null = null;

function start(): AudioContext {
  if (ctx) return ctx;
  const ac = new AudioContext();
  const buffer = (...channels: Float32Array<ArrayBuffer>[]) => {
    const b = ac.createBuffer(channels.length, channels[0].length, ac.sampleRate);
    channels.forEach((c, i) => b.copyToChannel(c, i));
    return b;
  };
  const convolver = (b: AudioBuffer) => {
    const c = ac.createConvolver();
    c.normalize = false;
    c.buffer = b;
    return c;
  };
  const gain = (v: number) => {
    const g = ac.createGain();
    g.gain.value = v;
    return g;
  };

  const input = gain(1);
  const wood = gain(1);
  const master = gain(0.32);
  input.connect(convolver(buffer(renderBody(ac.sampleRate) as Float32Array<ArrayBuffer>))).connect(wood);
  input.connect(gain(0.12)).connect(wood); // a trace of bare string keeps the attack clear
  wood.connect(master);
  wood
    .connect(convolver(buffer(...(renderRoom(ac.sampleRate) as Float32Array<ArrayBuffer>[]))))
    .connect(gain(0.3))
    .connect(master);
  master.connect(ac.createDynamicsCompressor()).connect(ac.destination);

  ctx = ac;
  bridge = input;
  return ac;
}

/** `force` runs from 0 (a brush) to 1 (a snap): harder is brighter as well as louder. */
export function pluck(string: number, stop: number, force = 0.6) {
  const ac = start();
  if (ac.state === 'suspended') void ac.resume();
  // Made fresh each time, so no two plucks are identical.
  const wave = renderPluck(ac.sampleRate, string, stop, force) as Float32Array<ArrayBuffer>;
  const buf = ac.createBuffer(1, wave.length, ac.sampleRate);
  buf.copyToChannel(wave, 0);
  const src = ac.createBufferSource();
  src.buffer = buf;
  src.connect(bridge!);
  src.start();
}
