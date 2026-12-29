/** Checks the pitch of all twelve notes, in cents. Run with: bun tools/tuning.ts */
import { OPEN, STOPS, renderPluck } from '../src/scripts/string';

let worst = 0;
for (const rate of [44100, 48000]) {
  for (let s = 0; s < 4; s++) {
    for (let z = 0; z < 3; z++) {
      const want = OPEN[s] * STOPS[z];
      const wave = renderPluck(rate, s, z, 0.6);
      const part = wave.subarray(Math.floor(rate * 0.05), Math.floor(rate * 0.4));
      const power = (f: number) => {
        let re = 0;
        let im = 0;
        for (let i = 0; i < part.length; i++) {
          const win = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / part.length);
          re += part[i] * win * Math.cos((2 * Math.PI * f * i) / rate);
          im += part[i] * win * Math.sin((2 * Math.PI * f * i) / rate);
        }
        return re * re + im * im;
      };
      let best = 0;
      let top = 0;
      for (let c = -30; c <= 30; c += 0.25) {
        const p = power(want * 2 ** (c / 1200));
        if (p > top) [top, best] = [p, c];
      }
      worst = Math.max(worst, Math.abs(best));
      console.log(`${rate}  ${'GDAE'[s]}${z}  ${want.toFixed(2)} Hz  ${best >= 0 ? '+' : ''}${best} cents`);
    }
  }
}
console.log(`Furthest out: ${worst} cents`);
if (worst > 2) process.exit(1);
