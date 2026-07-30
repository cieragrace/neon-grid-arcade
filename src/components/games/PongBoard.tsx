"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  createRecordStore,
  parseRecord,
  type GameRecord,
} from "@/lib/game-record";
import {
  BALL_R,
  CPU_X,
  DIFFICULTY_BLURB,
  DIFFICULTY_LABEL,
  HEIGHT,
  PADDLE_H,
  PADDLE_W,
  PLAYER_X,
  WIDTH,
  WIN_SCORE,
  createInitialState,
  rallyHeat,
  startMatch,
  step,
  type Difficulty,
  type PongState,
} from "@/lib/pong";

const recordStore = createRecordStore("nga:pong:record");

const DIFFICULTIES: Difficulty[] = ["rookie", "pro", "ruthless"];

/**
 * Physics runs at a fixed 120Hz regardless of display refresh rate. Fixed-step
 * integration is what makes the collision checks in the engine safe, and it
 * means the game plays identically on a 60Hz laptop and a 120Hz phone.
 */
const FIXED_DT = 1 / 120;
/** Catch-up cap, so a backgrounded tab doesn't simulate a minute on resume. */
const MAX_STEPS = 8;

const TRAIL_LENGTH = 12;

/** Only the fields the DOM chrome renders. Everything else stays in the ref. */
interface Hud {
  status: PongState["status"];
  playerScore: number;
  cpuScore: number;
}

const toHud = (state: PongState): Hud => ({
  status: state.status,
  playerScore: state.playerScore,
  cpuScore: state.cpuScore,
});

/** Deterministic, so the prerender and the client's first paint agree. */
const INITIAL_HUD: Hud = toHud(createInitialState());

const sameHud = (a: Hud, b: Hud) =>
  a.status === b.status &&
  a.playerScore === b.playerScore &&
  a.cpuScore === b.cpuScore;

/** Palette, read from the CSS tokens so globals.css stays the source of truth. */
interface Palette {
  player: string;
  cpu: string;
  ball: string;
  line: string;
}

const FALLBACK_PALETTE: Palette = {
  player: "#ffb627",
  cpu: "#05d9e8",
  ball: "#f4eaff",
  line: "#b39ad6",
};

function readPalette(): Palette {
  if (typeof window === "undefined") return FALLBACK_PALETTE;

  const styles = getComputedStyle(document.documentElement);
  const token = (name: string, fallback: string) =>
    styles.getPropertyValue(name).trim() || fallback;

  return {
    player: token("--color-neon-gold", FALLBACK_PALETTE.player),
    cpu: token("--color-neon-cyan", FALLBACK_PALETTE.cpu),
    ball: token("--color-ink", FALLBACK_PALETTE.ball),
    line: token("--color-ink-dim", FALLBACK_PALETTE.line),
  };
}

const UP_KEYS = new Set(["ArrowUp", "w", "W"]);
const DOWN_KEYS = new Set(["ArrowDown", "s", "S"]);

export function PongBoard() {
  const [difficulty, setDifficulty] = useState<Difficulty>("pro");

  /**
   * The simulation lives in a ref, not in React state.
   *
   * At 120Hz a setState per tick would push ~120 renders a second through the
   * tree for pixels that canvas draws directly. React only hears about the
   * handful of values the surrounding DOM actually shows.
   */
  const stateRef = useRef<PongState>(createInitialState());
  const [hud, setHud] = useState<Hud>(INITIAL_HUD);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const paletteRef = useRef<Palette>(FALLBACK_PALETTE);
  const trailRef = useRef<{ x: number; y: number }[]>([]);
  const reducedMotionRef = useRef(false);

  // Input, in refs: the loop reads them every frame and none of them should
  // cause a render on their own.
  const directionRef = useRef<-1 | 0 | 1>(0);
  const pointerYRef = useRef<number | null>(null);
  const difficultyRef = useRef(difficulty);

  // Mirrored into a ref in an effect rather than during render: the loop needs
  // the newest value every frame without being torn down and rebuilt for it.
  useEffect(() => {
    difficultyRef.current = difficulty;
  }, [difficulty]);

  const recordJson = useSyncExternalStore(
    recordStore.subscribe,
    recordStore.getSnapshot,
    recordStore.getServerSnapshot,
  );
  const record: GameRecord = useMemo(
    () => parseRecord(recordJson),
    [recordJson],
  );

  const commit = useCallback((next: PongState) => {
    const previous = stateRef.current;
    stateRef.current = next;

    // The one place a match can end, so the tally can only be written once.
    if (previous.status !== "over" && next.status === "over") {
      const current = parseRecord(recordStore.getSnapshot());
      recordStore.save({
        ...current,
        wins: current.wins + (next.playerScore > next.cpuScore ? 1 : 0),
        losses: current.losses + (next.cpuScore > next.playerScore ? 1 : 0),
      });
    }

    setHud((prev) => {
      const value = toHud(next);
      return sameHud(prev, value) ? prev : value;
    });
  }, []);

  const start = useCallback(() => {
    trailRef.current = [];
    commit(startMatch());
  }, [commit]);

  const togglePause = useCallback(() => {
    const current = stateRef.current;
    if (current.status === "running" || current.status === "serving") {
      commit({ ...current, status: "paused" });
    } else if (current.status === "paused") {
      // Resume into the serve pause rather than mid-flight if the ball was
      // waiting; `serveIn` still holds whatever was left on the clock.
      commit({ ...current, status: current.serveIn > 0 ? "serving" : "running" });
    }
  }, [commit]);

  /* ---------------------------------------------------------------------
     Setup: palette, motion preference, canvas backing store
     --------------------------------------------------------------------- */

  useEffect(() => {
    paletteRef.current = readPalette();

    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    reducedMotionRef.current = motion.matches;

    const onMotionChange = (event: MediaQueryListEvent) => {
      reducedMotionRef.current = event.matches;
      if (event.matches) trailRef.current = [];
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

    const draw = () => {
      const state = stateRef.current;
      const palette = paletteRef.current;
      const reduced = reducedMotionRef.current;

      // World units in, device pixels out — every draw call below is in court
      // coordinates and the transform handles scale and DPR.
      const scale = canvas.width / WIDTH;
      ctx.setTransform(scale, 0, 0, canvas.height / HEIGHT, 0, 0);
      ctx.clearRect(0, 0, WIDTH, HEIGHT);

      // Centre line
      ctx.save();
      ctx.strokeStyle = palette.line;
      ctx.globalAlpha = 0.28;
      ctx.lineWidth = 0.8;
      ctx.setLineDash([4, 5]);
      ctx.beginPath();
      ctx.moveTo(WIDTH / 2, 0);
      ctx.lineTo(WIDTH / 2, HEIGHT);
      ctx.stroke();
      ctx.restore();

      const heat = rallyHeat(state);

      // Ball trail. Pure decoration, so it goes when motion is reduced.
      if (!reduced) {
        const trail = trailRef.current;
        for (let i = 0; i < trail.length; i++) {
          const point = trail[i];
          const fade = (i + 1) / (trail.length + 1);
          ctx.save();
          ctx.globalAlpha = fade * 0.4;
          ctx.fillStyle = palette.ball;
          ctx.beginPath();
          ctx.arc(point.x, point.y, BALL_R * fade * 0.9, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      const paddle = (x: number, y: number, color: string) => {
        ctx.save();
        ctx.fillStyle = color;
        ctx.shadowColor = color;
        ctx.shadowBlur = reduced ? 0 : 10;
        ctx.beginPath();
        ctx.roundRect(x, y - PADDLE_H / 2, PADDLE_W, PADDLE_H, PADDLE_W / 2);
        ctx.fill();
        ctx.restore();
      };

      paddle(PLAYER_X, state.playerY, palette.player);
      paddle(CPU_X, state.cpuY, palette.cpu);

      // Ball. It burns hotter as the rally speeds up.
      if (state.status !== "idle" && state.status !== "over") {
        ctx.save();
        ctx.fillStyle = palette.ball;
        ctx.shadowColor = heat > 0.55 ? palette.player : palette.cpu;
        ctx.shadowBlur = reduced ? 0 : 8 + heat * 16;
        ctx.globalAlpha = state.status === "serving" ? 0.55 : 1;
        ctx.beginPath();
        ctx.arc(state.ball.x, state.ball.y, BALL_R, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    };

    const loop = (now: number) => {
      accumulated += now - last;
      last = now;

      const state = stateRef.current;
      const live = state.status === "running" || state.status === "serving";

      if (!live) {
        accumulated = 0;
      } else {
        let next = state;
        let steps = 0;

        while (accumulated >= FIXED_DT * 1000 && steps < MAX_STEPS) {
          accumulated -= FIXED_DT * 1000;
          next = step(
            next,
            FIXED_DT,
            { direction: directionRef.current, targetY: pointerYRef.current },
            difficultyRef.current,
          );
          steps++;
        }

        // Overloaded frame: drop the backlog instead of letting it grow into a
        // spiral of ever-longer catch-up work.
        if (steps === MAX_STEPS) accumulated = 0;

        if (next !== state) {
          if (!reducedMotionRef.current && next.status === "running") {
            trailRef.current = [
              ...trailRef.current,
              { x: next.ball.x, y: next.ball.y },
            ].slice(-TRAIL_LENGTH);
          }
          commit(next);
        }
      }

      draw();
      frame = requestAnimationFrame(loop);
    };

    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [commit]);

  /* ---------------------------------------------------------------------
     Input
     --------------------------------------------------------------------- */

  useEffect(() => {
    const held = new Set<string>();

    const applyDirection = () => {
      const up = [...held].some((key) => UP_KEYS.has(key));
      const down = [...held].some((key) => DOWN_KEYS.has(key));
      directionRef.current = up === down ? 0 : up ? -1 : 1;
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (UP_KEYS.has(event.key) || DOWN_KEYS.has(event.key)) {
        event.preventDefault(); // arrows would scroll the page
        held.add(event.key);
        // Hands on the keyboard means the pointer is no longer steering.
        pointerYRef.current = null;
        applyDirection();
        return;
      }

      if (event.key === " " || event.key === "Enter") {
        event.preventDefault();
        const status = stateRef.current.status;
        if (status === "idle" || status === "over") start();
        else togglePause();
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
  }, [start, togglePause]);

  // A hidden tab shouldn't play on without its player.
  useEffect(() => {
    const onVisibility = () => {
      if (!document.hidden) return;
      const status = stateRef.current.status;
      if (status === "running" || status === "serving") {
        commit({ ...stateRef.current, status: "paused" });
      }
    };

    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [commit]);

  const trackPointer = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.height === 0) return;
    pointerYRef.current = ((event.clientY - rect.top) / rect.height) * HEIGHT;
  };

  const releasePointer = () => {
    pointerYRef.current = null;
  };

  /* ---------------------------------------------------------------------
     Chrome
     --------------------------------------------------------------------- */

  const changeDifficulty = (next: Difficulty) => {
    setDifficulty(next);
    trailRef.current = [];
    commit(createInitialState());
  };

  const playerWon = hud.playerScore > hud.cpuScore;
  const matchPoint =
    hud.status !== "over" &&
    (hud.playerScore === WIN_SCORE - 1 || hud.cpuScore === WIN_SCORE - 1);

  const overlay =
    hud.status === "idle"
      ? {
          title: "Ready",
          body: `First to ${WIN_SCORE}. Arrows or W/S to move.`,
          cta: "Start",
        }
      : hud.status === "paused"
        ? { title: "Paused", body: "Space to resume.", cta: "Resume" }
        : hud.status === "over"
          ? {
              title: playerWon ? "You Win" : "CPU Wins",
              body: `${hud.playerScore}–${hud.cpuScore} on ${DIFFICULTY_LABEL[difficulty]}.`,
              cta: "Play Again",
            }
          : null;

  const announcement =
    hud.status === "over"
      ? `Match over. ${playerWon ? "You win" : "CPU wins"}, ${hud.playerScore} to ${hud.cpuScore}.`
      : hud.status === "paused"
        ? "Paused."
        : `You ${hud.playerScore}, CPU ${hud.cpuScore}.${matchPoint ? " Match point." : ""}`;

  return (
    <div className="flex flex-col items-center gap-6">
      {/* Opponent */}
      <fieldset className="w-full max-w-md">
        <legend className="mb-3 w-full text-center font-arcade text-[9px] tracking-widest text-ink-dim">
          OPPONENT
        </legend>
        <div className="flex gap-2">
          {DIFFICULTIES.map((level) => {
            const active = level === difficulty;
            return (
              <button
                key={level}
                type="button"
                onClick={() => changeDifficulty(level)}
                aria-pressed={active}
                title={DIFFICULTY_BLURB[level]}
                className={`flex-1 rounded-md border px-3 py-2.5 font-display text-xs font-bold uppercase tracking-widest transition-all ${
                  active
                    ? "border-neon-gold bg-neon-gold/15 text-neon-gold text-glow-soft"
                    : "border-white/15 bg-abyss/60 text-ink-dim hover:border-white/35 hover:text-ink"
                }`}
              >
                {DIFFICULTY_LABEL[level]}
              </button>
            );
          })}
        </div>
        <p className="mt-2 text-center text-sm text-ink-dim/80">
          {DIFFICULTY_BLURB[difficulty]}
        </p>
      </fieldset>

      {/* Score */}
      <dl className="flex w-full max-w-2xl items-end justify-between px-2">
        <div className="text-center">
          <dt className="font-arcade text-[8px] tracking-widest text-ink-dim">
            YOU
          </dt>
          <dd className="mt-2 font-body text-4xl font-bold tabular-nums text-neon-gold">
            {hud.playerScore}
          </dd>
        </div>

        <p
          className={`pb-2 font-display text-xs font-bold uppercase tracking-[0.2em] ${
            matchPoint ? "text-neon-pink text-glow-soft" : "text-ink-dim/50"
          }`}
        >
          {matchPoint ? "Match Point" : `First to ${WIN_SCORE}`}
        </p>

        <div className="text-center">
          <dt className="font-arcade text-[8px] tracking-widest text-ink-dim">
            CPU
          </dt>
          <dd className="mt-2 font-body text-4xl font-bold tabular-nums text-neon-cyan">
            {hud.cpuScore}
          </dd>
        </div>
      </dl>

      {/* Court */}
      <div
        className="relative aspect-[5/3] w-full max-w-2xl overflow-hidden rounded-lg border-2 border-neon-gold/25 bg-void/80"
        style={{
          backgroundImage:
            "linear-gradient(to right, rgba(255,182,39,0.05) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,182,39,0.05) 1px, transparent 1px)",
          backgroundSize: "5% 8.333%",
        }}
      >
        <canvas
          ref={canvasRef}
          onPointerMove={trackPointer}
          onPointerDown={trackPointer}
          onPointerLeave={releasePointer}
          onPointerCancel={releasePointer}
          role="img"
          aria-label={`Pong court. You ${hud.playerScore}, CPU ${hud.cpuScore}.`}
          className="h-full w-full touch-none"
        />

        {overlay && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-void/85 backdrop-blur-sm">
            <p
              className={`font-display text-2xl font-black uppercase tracking-widest text-glow-soft ${
                hud.status === "over" && !playerWon
                  ? "text-neon-cyan"
                  : "text-neon-gold"
              }`}
            >
              {overlay.title}
            </p>
            <p className="text-sm text-ink/75">{overlay.body}</p>
            <button
              type="button"
              onClick={hud.status === "paused" ? togglePause : start}
              className="mt-2 rounded-md border-2 border-neon-gold/70 bg-neon-gold/10 px-7 py-2.5 font-display text-sm font-bold uppercase tracking-[0.2em] text-neon-gold transition-all hover:bg-neon-gold/20"
            >
              {overlay.cta}
            </button>
          </div>
        )}
      </div>

      {/* The court is drawn, not readable — this is the game for a screen reader */}
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>

      <p className="text-center text-sm text-ink-dim">
        {hud.status === "idle" || hud.status === "over" || hud.status === "paused"
          ? "Space"
          : "Arrows / W · S"}{" "}
        to play
        <span className="mx-2 text-ink-dim/40">·</span>
        drag on touch
      </p>

      {/* Matches won */}
      <dl className="grid w-full max-w-md grid-cols-2 gap-3 border-t border-white/10 pt-6">
        {(
          [
            ["Matches Won", record.wins, "text-neon-gold"],
            ["Lost", record.losses, "text-neon-cyan"],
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
