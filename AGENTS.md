<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# Neon Grid Arcade — house rules

A synthwave hub of browser games. The hub is a permanent shell; every game is a
self-contained cabinet that plugs into it. Read `README.md` for the tour.

## Two files are append-only

`src/lib/games.ts` (the `GAMES` registry) and `src/components/CabinetArt.tsx`
(the `ART` map). A new cabinet **appends** its entry at the bottom and touches
nothing above it.

This is not style — it is the merge strategy. Games are built on parallel
branches, and entries that never share a line never conflict. Reordering,
alphabetising, or reformatting these files breaks that and is the single
easiest way to wreck an in-flight branch. The one exception: a game flipping
its own `status` from `"planned"` to `"live"`.

## One branch per cabinet

```
feat/game-<slug>
```

Branched off `main`, merged back with a merge commit (`--no-ff`, or a GitHub
"Create a merge commit"), never squashed or rebased onto main. Each branch
carries exactly one game: its engine, its component, its route, its registry
line, its README row. Nothing else — no drive-by refactors of the shell, no
dependency bumps, no reformatting.

## Build it by hand

No game engines, no canvas/physics libraries, no UI kit, no animation library.
Hand-written TypeScript is the entire point of the project. Tailwind v4 and
React are the only runtime dependencies a cabinet may lean on.

## Cabinet anatomy

```
src/lib/<slug>.ts                    # rules engine — pure, no React, no timers
src/components/games/<Slug>Board.tsx # "use client" — owns the clock and input
src/app/games/<slug>/page.tsx        # server component, wraps <GameShell>
```

The split matters: the engine is pure functions over immutable state, so it is
testable and reasonable in isolation. The component owns the clock, the input,
and the pixels. Don't put `setTimeout`/`requestAnimationFrame` in the engine or
game rules in the component.

Shared pieces to reuse rather than reinvent:

- `GameShell` — backdrop, CRT overlay, back-to-arcade nav, title header
- `createRecordStore(key)` — a win/loss/draw tally in localStorage
- `createScoreStore(key)` — a single persisted high score
- Both are `useSyncExternalStore`-shaped so the prerender has a server snapshot
  and there is no hydration mismatch. Don't load localStorage in an effect.
- Storage keys are namespaced `nga:<slug>:<what>`

## Accessibility is a gate, not a nice-to-have

Every cabinet must, before it merges:

- Be fully playable from the keyboard
- Expose its state to screen readers — a `role="status" aria-live="polite"`
  region carrying score/turn/outcome, since a board that is only *drawn* is
  invisible to a reader
- Respect `prefers-reduced-motion` for decoration (trails, glow pulses, drift).
  Core gameplay motion stays; ornament goes.
- Keep focus rings. The global `:focus-visible` is tuned for a dark neon
  background — never `outline: none`.

## Visual language

Design tokens live in `src/app/globals.css` under `@theme`. Use them
(`text-neon-cyan`, `var(--color-neon-pink)`, `.text-glow`, `.box-glow`) rather
than raw hex. Fonts: `font-display` (Orbitron) for headings, `font-arcade`
(Press Start 2P) for tiny labels only, `font-body` (Rajdhani) for numerals and
prose. Press Start 2P has no arrow glyphs — they render as tofu, so use inline
SVG for chevrons and arrows. Numerals go in `font-body` with `tabular-nums`;
Orbitron's slashed zero reads as a filled box at small sizes.

## Before you call a cabinet done

```bash
npm run lint
npm run build     # must stay clean; the hub prerenders
```

Then play it in a browser — keyboard only, at least once — and update the
cabinet-status table in `README.md`.
