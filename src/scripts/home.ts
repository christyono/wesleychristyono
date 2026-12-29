import type { Plate, Pose } from './plate';
import { pluck } from './sound';

const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;

const stage = $('[data-stage]');
const canvas = $<HTMLCanvasElement>('[data-plate]');
const hero = $('[data-hero]');
const story = $('[data-story]');
const soundButton = $<HTMLButtonElement>('[data-sound]');
const letters = [...document.querySelectorAll<HTMLElement>('[data-letter]')];
const cases = [...document.querySelectorAll<HTMLElement>('[data-case]')];

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const ease = (v: number) => v * v * (3 - 2 * v);
const mix = (a: Pose, b: Pose, t: number) =>
  Object.fromEntries((Object.keys(a) as (keyof Pose)[]).map((k) => [k, a[k] + (b[k] - a[k]) * t])) as unknown as Pose;

let plate: Plate | null = null;
let muted = false;
let heard = false; // a person has pressed something, so sound is allowed
let humps = 3;
let swing = 1;

/** The name is a string too: letters swell and narrow along a standing wave. */
function shapeName(energy: number, time: number) {
  const wobble = energy > 0 ? 1 + energy * 1.1 * Math.sin(time * 17) : 1;
  if (wobble === swing) return;
  swing = wobble;
  for (const el of letters) {
    const t = Number(el.dataset.letter);
    const w = 100 + 36 * wobble * Math.sin(t * Math.PI * humps);
    el.style.fontVariationSettings = `"wdth" ${Math.min(150, Math.max(50, w)).toFixed(1)}`;
  }
}

/** The note is always the open string. `zone` only picks which of its three patterns forms. */
function play(string: number, zone: number, sound: boolean, force = 0.5 + Math.random() * 0.2) {
  plate?.play(string * 3 + zone, string);
  humps = 2 + string + zone;
  swing = NaN;
  if (still) shapeName(0, 0);
  if (sound && !muted) pluck(string, force);
}

document.querySelectorAll<HTMLButtonElement>('[data-string]').forEach((b) => {
  let zone = 0;
  b.addEventListener('click', () => {
    heard = true;
    play(Number(b.dataset.string), zone, true);
    zone = (zone + 1) % 3; // each press shows the string's next pattern
  });
});

soundButton.addEventListener('click', () => {
  muted = !muted;
  soundButton.setAttribute('aria-pressed', String(muted));
});

// ---- scroll: settled, then thrown into the air, then settled again ---------
let settledAgain = false;
function onScroll() {
  if (!plate) return;
  const vh = innerHeight;
  const wide = innerWidth > 860 && plate.aspect > 1.2;
  const top = -stage.getBoundingClientRect().top;
  const heroEnd = hero.offsetHeight;
  const storyLen = story.offsetHeight - vh;
  const p = clamp((top - heroEnd) / storyLen);

  const lie: Pose = wide
    ? { x: 0.475 * plate.aspect, y: -0.02, z: 1.05 - Math.max(0, 1.6 - plate.aspect) * 2.6, rx: -0.74, ry: -0.12, rz: 0.62 }
    : { x: 0.06, y: 1.32, z: -2.5, rx: -0.7, ry: -0.1, rz: 0.6 };
  const air: Pose = { x: 0, y: 0, z: 0.8, rx: -0.2, ry: 0.5, rz: 0 };
  const face: Pose = wide
    ? { x: 0.42 * plate.aspect, y: 0, z: 0.35, rx: -0.12, ry: -0.3, rz: 0.06 }
    : { x: 0, y: 0.78, z: -2.4, rx: -0.12, ry: -0.24, rz: 0.05 };

  const up = ease(clamp(top / (heroEnd * 0.95)));
  const down = ease(clamp((p - 0.68) / 0.2));
  plate.setPose(p > 0.4 ? mix(air, face, down) : mix(lie, air, up));
  plate.setScatter(up * (1 - down));

  if (down > 0.35 && !settledAgain) {
    settledAgain = true;
    plate.rescatter();
    plate.play(9, null);
  } else if (down === 0 && settledAgain) settledAgain = false;

  const at = p <= 0 ? -1 : p < 0.24 ? 0 : p < 0.47 ? 1 : p < 0.7 ? 2 : 3;
  cases.forEach((el, i) => el.classList.toggle('on', i === at || (at === -1 && i === 0 && up > 0.75)));
  plate.wake();
}

// ---- pointer: cross a string to pluck it -----------------------------------
const STRINGS = [-0.1125, -0.0375, 0.0375, 0.1125];
const zoneAt = (y: number) => (y > 0.75 ? 0 : y > 0.35 ? 1 : 2);
let prev: { x: number; y: number; t: number } | null = null;
let lastPluck = 0;

addEventListener(
  'pointermove',
  (e) => {
    if (!plate || e.pointerType === 'touch') return;
    plate.lean((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2);
    if (scrollY > innerHeight * 0.25 || (e.target as Element).closest?.('a, button')) {
      prev = null;
      return;
    }
    const spot = plate.locate(e.clientX, e.clientY);
    const now = spot && { ...spot, t: e.timeStamp };
    if (now && prev && now.y > -0.05 && now.y < 1.5) {
      const from = prev.x;
      const s = STRINGS.findIndex((x) => (from < x && now.x >= x) || (from > x && now.x <= x));
      if (s >= 0 && e.timeStamp - lastPluck > 90) {
        lastPluck = e.timeStamp;
        // A faster stroke is a harder pluck.
        const speed = Math.abs(now.x - prev.x) / Math.max(1, now.t - prev.t);
        play(s, zoneAt(now.y), heard, Math.min(1, 0.25 + speed * 180));
      }
    }
    prev = now;
  },
  { passive: true },
);

canvas.addEventListener('click', (e) => {
  if (!plate || scrollY > innerHeight * 0.25) return;
  const p = plate.locate(e.clientX, e.clientY);
  if (!p || !plate.onPlate(p.x, p.y)) return;
  heard = true;
  const s = STRINGS.reduce((best, x, i) => (Math.abs(x - p.x) < Math.abs(STRINGS[best] - p.x) ? i : best), 0);
  play(s, zoneAt(p.y), true);
});

async function begin() {
  try {
    const { createPlate } = await import('./plate');
    plate = await createPlate(canvas, still);
  } catch (err) {
    // No WebGL: the still picture stays and everything else works.
    console.warn('The 3D violin could not start.', err);
    document.documentElement.classList.add('no-plate');
    return;
  }
  document.documentElement.classList.add('has-plate');
  if (!still) document.documentElement.classList.add('story-moves');
  plate.onFrame = shapeName;
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', onScroll);
  onScroll();
  play(1, 1, false);
}
void begin();
