"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createScoreStore } from "@/lib/game-record";
import {
  BALL_R,
  BRICK_H,
  BRICK_W,
  COLS,
  DROP_H,
  DROP_W,
  HEIGHT,
  LEVEL_BONUS,
  PADDLE_H,
  PADDLE_Y,
  POWER_LABEL,
  START_LIVES,
  WIDTH,
  brickX,
  brickY,
  bricksRemaining,
  comboMultiplier,
  createInitialState,
  launch,
  levelName,
  nextLevel,
  paddleWidth,
  startGame,
  step,
  type BreakoutEvent,
  type BreakoutState,
  type PowerKind,
} from "@/lib/breakout";

const scoreStore = createScoreStore("nga:breakout:score");

/**
 * Physics runs at a fixed 120Hz regardless of display refresh rate. The engine
 * subdivides further if it ever needs to, but a fixed outer step is what makes
 * the game play identically on a 60Hz laptop and a 120Hz phone.
 */
const FIXED_DT = 1 / 120;
/** Catch-up cap, so a backgrounded tab doesn't simulate a minute on resume. */
const MAX_STEPS = 8;

/** How many lives get a dot before the row switches to "+n". */
const LIFE_DOTS = 5;

const MAX_PARTICLES = 320;
/** Field units per second squared — enough for shards to arc, not to plummet. */
const PARTICLE_GRAVITY = 60;

/* --------------------------------------------------------------------------
   Palette
   -------------------------------------------------------------------------- */

interface Palette {
  tier1: string;
  tier2: string;
  tier3: string;
  solid: string;
  paddle: string;
  ball: string;
  line: string;
}

const FALLBACK_PALETTE: Palette = {
  tier1: "#05d9e8",
  tier2: "#b026ff",
  tier3: "#ffb627",
  solid: "#b39ad6",
  paddle: "#ff2a6d",
  ball: "#f4eaff",
  line: "#b39ad6",
};

/** Read from the CSS tokens so globals.css stays the source of truth. */
function readPalette(): Palette {
  if (typeof window === "undefined") return FALLBACK_PALETTE;

  const styles = getComputedStyle(document.documentElement);
  const token = (name: string, fallback: string) =>
    styles.getPropertyValue(name).trim() || fallback;

  return {
    tier1: token("--color-neon-cyan", FALLBACK_PALETTE.tier1),
    tier2: token("--color-neon-magenta", FALLBACK_PALETTE.tier2),
    tier3: token("--color-neon-gold", FALLBACK_PALETTE.tier3),
    solid: token("--color-ink-dim", FALLBACK_PALETTE.solid),
    paddle: token("--color-neon-pink", FALLBACK_PALETTE.paddle),
    ball: token("--color-ink", FALLBACK_PALETTE.ball),
    line: token("--color-ink-dim", FALLBACK_PALETTE.line),
  };
}

const POWER_COLOR: Record<PowerKind, keyof Palette> = {
  widen: "tier3",
  multiball: "tier1",
  slow: "solid",
  life: "paddle",
};

/* --------------------------------------------------------------------------
   HUD
   -------------------------------------------------------------------------- */

/** Only the fields the DOM chrome renders. Everything else stays in the ref. */
interface Hud {
  status: BreakoutState["status"];
  score: number;
  lives: number;
  level: number;
  combo: number;
  balls: number;
  bricksLeft: number;
  wide: boolean;
  slow: boolean;
}

const toHud = (state: BreakoutState): Hud => ({
  status: state.status,
  score: state.score,
  lives: state.lives,
  level: state.level,
  combo: state.combo,
  balls: state.balls.length,
  bricksLeft: bricksRemaining(state),
  wide: state.wideFor > 0,
  slow: state.slowFor > 0,
});

/** Deterministic, so the prerender and the client's first paint agree. */
const INITIAL_HUD: Hud = toHud(createInitialState());

const sameHud = (a: Hud, b: Hud) =>
  a.status === b.status &&
  a.score === b.score &&
  a.lives === b.lives &&
  a.level === b.level &&
  a.combo === b.combo &&
  a.balls === b.balls &&
  a.bricksLeft === b.bricksLeft &&
  a.wide === b.wide &&
  a.slow === b.slow;

/* --------------------------------------------------------------------------
   Particles — decoration, and decoration only
   -------------------------------------------------------------------------- */

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

const LEFT_KEYS = new Set(["ArrowLeft", "a", "A"]);
const RIGHT_KEYS = new Set(["ArrowRight", "d", "D"]);

export function BreakoutBoard() {
  /**
   * The simulation lives in a ref, not in React state.
   *
   * At 120Hz a setState per tick would push ~120 renders a second through the
   * tree for pixels that canvas draws directly. React only hears about the
   * handful of values the surrounding DOM actually shows.
   */
  const stateRef = useRef<BreakoutState>(createInitialState());
  const [hud, setHud] = useState<Hud>(INITIAL_HUD);
  /** Last power-up collected, for the banner. Cleared on a timer. */
  const [banner, setBanner] = useState<PowerKind | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const paletteRef = useRef<Palette>(FALLBACK_PALETTE);
  const particlesRef = useRef<Particle[]>([]);
  const reducedMotionRef = useRef(false);
  const bannerTimerRef = useRef<number | null>(null);

  // Input, in refs: the loop reads them every frame and none of them should
  // cause a render on their own.
  const directionRef = useRef<-1 | 0 | 1>(0);
  const pointerXRef = useRef<number | null>(null);

  const bestJson = useSyncExternalStore(
    scoreStore.subscribe,
    scoreStore.getSnapshot,
    scoreStore.getServerSnapshot,
  );
  const best = Number.parseInt(bestJson, 10) || 0;

  const commit = useCallback((next: BreakoutState) => {
    const previous = stateRef.current;
    stateRef.current = next;

    // The one place a run can end, so the score is only submitted once.
    if (previous.status !== "over" && next.status === "over") {
      scoreStore.submit(next.score);
    }

    setHud((prev) => {
      const value = toHud(next);
      return sameHud(prev, value) ? prev : value;
    });
  }, []);

  const showBanner = useCallback((kind: PowerKind) => {
    setBanner(kind);
    if (bannerTimerRef.current !== null) {
      window.clearTimeout(bannerTimerRef.current);
    }
    bannerTimerRef.current = window.setTimeout(() => setBanner(null), 1600);
  }, []);

  useEffect(
    () => () => {
      if (bannerTimerRef.current !== null) {
        window.clearTimeout(bannerTimerRef.current);
      }
    },
    [],
  );

  /* ---------------------------------------------------------------------
     Particles
     --------------------------------------------------------------------- */

  const spawn = useCallback(
    (x: number, y: number, color: string, count: number, speed: number) => {
      if (reducedMotionRef.current) return;

      const particles = particlesRef.current;
      for (let i = 0; i < count; i++) {
        // Evenly fanned rather than fully random, so a burst reads as a burst
        // and not as an accidental clump on one side.
        const angle = (i / count) * Math.PI * 2 + Math.random() * 0.5;
        const velocity = speed * (0.45 + Math.random() * 0.75);
        const life = 0.35 + Math.random() * 0.4;

        particles.push({
          x,
          y,
          vx: Math.cos(angle) * velocity,
          vy: Math.sin(angle) * velocity,
          life,
          maxLife: life,
          size: 0.5 + Math.random() * 1.1,
          color,
        });
      }

      // Oldest out first if a chain reaction overruns the budget.
      if (particles.length > MAX_PARTICLES) {
        particles.splice(0, particles.length - MAX_PARTICLES);
      }
    },
    [],
  );

  const handleEvents = useCallback(
    (events: readonly BreakoutEvent[]) => {
      const palette = paletteRef.current;

      for (const event of events) {
        switch (event.type) {
          case "brick":
            if (event.destroyed) {
              const color =
                event.tier === 1
                  ? palette.tier1
                  : event.tier === 2
                    ? palette.tier2
                    : palette.tier3;
              spawn(event.x, event.y, color, 12, 46);
            } else {
              spawn(event.x, event.y, palette.ball, 4, 26);
            }
            break;
          case "solid":
            spawn(event.x, event.y, palette.solid, 5, 24);
            break;
          case "power":
            spawn(event.x, event.y, palette[POWER_COLOR[event.kind]], 18, 54);
            showBanner(event.kind);
            break;
          case "ballLost":
            spawn(event.x, HEIGHT - 2, palette.paddle, 14, 40);
            break;
          default:
            break;
        }
      }
    },
    [showBanner, spawn],
  );

  /* ---------------------------------------------------------------------
     Controls
     --------------------------------------------------------------------- */

  const start = useCallback(() => {
    particlesRef.current = [];
    commit(startGame());
  }, [commit]);

  /** One key drives the whole cabinet — what it does depends on the state. */
  const primaryAction = useCallback(() => {
    const current = stateRef.current;

    switch (current.status) {
      case "idle":
      case "over":
        start();
        break;
      case "serving":
        commit(launch(current));
        break;
      case "running":
        commit({ ...current, status: "paused", events: [] });
        break;
      case "paused":
        // Back to whatever was happening: a ball waiting on the paddle stays
        // waiting rather than being launched by the resume itself.
        commit({
          ...current,
          status: current.balls.some((ball) => ball.vx !== 0 || ball.vy !== 0)
            ? "running"
            : "serving",
          events: [],
        });
        break;
      case "cleared":
        commit(nextLevel(current));
        break;
    }
  }, [commit, start]);

  /* ---------------------------------------------------------------------
     Setup: palette, motion preference, canvas backing store
     --------------------------------------------------------------------- */

  useEffect(() => {
    paletteRef.current = readPalette();

    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    reducedMotionRef.current = motion.matches;

    const onMotionChange = (event: MediaQueryListEvent) => {
      reducedMotionRef.current = event.matches;
      if (event.matches) particlesRef.current = [];
    };

    motion.addEventListener("change", onMotionChange);
    return () => motion.removeEventListener("change", onMotionChange);
  }, []);

  // Keep the canvas backing store matched to its CSS size and the device pixel
  // ratio, or the neon edges render soft on a retina screen.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
    };

    resize();

    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);

  /* ---------------------------------------------------------------------
     The loop
     --------------------------------------------------------------------- */

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let frame = 0;
    let last = performance.now();
    let accumulated = 0;

    const drawBricks = (state: BreakoutState, palette: Palette) => {
      for (let row = 0; row < state.rows; row++) {
        for (let col = 0; col < COLS; col++) {
          const brick = state.bricks[row * COLS + col];
          if (!brick) continue;

          const color = brick.solid
            ? palette.solid
            : brick.tier === 1
              ? palette.tier1
              : brick.tier === 2
                ? palette.tier2
                : palette.tier3;

          // The visual gap is an inset at draw time. Collision uses the full
          // cell, so there is no seam for a fast ball to slip through — the
          // grid the physics sees is gapless by construction.
          const x = brickX(col) + 0.7;
          const y = brickY(row) + 0.7;
          const w = BRICK_W - 1.4;
          const h = BRICK_H - 1.4;

          // Damage shows as a drained fill, so a cracked 3-brick keeps its
          // colour and its identity rather than turning into another tier.
          const health = brick.solid ? 1 : brick.hp / brick.tier;

          ctx.save();
          ctx.fillStyle = color;
          ctx.globalAlpha = brick.solid ? 0.22 : 0.18 + health * 0.34;
          ctx.beginPath();
          ctx.roundRect(x, y, w, h, 1.2);
          ctx.fill();

          ctx.globalAlpha = brick.solid ? 0.55 : 0.6 + health * 0.4;
          ctx.strokeStyle = color;
          ctx.lineWidth = brick.solid ? 0.7 : 0.9;
          ctx.stroke();
          ctx.restore();

          // Unbreakables get a hatch so they read as furniture, not as a brick
          // you have failed to break yet.
          if (brick.solid) {
            ctx.save();
            ctx.strokeStyle = palette.solid;
            ctx.globalAlpha = 0.35;
            ctx.lineWidth = 0.6;
            ctx.beginPath();
            ctx.moveTo(x + 2, y + h - 1);
            ctx.lineTo(x + w - 2, y + 1);
            ctx.stroke();
            ctx.restore();
          }
        }
      }
    };

    const drawDrop = (
      kind: PowerKind,
      x: number,
      y: number,
      palette: Palette,
      reduced: boolean,
    ) => {
      const color = palette[POWER_COLOR[kind]];

      ctx.save();
      ctx.translate(x, y);
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.shadowColor = color;
      ctx.shadowBlur = reduced ? 0 : 8;
      ctx.lineWidth = 0.7;

      ctx.globalAlpha = 0.18;
      ctx.beginPath();
      ctx.roundRect(-DROP_W / 2, -DROP_H / 2, DROP_W, DROP_H, 1.4);
      ctx.fill();
      ctx.globalAlpha = 0.95;
      ctx.stroke();

      // Glyphs are drawn, not typed: canvas text would need a loaded webfont
      // and Press Start 2P has no glyph for half of this anyway.
      ctx.beginPath();
      switch (kind) {
        case "widen":
          ctx.roundRect(-3.6, -0.8, 7.2, 1.6, 0.8);
          ctx.fill();
          break;
        case "multiball":
          for (const offset of [-2.6, 0, 2.6]) {
            ctx.moveTo(offset + 0.9, 0);
            ctx.arc(offset, 0, 0.9, 0, Math.PI * 2);
          }
          ctx.fill();
          break;
        case "slow":
          ctx.arc(0, 0, 1.5, 0, Math.PI * 2);
          ctx.stroke();
          break;
        case "life":
          ctx.roundRect(-2.2, -0.7, 4.4, 1.4, 0.6);
          ctx.roundRect(-0.7, -2.2, 1.4, 4.4, 0.6);
          ctx.fill();
          break;
      }
      ctx.restore();
    };

    const draw = () => {
      const state = stateRef.current;
      const palette = paletteRef.current;
      const reduced = reducedMotionRef.current;

      // World units in, device pixels out — every draw call below is in field
      // coordinates and the transform handles scale and DPR.
      ctx.setTransform(
        canvas.width / WIDTH,
        0,
        0,
        canvas.height / HEIGHT,
        0,
        0,
      );
      ctx.clearRect(0, 0, WIDTH, HEIGHT);

      drawBricks(state, palette);

      // Particles sit behind the live pieces so shards never obscure the ball.
      for (const particle of particlesRef.current) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, particle.life / particle.maxLife) * 0.85;
        ctx.fillStyle = particle.color;
        ctx.beginPath();
        ctx.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      for (const drop of state.drops) {
        drawDrop(drop.kind, drop.x, drop.y, palette, reduced);
      }

      // Paddle
      const width = paddleWidth(state);
      ctx.save();
      ctx.fillStyle = palette.paddle;
      ctx.shadowColor = palette.paddle;
      ctx.shadowBlur = reduced ? 0 : 12;
      ctx.beginPath();
      ctx.roundRect(
        state.paddleX - width / 2,
        PADDLE_Y,
        width,
        PADDLE_H,
        PADDLE_H / 2,
      );
      ctx.fill();
      ctx.restore();

      // Balls
      if (state.status !== "idle" && state.status !== "over") {
        for (const ball of state.balls) {
          ctx.save();
          ctx.fillStyle = palette.ball;
          ctx.shadowColor = palette.tier2;
          ctx.shadowBlur = reduced ? 0 : 12;
          ctx.beginPath();
          ctx.arc(ball.x, ball.y, BALL_R, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      // An aim line while the ball is parked, so the launch isn't a coin flip
      // for someone who can't see the ball twitch.
      if (state.status === "serving") {
        ctx.save();
        ctx.strokeStyle = palette.ball;
        ctx.globalAlpha = 0.3;
        ctx.lineWidth = 0.6;
        ctx.setLineDash([2, 3]);
        ctx.beginPath();
        ctx.moveTo(state.paddleX, PADDLE_Y - BALL_R * 2);
        ctx.lineTo(state.paddleX, PADDLE_Y - 18);
        ctx.stroke();
        ctx.restore();
      }
    };

    const advanceParticles = (dt: number) => {
      const particles = particlesRef.current;
      let write = 0;

      for (let read = 0; read < particles.length; read++) {
        const particle = particles[read];
        particle.life -= dt;
        if (particle.life <= 0) continue;

        particle.x += particle.vx * dt;
        particle.y += particle.vy * dt;
        particle.vy += PARTICLE_GRAVITY * dt;

        // Compact in place rather than allocating a filtered array every frame.
        particles[write++] = particle;
      }
      particles.length = write;
    };

    const loop = (now: number) => {
      const elapsed = now - last;
      last = now;
      accumulated += elapsed;

      const state = stateRef.current;
      const live = state.status === "running" || state.status === "serving";

      if (!live) {
        accumulated = 0;
      } else {
        let next = state;
        let steps = 0;

        while (accumulated >= FIXED_DT * 1000 && steps < MAX_STEPS) {
          accumulated -= FIXED_DT * 1000;
          next = step(next, FIXED_DT, {
            direction: directionRef.current,
            targetX: pointerXRef.current,
          });
          if (next.events.length > 0) handleEvents(next.events);
          steps++;
        }

        // Overloaded frame: drop the backlog instead of letting it grow into a
        // spiral of ever-longer catch-up work.
        if (steps === MAX_STEPS) accumulated = 0;

        if (next !== state) commit(next);
      }

      // Particles run on wall-clock time whatever the simulation is doing, so
      // the last burst still settles while a "level cleared" panel is up.
      advanceParticles(Math.min(elapsed, 50) / 1000);

      draw();
      frame = requestAnimationFrame(loop);
    };

    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [commit, handleEvents]);

  /* ---------------------------------------------------------------------
     Input
     --------------------------------------------------------------------- */

  useEffect(() => {
    const held = new Set<string>();

    const applyDirection = () => {
      const left = [...held].some((key) => LEFT_KEYS.has(key));
      const right = [...held].some((key) => RIGHT_KEYS.has(key));
      directionRef.current = left === right ? 0 : left ? -1 : 1;
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (LEFT_KEYS.has(event.key) || RIGHT_KEYS.has(event.key)) {
        event.preventDefault(); // arrows would scroll the page
        held.add(event.key);
        // Hands on the keyboard means the pointer is no longer steering.
        pointerXRef.current = null;
        applyDirection();
        return;
      }

      if (event.key === " " || event.key === "Enter") {
        event.preventDefault();
        primaryAction();
        return;
      }

      if (event.key === "p" || event.key === "P" || event.key === "Escape") {
        const status = stateRef.current.status;
        if (status === "running" || status === "paused") primaryAction();
      }
    };

    const onKeyUp = (event: KeyboardEvent) => {
      held.delete(event.key);
      applyDirection();
    };

    /** A lost window keeps no keys held, or the paddle sticks on return. */
    const onBlur = () => {
      held.clear();
      directionRef.current = 0;
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [primaryAction]);

  // A hidden tab shouldn't play on without its player.
  useEffect(() => {
    const onVisibility = () => {
      if (!document.hidden) return;
      const current = stateRef.current;
      if (current.status === "running" || current.status === "serving") {
        commit({ ...current, status: "paused", events: [] });
      }
    };

    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [commit]);

  const trackPointer = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width === 0) return;
    pointerXRef.current = ((event.clientX - rect.left) / rect.width) * WIDTH;
  };

  const releasePointer = () => {
    pointerXRef.current = null;
  };

  /* ---------------------------------------------------------------------
     Chrome
     --------------------------------------------------------------------- */

  const multiplier = comboMultiplier(hud.combo);

  const overlay =
    hud.status === "idle"
      ? {
          title: "Ready",
          body: `${START_LIVES} lives. Arrows or A/D to move, Space to launch.`,
          cta: "Insert Coin",
          tone: "accent" as const,
        }
      : hud.status === "paused"
        ? {
            title: "Paused",
            body: "Space or P to resume.",
            cta: "Resume",
            tone: "accent" as const,
          }
        : hud.status === "cleared"
          ? {
              title: `${levelName(hud.level)} Cleared`,
              body: `+${LEVEL_BONUS * hud.level} bonus. Next up: ${levelName(hud.level + 1)}.`,
              cta: "Next Level",
              tone: "accent" as const,
            }
          : hud.status === "over"
            ? {
                title: "Game Over",
                body:
                  hud.score >= best && hud.score > 0
                    ? `New high score — ${hud.score.toLocaleString()}.`
                    : `${hud.score.toLocaleString()} points, level ${hud.level}.`,
                cta: "Play Again",
                tone: "warn" as const,
              }
            : null;

  const announcement =
    hud.status === "over"
      ? `Game over. ${hud.score} points on level ${hud.level}.`
      : hud.status === "cleared"
        ? `Level ${hud.level} cleared. ${hud.score} points.`
        : hud.status === "paused"
          ? "Paused."
          : hud.status === "serving"
            ? `Ball ready. Level ${hud.level}, ${hud.lives} lives, ${hud.bricksLeft} bricks left. Press space to launch.`
            : `${hud.score} points. Level ${hud.level}, ${hud.lives} lives, ${hud.bricksLeft} bricks left.${
                multiplier > 1 ? ` ${multiplier} times multiplier.` : ""
              }`;

  return (
    <div className="flex flex-col items-center gap-6">
      {/* Run status */}
      <dl className="flex w-full max-w-2xl items-end justify-between px-1">
        <div>
          <dt className="font-arcade text-[8px] tracking-widest text-ink-dim">
            SCORE
          </dt>
          <dd className="mt-2 font-body text-4xl font-bold tabular-nums text-neon-magenta">
            {hud.score.toLocaleString()}
          </dd>
        </div>

        <div className="text-center">
          <dt className="font-arcade text-[8px] tracking-widest text-ink-dim">
            LEVEL
          </dt>
          <dd className="mt-2 font-display text-sm font-bold uppercase tracking-widest text-ink">
            {levelName(hud.level)}
          </dd>
        </div>

        <div className="text-right">
          <dt className="font-arcade text-[8px] tracking-widest text-ink-dim">
            LIVES
          </dt>
          <dd
            className="mt-2 flex items-center justify-end gap-1.5"
            aria-label={`${hud.lives} lives`}
          >
            {/* Extra lives stack up faster than a row of dots can take, so the
                row caps and the rest becomes a count. */}
            {Array.from(
              { length: Math.min(Math.max(hud.lives, 0), LIFE_DOTS) },
              (_, index) => (
                <span
                  key={index}
                  aria-hidden
                  className="h-3 w-3 rounded-full bg-neon-pink shadow-[0_0_8px_var(--color-neon-pink)]"
                />
              ),
            )}
            {hud.lives > LIFE_DOTS && (
              <span
                aria-hidden
                className="font-body text-sm font-bold tabular-nums text-neon-pink"
              >
                +{hud.lives - LIFE_DOTS}
              </span>
            )}
            {hud.lives <= 0 && (
              <span aria-hidden className="font-body text-2xl leading-none text-ink-dim/50">
                —
              </span>
            )}
          </dd>
        </div>
      </dl>

      {/* Field */}
      <div className="relative aspect-[4/3] w-full max-w-2xl overflow-hidden rounded-lg border-2 border-neon-magenta/25 bg-void/80">
        <canvas
          ref={canvasRef}
          onPointerMove={trackPointer}
          onPointerDown={trackPointer}
          onPointerLeave={releasePointer}
          onPointerCancel={releasePointer}
          onClick={hud.status === "serving" ? primaryAction : undefined}
          role="img"
          aria-label={`Breakout field. ${hud.bricksLeft} bricks left, ${hud.lives} lives, ${hud.score} points.`}
          className="h-full w-full touch-none"
        />

        {/* Combo, on the field so it reads without leaving the action */}
        {multiplier > 1 && hud.status === "running" && (
          <p className="pointer-events-none absolute left-3 top-3 font-display text-sm font-black uppercase tracking-widest text-neon-gold text-glow-soft">
            ×{multiplier}
          </p>
        )}

        {banner && (
          <p className="pointer-events-none absolute inset-x-0 top-3 text-center font-display text-sm font-bold uppercase tracking-[0.2em] text-neon-cyan text-glow-soft">
            {POWER_LABEL[banner]}
          </p>
        )}

        {overlay && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-void/85 px-6 text-center backdrop-blur-sm">
            <p
              className={`font-display text-2xl font-black uppercase tracking-widest text-glow-soft ${
                overlay.tone === "warn" ? "text-neon-pink" : "text-neon-magenta"
              }`}
            >
              {overlay.title}
            </p>
            <p className="text-sm text-ink/75">{overlay.body}</p>
            <button
              type="button"
              onClick={primaryAction}
              className="mt-2 rounded-md border-2 border-neon-magenta/70 bg-neon-magenta/10 px-7 py-2.5 font-display text-sm font-bold uppercase tracking-[0.2em] text-neon-magenta transition-all hover:bg-neon-magenta/20"
            >
              {overlay.cta}
            </button>
          </div>
        )}
      </div>

      {/* The field is drawn, not readable — this is the game for a screen reader */}
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>

      {/* Active power-ups */}
      <div className="flex min-h-6 items-center gap-2">
        {hud.wide && <PowerChip label={POWER_LABEL.widen} />}
        {hud.slow && <PowerChip label={POWER_LABEL.slow} />}
        {hud.balls > 1 && <PowerChip label={`${hud.balls} Balls`} />}
      </div>

      <p className="text-center text-sm text-ink-dim">
        {hud.status === "running" ? "Arrows / A · D" : "Space"} to play
        <span className="mx-2 text-ink-dim/40">·</span>
        P to pause
        <span className="mx-2 text-ink-dim/40">·</span>
        drag on touch
      </p>

      {/* Records */}
      <dl className="grid w-full max-w-md grid-cols-2 gap-3 border-t border-white/10 pt-6">
        {(
          [
            ["High Score", best.toLocaleString(), "text-neon-magenta"],
            ["Bricks Left", String(hud.bricksLeft), "text-neon-cyan"],
          ] as const
        ).map(([label, value, color]) => (
          <div key={label} className="text-center">
            <dt className="font-arcade text-[8px] tracking-widest text-ink-dim">
              {label.toUpperCase()}
            </dt>
            <dd className={`mt-2 font-body text-4xl font-bold tabular-nums ${color}`}>
              {value}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function PowerChip({ label }: { label: string }) {
  return (
    <span className="rounded-full border border-neon-cyan/40 bg-neon-cyan/10 px-3 py-1 font-display text-[10px] font-bold uppercase tracking-widest text-neon-cyan">
      {label}
    </span>
  );
}
