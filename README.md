# Neon Grid Arcade

A synthwave arcade of browser games, built from scratch — no game engines, no
canvas libraries, no UI kit. Each cabinet is hand-written TypeScript.

**Live:** <https://neon-grid-arcade.vercel.app>

![The Neon Grid Arcade hub](docs/screenshots/hub.png)

---

## Why this exists

Most portfolio pieces are one idea, shipped once, then frozen. This one is a
hall that grows: the hub is a permanent shell, and every game arrives as its
own self-contained cabinet. That constraint is the interesting part — it forces
a plugin-shaped architecture instead of five one-off pages.

## Stack

| Layer     | Choice                               |
| --------- | ------------------------------------ |
| Framework | Next.js 16 (App Router, Turbopack)   |
| Language  | TypeScript, strict                   |
| Styling   | Tailwind CSS v4 (CSS-first `@theme`) |
| Rendering | Static — the hub prerenders          |
| Deploy    | Vercel                               |

The synthwave scene — sun, wireframe range, scrolling perspective grid — is
pure CSS and inline SVG. No canvas, no per-frame JavaScript, so it costs
essentially nothing to run behind every page.

## Architecture

The whole thing hangs off one registry:

```
src/
├── lib/games.ts              # cabinet registry — the source of truth
├── components/
│   ├── SynthwaveScene.tsx    # the backdrop (CSS + SVG only)
│   ├── CRTOverlay.tsx        # scanlines, refresh sweep, flicker
│   ├── CabinetCard.tsx       # one cabinet on the hub
│   └── CabinetArt.tsx        # per-game screen art, keyed by slug
└── app/
    ├── page.tsx              # the hub
    └── games/<slug>/         # one folder per game
```

Adding a game means:

1. Append an entry to `GAMES` in `src/lib/games.ts`
2. Append its art to the `ART` map in `src/components/CabinetArt.tsx`
3. Create `src/app/games/<slug>/`

Both shared files are **append-only** by design. Two game branches developed in
parallel touch different lines, so they merge without conflict — the reason the
registry exists at all rather than hardcoding cards into the hub.

## Branch workflow

`main` holds the arcade shell. Every game is built and reviewed on its own
branch, then merged:

```
main
├── feat/game-tic-tac-toe
├── feat/game-snake
├── feat/game-pong
├── feat/game-breakout
└── feat/game-simon
```

Each branch is scoped to exactly one cabinet: game logic, its route, its
registry entry. Nothing else.

## Shipped from the terminal

The whole loop runs on the command line — branch, PR, merge, deploy. No
dashboards, no drag-and-drop. That's deliberate: the tooling and deploy side of
the job is where I'm actively building depth, so this repo is where that
practice lives rather than something I read about.

```bash
git switch -c feat/game-pong        # one branch per cabinet
gh pr create --fill                 # review surface, even solo
                                    # -> Vercel builds a preview URL for the PR
git merge --no-ff feat/game-pong    # keep the branch visible in history
git push origin main                # -> production deploy fires from the push
```

The repo is wired to Vercel over Git, so `main` deploys itself and every PR
gets its own preview URL. That matters more here than on a normal project:
each cabinet arrives on its own branch, so each one is playable at a real URL
before it's allowed onto `main`.

What that buys, beyond the practice:

- **History you can read.** `--no-ff` keeps every cabinet a distinct merge
  bubble instead of a flat line of commits.
- **Merge conflicts are a design signal.** The registry never conflicts because
  it's append-only. The README status table conflicts every single time,
  because those rows sit on adjacent lines — a small, honest reminder that
  "merges cleanly" is an architectural property, not luck.
- **Verification before the merge, not after.** Each cabinet is proven twice:
  its pure engine is driven headlessly over long runs to assert invariants
  (no NaN, no escaped ball, no runaway speed), and the browser half is played
  by a scripted autopilot. Simon's a11y claim is proven by an autopilot that
  plays from the screen-reader announcements alone.

## Accessibility

Not an afterthought — games are notoriously bad at this:

- Every game is fully keyboard playable
- Board state is exposed to screen readers, not just drawn
- `prefers-reduced-motion` stops the grid scroll, sun drift and CRT flicker
- Focus rings are tuned for a dark neon background rather than removed

## Running it

```bash
npm install
npm run dev      # http://localhost:3000
npm run build    # production build
npm run lint
```

## Cabinet status

| Game        | Status  | The interesting bit               |
| ----------- | ------- | --------------------------------- |
| Tic Tac Toe | ✅ Live | Minimax with alpha-beta pruning   |
| Snake       | ✅ Live | `requestAnimationFrame` loop      |
| Pong        | ✅ Live | Canvas 2D, fixed-timestep physics |
| Breakout    | ✅ Live | Vector reflection + particles     |
| Simon       | ✅ Live | Web Audio API oscillators         |

---

Built by Ciera Muniz.
