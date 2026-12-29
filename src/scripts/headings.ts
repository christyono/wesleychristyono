/** Headings fade in as they enter the screen and out as they leave it, following the scroll. */
const headings = [...document.querySelectorAll<HTMLElement>('main :is(h1, h2, h3), [data-fade]')];

if (headings.length && matchMedia('(prefers-reduced-motion: no-preference)').matches) {
  const clamp = (v: number) => Math.min(1, Math.max(0, v));
  const ease = (v: number) => v * v * (3 - 2 * v);
  const items = headings.map((el) => ({ el, fade: -1, shift: 0 }));
  let running = false;
  let last = 0;

  /** 1 is fully there. Negative is on its way in, from below; positive under 1 is leaving. */
  function measure() {
    const vh = innerHeight;
    const y = Math.max(0, scrollY);
    const left = Math.max(0, document.documentElement.scrollHeight - vh - y);
    return items.map(({ el, shift }) => {
      const r = el.getBoundingClientRect();
      const top = r.top - shift;
      const bottom = r.bottom - shift;
      const inZone = vh * 0.24;
      const outZone = vh * 0.2;
      // Shorten the fade for headings that can't scroll far enough to finish it,
      // so nothing at the top or bottom of a page stays half faded.
      const inEnd = clamp((vh - (top - left)) / inZone) || 1;
      const outEnd = clamp((bottom + y) / outZone) || 1;
      const came = top + y < vh ? 1 : clamp((vh - top) / inZone / inEnd);
      const going = clamp(bottom / outZone / outEnd);
      return { fade: ease(came) * ease(going), way: came < 1 ? 1 : -1 };
    });
  }

  function frame(now: number) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    let moving = false;
    const goal = measure();
    items.forEach((it, i) => {
      const { fade, way } = goal[i];
      // Ease toward the goal, so a stepped mouse wheel still looks smooth.
      const next = it.fade < 0 ? fade : it.fade + (fade - it.fade) * (1 - Math.exp(-dt * 11));
      const done = Math.abs(next - fade) < 0.004;
      const value = done ? fade : next;
      if (!done) moving = true;
      if (value === it.fade) return;
      it.fade = value;
      it.shift = (1 - value) * 26 * way;
      it.el.style.opacity = value === 1 ? '' : value.toFixed(3);
      it.el.style.translate = value === 1 ? '' : `0 ${it.shift.toFixed(1)}px`;
      if (value === 1) it.shift = 0;
    });
    if (moving) requestAnimationFrame(frame);
    else running = false;
  }

  function wake() {
    if (running) return;
    running = true;
    last = performance.now();
    requestAnimationFrame(frame);
  }
  addEventListener('scroll', wake, { passive: true });
  addEventListener('resize', wake);
  addEventListener('load', wake);
  wake();
}
