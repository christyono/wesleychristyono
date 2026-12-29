# wesleychristyono.com

My personal site: writing, projects, and a glass violin you can play.

Built with [Astro](https://astro.build) and [three.js](https://threejs.org). Pushing to `main` publishes it with GitHub Pages.

## Run it

```bash
bun install
```

```bash
bun run dev
```

## Publish an essay

Each essay is a Markdown file in `src/content/writing/`. The file name becomes the address.

```md
---
title: Whose five stars are they?
summary: One sentence that makes the argument worth opening.
status: published   # "planned" lists it as in progress, without a page
date: 2027-01-10
order: 2            # position on the home page
figure: 7           # which violin pattern goes with it, 0 to 11
project: makan      # optional: links the essay to that project
---
```

## Change other things

| What | Where |
|---|---|
| Projects, links and the Now section | `src/data/site.ts` |
| Home page words | `src/pages/index.astro` |
| Colors, type and layout | `src/styles/site.css` |
| How the violin looks and moves | `src/scripts/plate.ts` |
| What happens on scroll and touch | `src/scripts/home.ts` |
| How the strings and body sound | `src/scripts/string.ts` |
| How headings fade | `src/scripts/headings.ts` |

## How the violin works

`tools/modes.py` solves for the standing waves of a thin sheet cut to the outline in `src/data/outline.json`. It is a simplified model, not a measurement of a real violin. The browser reads the twelve patterns it saves, throws grains off the parts that move, and lets them collect where the plate stays still. Sound is generated in the browser, and only after someone plays a string: a plucked-string model (extended Karplus-Strong) feeds a set of violin body resonances. The strings are tuned from A = 442 Hz in pure fifths, and `bun tools/tuning.ts` checks all twelve notes.

People who ask their device for less motion get the settled pattern with nothing moving.
