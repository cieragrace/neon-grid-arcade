/**
 * Pong rules and physics.
 *
 * Same shape as the other cabinets: pure functions over immutable state, no
 * React, no timers, no canvas. The component owns the clock and the pixels;
 * this file owns the world.
 *
 * The world is a fixed 200×120 unit court, independent of how many pixels it
 * is eventually drawn into. Physics in device pixels would mean a ball that
 * travels faster on a large monitor than on a phone.
 */

export interface Vec {
  readonly x: number;
  readonly y: number;
}

export type PongStatus = "idle" | "serving" | "running" | "paused" | "over";

export interface Ball {
  readonly x: number;
  readonly y: number;
  readonly vx: number;
  readonly vy: number;
}

/**
 * What the player is asking for this tick.
 *
 * `direction` is keyboard (held key, -1 up / +1 down). `targetY` is pointer or
 * touch — an absolute court position to chase. A pointer wins when both are
 * present, since it can only be set by an active gesture.
 */
export interface PongInput {
  readonly direction: -1 | 0 | 1;
  readonly targetY: number | null;
}

/** The CPU's committed plan for the current rally. */
interface CpuPlan {
  /** Which rally hit this plan was made for, so it is recomputed once per hit. */
  readonly forHit: number;
  readonly targetY: number;
}

export interface PongState {
  readonly ball: Ball;
  /** Paddle centres. */
  readonly playerY: number;
  readonly cpuY: number;
  readonly playerScore: number;
  readonly cpuScore: number;
  readonly status: PongStatus;
  /** Seconds left on the serve pause. */
  readonly serveIn: number;
  /** Which way the pending serve travels: -1 toward the player, +1 toward CPU. */
  readonly serveToward: -1 | 1;
  /** Paddle contacts this rally — drives the speed ramp and the CPU replan. */
  readonly rallyHits: number;
  readonly cpuPlan: CpuPlan | null;
  /** Last thing that happened, for the renderer to flash on. Not gameplay. */
  readonly lastHit: "player" | "cpu" | "wall" | null;
}

/* --------------------------------------------------------------------------
   Court
   -------------------------------------------------------------------------- */

export const WIDTH = 200;
export const HEIGHT = 120;

export const PADDLE_H = 22;
export const PADDLE_W = 3.5;
export const BALL_R = 2;

/** Left face of each paddle. */
export const PLAYER_X = 7;
export const CPU_X = WIDTH - 7 - PADDLE_W;

export const WIN_SCORE = 7;

const PLAYER_SPEED = 105; // units per second
const SERVE_SPEED = 78;
const MAX_SPEED = 190;
/** Every paddle contact makes the rally a little faster. */
const SPEED_GAIN = 1.045;
/** Steepest angle a paddle can send the ball away at, from horizontal. */
const MAX_BOUNCE = (60 * Math.PI) / 180;
const SERVE_PAUSE = 0.9;

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

const clampPaddle = (y: number) =>
  clamp(y, PADDLE_H / 2, HEIGHT - PADDLE_H / 2);

/* --------------------------------------------------------------------------
   Difficulty
   -------------------------------------------------------------------------- */

export type Difficulty = "rookie" | "pro" | "ruthless";

interface DifficultyConfig {
  /** Paddle units per second. Below the ball's top speed is what makes it beatable. */
  readonly speed: number;
  /**
   * Half-width of the aim error, in court units, drawn once per rally hit.
   *
   * Must exceed CATCH_TOLERANCE to produce a miss at all: the CPU predicts the
   * crossing exactly, so an error inside the paddle's own reach still returns
   * the ball. A "sloppy" opponent whose slop is smaller than its paddle is not
   * sloppy — it is perfect and slow, which reads as unfair rather than easy.
   */
  readonly error: number;
  /**
   * How far across the court the ball must come before the CPU commits to a
   * prediction. Later means it reacts late to a fast return.
   */
  readonly reactAt: number;
}

/** How far off centre the ball can land and still be returned. */
export const CATCH_TOLERANCE = PADDLE_H / 2 + BALL_R;

const DIFFICULTY: Record<Difficulty, DifficultyConfig> = {
  rookie: { speed: 55, error: CATCH_TOLERANCE * 2, reactAt: 0.5 },
  pro: { speed: 92, error: CATCH_TOLERANCE * 1.25, reactAt: 0.25 },
  ruthless: { speed: 150, error: CATCH_TOLERANCE * 0.2, reactAt: 0 },
};

export const DIFFICULTY_LABEL: Record<Difficulty, string> = {
  rookie: "Rookie",
  pro: "Pro",
  ruthless: "Ruthless",
};

export const DIFFICULTY_BLURB: Record<Difficulty, string> = {
  rookie: "Slow paddle, sloppy aim. It will miss on its own.",
  pro: "Reads the bounce early and mostly gets there.",
  ruthless: "Solves the angle on contact and outruns the ball.",
};

/* --------------------------------------------------------------------------
   State
   -------------------------------------------------------------------------- */

/**
 * Deliberately deterministic — no randomness until the first serve launches.
 * The component prerenders on the server, and a random opening position would
 * differ between that render and the client's first paint.
 */
export function createInitialState(): PongState {
  return {
    ball: { x: WIDTH / 2, y: HEIGHT / 2, vx: 0, vy: 0 },
    playerY: HEIGHT / 2,
    cpuY: HEIGHT / 2,
    playerScore: 0,
    cpuScore: 0,
    status: "idle",
    serveIn: SERVE_PAUSE,
    serveToward: -1,
    rallyHits: 0,
    cpuPlan: null,
    lastHit: null,
  };
}

export function startMatch(): PongState {
  return { ...createInitialState(), status: "serving" };
}

/* --------------------------------------------------------------------------
   Physics
   -------------------------------------------------------------------------- */

/** Launches the ball from the centre spot at a shallow, playable angle. */
function serve(toward: -1 | 1, random: () => number): Ball {
  // ±35° off horizontal, never flat: a purely horizontal serve is a boring
  // rally that both paddles solve without moving.
  const spread = (35 * Math.PI) / 180;
  const angle = (random() * 2 - 1) * spread;
  const steer = Math.abs(angle) < 0.12 ? 0.12 * Math.sign(angle || 1) : angle;

  return {
    x: WIDTH / 2,
    y: HEIGHT / 2,
    vx: Math.cos(steer) * SERVE_SPEED * toward,
    vy: Math.sin(steer) * SERVE_SPEED,
  };
}

/**
 * Sends the ball away from a paddle.
 *
 * Angle comes from *where* on the paddle it landed, not from the incoming
 * angle — the classic Pong trick that turns a paddle into an aiming device
 * rather than a mirror. Speed ramps a little on every contact.
 */
function bounceOffPaddle(ball: Ball, paddleY: number, toward: -1 | 1): Ball {
  const offset = clamp((ball.y - paddleY) / (PADDLE_H / 2), -1, 1);
  const angle = offset * MAX_BOUNCE;

  const speed = Math.min(
    Math.hypot(ball.vx, ball.vy) * SPEED_GAIN,
    MAX_SPEED,
  );

  return {
    ...ball,
    vx: Math.cos(angle) * speed * toward,
    vy: Math.sin(angle) * speed,
  };
}

/**
 * Where the ball will cross a vertical plane, accounting for wall bounces.
 *
 * Rather than simulating the bounces, it folds the straight-line position back
 * into the court: the path is a reflection, so a triangle wave over 2×HEIGHT
 * gives the same answer in constant time.
 */
export function predictCrossing(ball: Ball, planeX: number): number {
  if (ball.vx === 0) return ball.y;

  const time = (planeX - ball.x) / ball.vx;
  if (time <= 0) return ball.y;

  const travel = ball.y + ball.vy * time;
  const span = HEIGHT - 2 * BALL_R;
  const period = 2 * span;

  const folded = (((travel - BALL_R) % period) + period) % period;
  return BALL_R + (folded > span ? period - folded : folded);
}

/** Moves the player's paddle from whichever input is live. */
function movePlayer(state: PongState, input: PongInput, dt: number): number {
  if (input.targetY !== null) {
    // Pointer: chase, but no faster than the paddle can actually travel, so
    // dragging the mouse across the court isn't a teleport.
    const delta = clamp(
      input.targetY - state.playerY,
      -PLAYER_SPEED * dt,
      PLAYER_SPEED * dt,
    );
    return clampPaddle(state.playerY + delta);
  }

  return clampPaddle(state.playerY + input.direction * PLAYER_SPEED * dt);
}

/** Moves the CPU paddle toward its plan for this rally. */
function moveCpu(
  state: PongState,
  config: DifficultyConfig,
  dt: number,
  random: () => number,
): { cpuY: number; cpuPlan: CpuPlan | null } {
  const { ball } = state;
  const incoming = ball.vx > 0;

  // Ball heading away: drift back toward the middle, the neutral position.
  if (!incoming) {
    const delta = clamp(
      HEIGHT / 2 - state.cpuY,
      -config.speed * 0.55 * dt,
      config.speed * 0.55 * dt,
    );
    return { cpuY: clampPaddle(state.cpuY + delta), cpuPlan: null };
  }

  const crossed = ball.x >= WIDTH * config.reactAt;
  let plan = state.cpuPlan;

  if (crossed && (plan === null || plan.forHit !== state.rallyHits)) {
    const aim = predictCrossing(ball, CPU_X);
    // One error draw per rally hit, not per tick — a fresh number every frame
    // would average out to a perfect read.
    const miss = (random() * 2 - 1) * config.error;
    plan = { forHit: state.rallyHits, targetY: clampPaddle(aim + miss) };
  }

  if (plan === null) return { cpuY: state.cpuY, cpuPlan: null };

  const delta = clamp(
    plan.targetY - state.cpuY,
    -config.speed * dt,
    config.speed * dt,
  );
  return { cpuY: clampPaddle(state.cpuY + delta), cpuPlan: plan };
}

/**
 * Advances the world by `dt` seconds.
 *
 * Callers drive this at a fixed small timestep, which is what keeps collision
 * detection honest: at 120Hz the ball moves at most ~1.6 units per step, well
 * under the 3.5-unit paddle width, so it can never tunnel through a paddle and
 * discrete overlap checks are enough. Swept collision would be the alternative
 * if the step were allowed to grow.
 *
 * `random` is injected so a match can be replayed deterministically in a test.
 */
export function step(
  state: PongState,
  dt: number,
  input: PongInput,
  difficulty: Difficulty,
  random: () => number = Math.random,
): PongState {
  if (state.status === "serving") {
    const serveIn = state.serveIn - dt;
    const playerY = movePlayer(state, input, dt);

    if (serveIn > 0) return { ...state, serveIn, playerY, lastHit: null };

    return {
      ...state,
      playerY,
      ball: serve(state.serveToward, random),
      status: "running",
      serveIn: 0,
      rallyHits: 0,
      cpuPlan: null,
      lastHit: null,
    };
  }

  if (state.status !== "running") return state;

  const config = DIFFICULTY[difficulty];
  const playerY = movePlayer(state, input, dt);
  const { cpuY, cpuPlan } = moveCpu(state, config, dt, random);

  let { x, y, vx, vy } = state.ball;
  let rallyHits = state.rallyHits;
  let lastHit: PongState["lastHit"] = null;

  x += vx * dt;
  y += vy * dt;

  // Walls
  if (y - BALL_R < 0) {
    y = BALL_R;
    vy = -vy;
    lastHit = "wall";
  } else if (y + BALL_R > HEIGHT) {
    y = HEIGHT - BALL_R;
    vy = -vy;
    lastHit = "wall";
  }

  // Paddles. The second half of each condition — the ball is still in front of
  // the paddle's back edge — stops a ball that already got past from being
  // batted back out from behind.
  const playerFace = PLAYER_X + PADDLE_W;
  if (
    vx < 0 &&
    x - BALL_R <= playerFace &&
    x >= PLAYER_X &&
    Math.abs(y - playerY) <= PADDLE_H / 2 + BALL_R
  ) {
    x = playerFace + BALL_R;
    ({ vx, vy } = bounceOffPaddle({ x, y, vx, vy }, playerY, 1));
    rallyHits += 1;
    lastHit = "player";
  } else if (
    vx > 0 &&
    x + BALL_R >= CPU_X &&
    x <= CPU_X + PADDLE_W &&
    Math.abs(y - cpuY) <= PADDLE_H / 2 + BALL_R
  ) {
    x = CPU_X - BALL_R;
    ({ vx, vy } = bounceOffPaddle({ x, y, vx, vy }, cpuY, -1));
    rallyHits += 1;
    lastHit = "cpu";
  }

  // Point
  const scoredByCpu = x + BALL_R < 0;
  const scoredByPlayer = x - BALL_R > WIDTH;

  if (scoredByCpu || scoredByPlayer) {
    const playerScore = state.playerScore + (scoredByPlayer ? 1 : 0);
    const cpuScore = state.cpuScore + (scoredByCpu ? 1 : 0);
    const decided = playerScore >= WIN_SCORE || cpuScore >= WIN_SCORE;

    return {
      ...state,
      ball: { x: WIDTH / 2, y: HEIGHT / 2, vx: 0, vy: 0 },
      playerY,
      cpuY,
      playerScore,
      cpuScore,
      status: decided ? "over" : "serving",
      serveIn: SERVE_PAUSE,
      // Serve toward whoever just conceded — the loser of the point gets the
      // ball coming at them, so nobody serves themselves an ace.
      serveToward: scoredByCpu ? -1 : 1,
      rallyHits: 0,
      cpuPlan: null,
      lastHit: null,
    };
  }

  return {
    ...state,
    ball: { x, y, vx, vy },
    playerY,
    cpuY,
    rallyHits,
    cpuPlan,
    lastHit,
  };
}

/** Rally speed as a 0–1 fraction of the cap, for the renderer's heat glow. */
export function rallyHeat(state: PongState): number {
  const speed = Math.hypot(state.ball.vx, state.ball.vy);
  if (speed === 0) return 0;
  return clamp((speed - SERVE_SPEED) / (MAX_SPEED - SERVE_SPEED), 0, 1);
}
