"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createScoreStore } from "@/lib/game-record";
import {
  DOWN,
  GRID,
  LEFT,
  RIGHT,
  UP,
  createInitialState,
  step,
  tickInterval,
  turn,
  type Point,
  type SnakeState,
} from "@/lib/snake";

const scoreStore = createScoreStore("nga:snake:high-score");

const KEY_DIRECTIONS: Record<string, Point> = {
  ArrowUp: UP,
  ArrowDown: DOWN,
  ArrowLeft: LEFT,
  ArrowRight: RIGHT,
  w: UP,
  a: LEFT,
  s: DOWN,
  d: RIGHT,
  W: UP,
  A: LEFT,
  S: DOWN,
  D: RIGHT,
};

/** Minimum travel before a touch counts as a swipe rather than a tap. */
const SWIPE_THRESHOLD = 24;

export function SnakeBoard() {
  const [state, setState] = useState<SnakeState>(createInitialState);

  /**
   * The animation loop reads the newest state without being re-created every
   * frame, so it lives in a ref that mirrors the React state.
   */
  const stateRef = useRef(state);

  const highScore = Number(
    useSyncExternalStore(
      scoreStore.subscribe,
      scoreStore.getSnapshot,
      scoreStore.getServerSnapshot,
    ),
  );

  /** Single writer for game state: keeps the ref and React in step. */
  const update = useCallback((next: (prev: SnakeState) => SnakeState) => {
    const value = next(stateRef.current);
    if (value === stateRef.current) return;
    stateRef.current = value;
    setState(value);
  }, []);

  /**
   * The best at the moment this run began — the bar a "new best" must clear.
   * State rather than a ref because the game-over copy renders from it, and
   * read from the store rather than the render so it is never stale.
   */
  const [bestAtRunStart, setBestAtRunStart] = useState(0);

  const start = useCallback(() => {
    setBestAtRunStart(Number(scoreStore.getSnapshot()));
    stateRef.current = { ...createInitialState(), status: "running" };
    setState(stateRef.current);
  }, []);

  const togglePause = useCallback(() => {
    update((prev) =>
      prev.status === "running"
        ? { ...prev, status: "paused" }
        : prev.status === "paused"
          ? { ...prev, status: "running" }
          : prev,
    );
  }, [update]);

  // The clock. A fixed-timestep accumulator means the snake moves at the same
  // speed on a 60Hz and a 120Hz display.
  useEffect(() => {
    if (state.status !== "running") return;

    let frame = 0;
    let last = performance.now();
    let accumulated = 0;

    const loop = (now: number) => {
      accumulated += now - last;
      last = now;

      let next = stateRef.current;
      let interval = tickInterval(next.score);
      let ticks = 0;

      // Cap catch-up work so a backgrounded tab can't stall on resume.
      while (accumulated >= interval && next.status === "running" && ticks < 5) {
        accumulated -= interval;
        next = step(next);
        interval = tickInterval(next.score);
        ticks++;
      }

      if (next !== stateRef.current) {
        // Submit every tick, not just on death, so BEST climbs with the run
        // instead of sitting stale until the player crashes. The store ignores
        // anything that isn't an improvement and only notifies on a new best.
        scoreStore.submit(next.score);
        stateRef.current = next;
        setState(next);
      }

      frame = requestAnimationFrame(loop);
    };

    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [state.status]);

  // Keyboard: arrows or WASD to steer, space to start/pause.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const direction = KEY_DIRECTIONS[event.key];

      if (direction) {
        event.preventDefault(); // stop arrow keys scrolling the page
        update((prev) => turn(prev, direction));
        return;
      }

      if (event.key === " " || event.key === "Enter") {
        event.preventDefault();
        const status = stateRef.current.status;
        if (status === "idle" || status === "over") start();
        else togglePause();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [start, togglePause, update]);

  // Pause rather than let the snake run on while the tab is hidden.
  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden) {
        update((prev) =>
          prev.status === "running" ? { ...prev, status: "paused" } : prev,
        );
      }
    };

    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [update]);

  // Touch: swipe to steer.
  const touchStart = useRef<{ x: number; y: number } | null>(null);

  const onTouchStart = (event: React.TouchEvent) => {
    const t = event.changedTouches[0];
    touchStart.current = { x: t.clientX, y: t.clientY };
  };

  const onTouchEnd = (event: React.TouchEvent) => {
    const origin = touchStart.current;
    if (!origin) return;
    touchStart.current = null;

    const t = event.changedTouches[0];
    const dx = t.clientX - origin.x;
    const dy = t.clientY - origin.y;

    if (Math.abs(dx) < SWIPE_THRESHOLD && Math.abs(dy) < SWIPE_THRESHOLD) return;

    const direction =
      Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? RIGHT : LEFT) : dy > 0 ? DOWN : UP;
    update((prev) => turn(prev, direction));
  };

  const cellSize = 100 / GRID;
  const isOverlaid = state.status !== "running";

  const overlay =
    state.status === "idle"
      ? { title: "Ready", body: "Arrows or WASD to steer.", cta: "Start" }
      : state.status === "paused"
        ? { title: "Paused", body: "Space to resume.", cta: "Resume" }
        : state.status === "over"
          ? {
              title: "Game Over",
              body:
                state.score > bestAtRunStart
                  ? `New best: ${state.score}.`
                  : `You scored ${state.score}.`,
              cta: "Play Again",
            }
          : null;

  return (
    <div className="flex flex-col items-center gap-6">
      {/* Scores */}
      <dl className="flex w-full max-w-md items-center justify-between">
        <div className="text-center">
          <dt className="font-arcade text-[8px] tracking-widest text-ink-dim">
            SCORE
          </dt>
          <dd className="mt-2 font-body text-4xl font-bold tabular-nums text-neon-cyan">
            {state.score}
          </dd>
        </div>
        <div className="text-center">
          <dt className="font-arcade text-[8px] tracking-widest text-ink-dim">
            BEST
          </dt>
          <dd className="mt-2 font-body text-4xl font-bold tabular-nums text-neon-gold">
            {highScore}
          </dd>
        </div>
      </dl>

      {/* Board */}
      <div
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
        aria-label={`Snake board, ${GRID} by ${GRID}. Score ${state.score}.`}
        className="relative aspect-square w-full max-w-md touch-none overflow-hidden rounded-lg border-2 border-neon-cyan/30 bg-void/80"
        style={{
          backgroundImage:
            "linear-gradient(to right, rgba(5,217,232,0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(5,217,232,0.08) 1px, transparent 1px)",
          backgroundSize: `${cellSize}% ${cellSize}%`,
        }}
      >
        {/* Food */}
        <span
          className="absolute rounded-full bg-neon-pink shadow-[0_0_14px_4px_#FF2A6D] animate-pulse-glow"
          style={{
            left: `${state.food.x * cellSize}%`,
            top: `${state.food.y * cellSize}%`,
            width: `${cellSize}%`,
            height: `${cellSize}%`,
          }}
        />

        {/* Snake — head brightest, fading toward the tail */}
        {state.snake.map((segment, i) => {
          const isHead = i === 0;
          const fade = 1 - Math.min(i / (state.snake.length + 4), 0.65);
          return (
            <span
              key={`${segment.x}-${segment.y}-${i}`}
              className={`absolute ${isHead ? "rounded-md" : "rounded-sm"}`}
              style={{
                left: `${segment.x * cellSize}%`,
                top: `${segment.y * cellSize}%`,
                width: `${cellSize}%`,
                height: `${cellSize}%`,
                backgroundColor: isHead
                  ? "var(--color-neon-mint)"
                  : "var(--color-neon-cyan)",
                opacity: fade,
                boxShadow: isHead ? "0 0 12px 3px #4DEEEA" : "0 0 6px #05D9E8",
              }}
            />
          );
        })}

        {/* Idle / paused / game over */}
        {overlay && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-void/85 backdrop-blur-sm">
            <p className="font-display text-2xl font-black uppercase tracking-widest text-neon-cyan text-glow-soft">
              {overlay.title}
            </p>
            <p className="text-sm text-ink/75">{overlay.body}</p>
            <button
              type="button"
              onClick={state.status === "paused" ? togglePause : start}
              className="mt-2 rounded-md border-2 border-neon-gold/70 bg-neon-gold/10 px-7 py-2.5 font-display text-sm font-bold uppercase tracking-[0.2em] text-neon-gold transition-all hover:bg-neon-gold/20"
            >
              {overlay.cta}
            </button>
          </div>
        )}
      </div>

      {/* Announced to screen readers; the board itself can't be played by ear */}
      <p role="status" aria-live="polite" className="sr-only">
        {state.status === "over"
          ? `Game over. Final score ${state.score}.`
          : state.status === "running"
            ? `Score ${state.score}.`
            : overlay?.title}
      </p>

      <p className="text-center text-sm text-ink-dim">
        {isOverlaid ? "Space" : "Arrows / WASD"} to play
        <span className="mx-2 text-ink-dim/40">·</span>
        swipe on touch
      </p>
    </div>
  );
}
