/**
 * Breakout rules and physics.
 *
 * Same shape as the other cabinets: pure functions over immutable state, no
 * React, no timers, no canvas. The component owns the clock and the pixels;
 * this file owns the world.
 *
 * The world is a fixed 200×150 unit field, independent of how many pixels it
 * is eventually drawn into — physics in device pixels would mean a ball that
 * travels faster on a large monitor than on a phone.
 *
 * Two ideas do most of the work here:
 *
 * 1. Collision is an exact circle-vs-rectangle test resolved along the vector
 *    from the rectangle's nearest point to the ball's centre. Faces and
 *    corners fall out of the same expression — there is no special case for
 *    "hit the corner of a brick", which is where hand-rolled Breakouts
 *    usually go wrong and fling the ball sideways.
 *
 * 2. Discrete overlap tests are only safe while the ball cannot cross a
 *    collidable in a single step, so `step` enforces that itself: it measures
 *    the fastest ball and subdivides its own timestep until the invariant
 *    holds. Tunnelling isn't avoided by choosing a lucky frame rate, it's
 *    structurally impossible. See MAX_STEP_TRAVEL.
 */

/* --------------------------------------------------------------------------
   Field
   -------------------------------------------------------------------------- */

export const WIDTH = 200;
export const HEIGHT = 150;

export const COLS = 10;
export const BRICK_W = 18;
export const BRICK_H = 7;
/** Left edge of column 0 — the wall gutter either side. */
export const BRICK_LEFT = (WIDTH - COLS * BRICK_W) / 2;
export const BRICK_TOP = 18;

export const PADDLE_W = 30;
export const PADDLE_H = 3.5;
/** Top edge of the paddle. */
export const PADDLE_Y = HEIGHT - 12;

export const BALL_R = 1.8;

export const DROP_W = 11;
export const DROP_H = 5;

export const START_LIVES = 3;
export const MAX_BALLS = 4;

const PADDLE_SPEED = 135; // units per second
const DROP_SPEED = 44;

const BASE_SPEED = 82;
const SPEED_PER_LEVEL = 7;
const MAX_SPEED = 168;

/** Steepest angle off vertical the paddle can send the ball away at. */
const MAX_BOUNCE = (62 * Math.PI) / 180;
/** How much of the paddle's own motion is smeared into the ball's direction. */
const ENGLISH = 0.16;

/**
 * The shallowest the ball is allowed to travel, as a fraction of its speed.
 *
 * Without it a ball can settle into a near-horizontal path and skate between
 * the walls for a long, dull time — technically alive, unreachable in
 * practice. Enforced after every bounce.
 */
const MIN_VERTICAL = 0.18;

const WIDE_FACTOR = 1.6;
const WIDE_SECONDS = 12;
const SLOW_FACTOR = 0.62;
const SLOW_SECONDS = 8;

/** Chance a destroyed brick leaves something behind. */
const DROP_CHANCE = 0.14;

const BRICK_SCORE = 10;
const POWER_SCORE = 50;
/** Awarded per level on clear, scaled by how deep the run is. */
export const LEVEL_BONUS = 120;

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

/* --------------------------------------------------------------------------
   Shapes
   -------------------------------------------------------------------------- */

export interface Ball {
  readonly x: number;
  readonly y: number;
  readonly vx: number;
  readonly vy: number;
}

/**
 * A cell in the brick grid. `null` in the grid array means empty space.
 *
 * `tier` is the brick's original toughness and never changes — the renderer
 * colours by tier, so a damaged 3-brick stays the same colour and just cracks.
 */
export interface Brick {
  readonly hp: number;
  readonly tier: 1 | 2 | 3;
  readonly solid: boolean;
}

export type PowerKind = "widen" | "multiball" | "slow" | "life";

export interface Drop {
  readonly id: number;
  readonly kind: PowerKind;
  /** Centre. */
  readonly x: number;
  readonly y: number;
}

export type BreakoutStatus =
  | "idle"
  | "serving"
  | "running"
  | "paused"
  | "cleared"
  | "over";

/**
 * Things that happened during a step, for the renderer to react to.
 *
 * Gameplay never reads these — they exist so particles, flashes and (one day)
 * sound can live in the component where decoration belongs, without the
 * component having to diff two states to work out what changed.
 *
 * They are per-step and transient: each `step` returns only its own.
 */
export type BreakoutEvent =
  | {
      readonly type: "brick";
      readonly x: number;
      readonly y: number;
      readonly tier: 1 | 2 | 3;
      readonly destroyed: boolean;
    }
  | { readonly type: "solid"; readonly x: number; readonly y: number }
  | { readonly type: "paddle"; readonly x: number }
  | { readonly type: "wall"; readonly x: number; readonly y: number }
  | {
      readonly type: "power";
      readonly kind: PowerKind;
      readonly x: number;
      readonly y: number;
    }
  | { readonly type: "ballLost"; readonly x: number }
  | { readonly type: "lifeLost" }
  | { readonly type: "cleared" }
  | { readonly type: "over" };

export interface BreakoutState {
  /** Flat grid, `row * COLS + col`, length `rows * COLS`. */
  readonly bricks: readonly (Brick | null)[];
  readonly rows: number;
  readonly balls: readonly Ball[];
  /** Paddle centre. */
  readonly paddleX: number;
  readonly drops: readonly Drop[];
  readonly score: number;
  readonly lives: number;
  /** 1-based, and keeps counting past the last layout — the list cycles. */
  readonly level: number;
  /** Bricks broken since the ball last touched the paddle. */
  readonly combo: number;
  readonly bestCombo: number;
  readonly status: BreakoutStatus;
  /** Seconds left on each timed power-up. */
  readonly wideFor: number;
  readonly slowFor: number;
  readonly nextDropId: number;
  readonly events: readonly BreakoutEvent[];
}

/**
 * What the player is asking for this tick.
 *
 * `direction` is keyboard (held key, -1 left / +1 right). `targetX` is pointer
 * or touch — an absolute field position to chase. A pointer wins when both are
 * present, since it can only be set by an active gesture.
 */
export interface BreakoutInput {
  readonly direction: -1 | 0 | 1;
  readonly targetX: number | null;
}

/* --------------------------------------------------------------------------
   Levels
   -------------------------------------------------------------------------- */

/**
 * Layouts as text, one character per grid cell, `COLS` wide.
 *
 * `.` empty · `1`–`3` bricks that take that many hits · `X` unbreakable.
 *
 * Written this way because a layout you can read at a glance is a layout you
 * can tune. The parser is three lines; the alternative is coordinate soup.
 */
const LEVELS: readonly (readonly string[])[] = [
  // 1 — Warm Up
  ["1111111111", "1111111111", "2222222222", "2222222222"],
  // 2 — Pyramid
  [
    "....33....",
    "...3223...",
    "..322223..",
    ".32222223.",
    "1111111111",
    "1111111111",
  ],
  // 3 — Fortress
  ["..X....X..", "3333333333", "2222222222", ".2.2..2.2.", "1111111111"],
  // 4 — Gauntlet
  [
    "3333333333",
    "3X333333X3",
    "2222222222",
    "..222222..",
    "1111111111",
    "1.1.1.1.1.",
  ],
];

export const LEVEL_NAMES = ["Warm Up", "Pyramid", "Fortress", "Gauntlet"];

export const levelName = (level: number) =>
  LEVEL_NAMES[(level - 1) % LEVEL_NAMES.length];

function parseCell(char: string): Brick | null {
  if (char === "X") return { hp: Infinity, tier: 3, solid: true };
  if (char === "1") return { hp: 1, tier: 1, solid: false };
  if (char === "2") return { hp: 2, tier: 2, solid: false };
  if (char === "3") return { hp: 3, tier: 3, solid: false };
  return null;
}

function buildLevel(level: number): {
  bricks: (Brick | null)[];
  rows: number;
} {
  const layout = LEVELS[(level - 1) % LEVELS.length];
  const bricks = layout.flatMap((row) => [...row].map(parseCell));
  return { bricks, rows: layout.length };
}

/** Ball speed for a level. Ramps, then flattens — endless, not impossible. */
export const levelSpeed = (level: number) =>
  Math.min(BASE_SPEED + (level - 1) * SPEED_PER_LEVEL, MAX_SPEED);

/* --------------------------------------------------------------------------
   Geometry
   -------------------------------------------------------------------------- */

export const brickX = (col: number) => BRICK_LEFT + col * BRICK_W;
export const brickY = (row: number) => BRICK_TOP + row * BRICK_H;

export const paddleWidth = (state: BreakoutState) =>
  state.wideFor > 0 ? PADDLE_W * WIDE_FACTOR : PADDLE_W;

const clampPaddle = (x: number, width: number) =>
  clamp(x, width / 2, WIDTH - width / 2);

/** A resolved overlap: which way to push out, and by how much. */
interface Contact {
  readonly nx: number;
  readonly ny: number;
  readonly depth: number;
}

/**
 * Exact circle-vs-axis-aligned-rectangle overlap.
 *
 * The normal is the direction from the rectangle's nearest point to the ball's
 * centre, which is what makes corners work for free: graze a brick's face and
 * the nearest point is on that face, so the normal is axis-aligned; clip its
 * corner and the nearest point *is* the corner, so the ball reflects off the
 * true diagonal rather than being snapped to an axis.
 */
function circleVsRect(
  cx: number,
  cy: number,
  r: number,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
): Contact | null {
  const nearestX = clamp(cx, rx, rx + rw);
  const nearestY = clamp(cy, ry, ry + rh);

  const dx = cx - nearestX;
  const dy = cy - nearestY;
  const distanceSq = dx * dx + dy * dy;

  // Strict: a ball resting exactly tangent to a surface is touching it, not
  // colliding with it. A bounce leaves the ball sitting at exactly that
  // distance, so `>` here would report a second contact on the very next
  // frame — harmless for the physics, but it fires a second hit event and
  // wipes the combo every single time the paddle is used.
  if (distanceSq >= r * r) return null;

  if (distanceSq > 1e-8) {
    const distance = Math.sqrt(distanceSq);
    return { nx: dx / distance, ny: dy / distance, depth: r - distance };
  }

  // Centre is inside the rectangle, so "nearest point" degenerates to the
  // centre itself and the normal above would be 0/0. Push out through the
  // closest face instead. Unreachable while the step invariant holds, but a
  // ball wedged here would otherwise never escape.
  const left = cx - rx;
  const right = rx + rw - cx;
  const top = cy - ry;
  const bottom = ry + rh - cy;
  const shallowest = Math.min(left, right, top, bottom);

  if (shallowest === left) return { nx: -1, ny: 0, depth: left + r };
  if (shallowest === right) return { nx: 1, ny: 0, depth: right + r };
  if (shallowest === top) return { nx: 0, ny: -1, depth: top + r };
  return { nx: 0, ny: 1, depth: bottom + r };
}

/** v − 2(v·n)n — the mirror of v about the surface with normal n. */
function reflect(vx: number, vy: number, nx: number, ny: number) {
  const dot = vx * nx + vy * ny;
  return { vx: vx - 2 * dot * nx, vy: vy - 2 * dot * ny };
}

/** Keeps a bounce from settling into a near-horizontal skate. */
function steepen(vx: number, vy: number) {
  const speed = Math.hypot(vx, vy);
  if (speed === 0) return { vx, vy };

  const floor = speed * MIN_VERTICAL;
  if (Math.abs(vy) >= floor) return { vx, vy };

  const steeredY = floor * (vy < 0 ? -1 : 1);
  // Rebuild vx from what's left of the speed budget so the ball doesn't
  // silently accelerate every time this fires.
  const remaining = Math.sqrt(Math.max(speed * speed - steeredY * steeredY, 0));
  return { vx: remaining * (vx < 0 ? -1 : 1), vy: steeredY };
}

/* --------------------------------------------------------------------------
   State
   -------------------------------------------------------------------------- */

/**
 * Deliberately deterministic — no randomness anywhere in the opening state.
 * The component prerenders on the server, and a random opening would differ
 * between that render and the client's first paint.
 */
export function createInitialState(): BreakoutState {
  const { bricks, rows } = buildLevel(1);

  return {
    bricks,
    rows,
    balls: [restingBall(WIDTH / 2)],
    paddleX: WIDTH / 2,
    drops: [],
    score: 0,
    lives: START_LIVES,
    level: 1,
    combo: 0,
    bestCombo: 0,
    status: "idle",
    wideFor: 0,
    slowFor: 0,
    nextDropId: 1,
    events: [],
  };
}

/** A ball sitting on the paddle, waiting to be launched. */
function restingBall(paddleX: number): Ball {
  return { x: paddleX, y: PADDLE_Y - BALL_R - 0.4, vx: 0, vy: 0 };
}

export function startGame(): BreakoutState {
  return { ...createInitialState(), status: "serving" };
}

/**
 * Sends the resting ball on its way.
 *
 * Launch angle is fixed at 40° off vertical and only its side is random, so
 * the opening is always playable — a random angle occasionally serves you a
 * near-vertical ball that just comes straight back.
 */
export function launch(
  state: BreakoutState,
  random: () => number = Math.random,
): BreakoutState {
  if (state.status !== "serving") return state;

  const speed = levelSpeed(state.level);
  const angle = (40 * Math.PI) / 180;
  const side = random() < 0.5 ? -1 : 1;

  return {
    ...state,
    status: "running",
    balls: [
      {
        x: state.paddleX,
        y: PADDLE_Y - BALL_R - 0.4,
        vx: Math.sin(angle) * speed * side,
        vy: -Math.cos(angle) * speed,
      },
    ],
    events: [],
  };
}

/** Moves on from the level-cleared screen into the next layout. */
export function nextLevel(state: BreakoutState): BreakoutState {
  if (state.status !== "cleared") return state;

  const level = state.level + 1;
  const { bricks, rows } = buildLevel(level);

  return {
    ...state,
    bricks,
    rows,
    level,
    balls: [restingBall(state.paddleX)],
    drops: [],
    combo: 0,
    status: "serving",
    // Power-ups are a reward for the level you earned them in, not a carry.
    wideFor: 0,
    slowFor: 0,
    events: [],
  };
}

export const comboMultiplier = (combo: number) =>
  Math.min(1 + Math.floor(combo / 3), 6);

/** Bricks left that can actually be destroyed — unbreakables don't count. */
export function bricksRemaining(state: BreakoutState): number {
  let count = 0;
  for (const brick of state.bricks) {
    if (brick !== null && !brick.solid) count++;
  }
  return count;
}

/* --------------------------------------------------------------------------
   Power-ups
   -------------------------------------------------------------------------- */

export const POWER_LABEL: Record<PowerKind, string> = {
  widen: "Wide Paddle",
  multiball: "Multiball",
  slow: "Slow Motion",
  life: "Extra Life",
};

/** Relative weights. Extra lives are the rare one on purpose. */
const POWER_WEIGHTS: readonly (readonly [PowerKind, number])[] = [
  ["widen", 32],
  ["multiball", 28],
  ["slow", 24],
  ["life", 12],
];

function rollPower(random: () => number): PowerKind {
  const total = POWER_WEIGHTS.reduce((sum, [, weight]) => sum + weight, 0);
  let roll = random() * total;

  for (const [kind, weight] of POWER_WEIGHTS) {
    roll -= weight;
    if (roll <= 0) return kind;
  }
  return "widen";
}

/** Splits every ball in play, up to the cap, fanning the copies outward. */
function splitBalls(balls: readonly Ball[]): Ball[] {
  const next = [...balls];
  const spread = (24 * Math.PI) / 180;

  for (const ball of balls) {
    for (const turn of [spread, -spread]) {
      if (next.length >= MAX_BALLS) return next;

      const cos = Math.cos(turn);
      const sin = Math.sin(turn);
      next.push({
        ...ball,
        vx: ball.vx * cos - ball.vy * sin,
        vy: ball.vx * sin + ball.vy * cos,
      });
    }
  }
  return next;
}

/* --------------------------------------------------------------------------
   Simulation
   -------------------------------------------------------------------------- */

/**
 * The furthest a ball may move in one integration step, in field units.
 *
 * Half the thinnest collidable dimension. Below this, a ball that is going to
 * overlap something is guaranteed to be *seen* overlapping it by the discrete
 * test above, which is what licences discrete collision at all. `step`
 * subdivides its own dt to hold this, so the invariant survives a slow frame,
 * a fast level, or someone bumping MAX_SPEED later.
 */
const MAX_STEP_TRAVEL = Math.min(BRICK_H, PADDLE_H) / 2;

/** Mutable working copy of a ball — the immutable one is rebuilt at the end. */
interface Moving {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

/**
 * Advances the world by `dt` seconds, subdividing as needed.
 *
 * `random` is injected so a run can be replayed deterministically in a test.
 */
export function step(
  state: BreakoutState,
  dt: number,
  input: BreakoutInput,
  random: () => number = Math.random,
): BreakoutState {
  if (state.status !== "running" && state.status !== "serving") return state;

  const timeScale = state.slowFor > 0 ? SLOW_FACTOR : 1;
  const fastest = state.balls.reduce(
    (max, ball) => Math.max(max, Math.hypot(ball.vx, ball.vy)),
    0,
  );

  const travel = fastest * timeScale * dt;
  const parts = Math.max(1, Math.ceil(travel / MAX_STEP_TRAVEL));
  const slice = dt / parts;

  let next = state;
  const events: BreakoutEvent[] = [];

  for (let i = 0; i < parts; i++) {
    next = integrate(next, slice, input, random);
    // Events accumulate across the subdivision so the caller still sees one
    // step's worth, however many the engine decided to run underneath.
    events.push(...next.events);
    if (next.status !== "running" && next.status !== "serving") break;
  }

  return { ...next, events };
}

function integrate(
  state: BreakoutState,
  dt: number,
  input: BreakoutInput,
  random: () => number,
): BreakoutState {
  const events: BreakoutEvent[] = [];

  const width = paddleWidth(state);
  const paddleX = movePaddle(state, input, dt, width);
  // The paddle's own speed this step, for the english it imparts on contact.
  const paddleVx = dt > 0 ? (paddleX - state.paddleX) / dt : 0;

  const wideFor = Math.max(0, state.wideFor - dt);
  const slowFor = Math.max(0, state.slowFor - dt);

  // Waiting to launch: the ball rides the paddle and nothing else moves.
  if (state.status === "serving") {
    return {
      ...state,
      paddleX,
      wideFor,
      slowFor,
      balls: [restingBall(paddleX)],
      events,
    };
  }

  const bricks = [...state.bricks];
  const ballDt = dt * (slowFor > 0 ? SLOW_FACTOR : 1);

  let score = state.score;
  let combo = state.combo;
  let bestCombo = state.bestCombo;
  let lives = state.lives;
  let drops = [...state.drops];
  let nextDropId = state.nextDropId;
  let balls: Ball[] = [];

  for (const ball of state.balls) {
    const moving: Moving = { ...ball };
    moving.x += moving.vx * ballDt;
    moving.y += moving.vy * ballDt;

    collideWalls(moving, events);

    const hit = collideBricks(moving, bricks, state.rows);
    if (hit !== null) {
      const { index, brick } = hit;
      const col = index % COLS;
      const row = Math.floor(index / COLS);
      const centreX = brickX(col) + BRICK_W / 2;
      const centreY = brickY(row) + BRICK_H / 2;

      if (brick.solid) {
        events.push({ type: "solid", x: centreX, y: centreY });
      } else {
        const hp = brick.hp - 1;
        const destroyed = hp <= 0;
        bricks[index] = destroyed ? null : { ...brick, hp };

        events.push({
          type: "brick",
          x: centreX,
          y: centreY,
          tier: brick.tier,
          destroyed,
        });

        if (destroyed) {
          score += BRICK_SCORE * brick.tier * comboMultiplier(combo);
          combo += 1;
          bestCombo = Math.max(bestCombo, combo);

          if (random() < DROP_CHANCE) {
            drops.push({
              id: nextDropId++,
              kind: rollPower(random),
              x: centreX,
              y: centreY,
            });
          }
        }
      }
    }

    const caught = collidePaddle(moving, paddleX, width, paddleVx, state.level);
    if (caught) {
      events.push({ type: "paddle", x: moving.x });
      combo = 0;
    }

    // Past the bottom lip — this ball is gone. Note the paddle can't save a
    // ball from *below*, which is why the test is on the ball's top edge.
    if (moving.y - BALL_R > HEIGHT) {
      events.push({ type: "ballLost", x: moving.x });
      continue;
    }

    balls.push({ x: moving.x, y: moving.y, vx: moving.vx, vy: moving.vy });
  }

  /* Power-up drops */
  let wideGain = 0;
  let slowGain = 0;
  const paddleLeft = paddleX - width / 2;
  const fallen: Drop[] = [];

  for (const drop of drops) {
    const y = drop.y + DROP_SPEED * dt;

    const caughtDrop =
      y + DROP_H / 2 >= PADDLE_Y &&
      y - DROP_H / 2 <= PADDLE_Y + PADDLE_H &&
      drop.x + DROP_W / 2 >= paddleLeft &&
      drop.x - DROP_W / 2 <= paddleLeft + width;

    if (caughtDrop) {
      events.push({ type: "power", kind: drop.kind, x: drop.x, y });
      score += POWER_SCORE;

      if (drop.kind === "widen") wideGain = WIDE_SECONDS;
      else if (drop.kind === "slow") slowGain = SLOW_SECONDS;
      else if (drop.kind === "life") lives += 1;
      else if (drop.kind === "multiball") balls = splitBalls(balls);

      continue;
    }

    if (y - DROP_H / 2 > HEIGHT) continue;

    fallen.push({ ...drop, y });
  }
  drops = fallen;

  /* Life and level bookkeeping */
  let status: BreakoutStatus = "running";
  const level = state.level;

  if (balls.length === 0) {
    lives -= 1;
    combo = 0;
    events.push({ type: "lifeLost" });

    if (lives <= 0) {
      status = "over";
      events.push({ type: "over" });
    } else {
      status = "serving";
      balls = [restingBall(paddleX)];
      drops = [];
    }
  }

  const cleared =
    status === "running" &&
    bricks.every((brick) => brick === null || brick.solid);

  if (cleared) {
    status = "cleared";
    score += LEVEL_BONUS * level;
    events.push({ type: "cleared" });
  }

  return {
    ...state,
    bricks,
    balls,
    paddleX,
    drops,
    score,
    lives,
    level,
    combo,
    bestCombo,
    status,
    wideFor: wideGain > 0 ? wideGain : wideFor,
    slowFor: slowGain > 0 ? slowGain : slowFor,
    nextDropId,
    events,
  };
}

/** Moves the paddle from whichever input is live. */
function movePaddle(
  state: BreakoutState,
  input: BreakoutInput,
  dt: number,
  width: number,
): number {
  if (input.targetX !== null) {
    // Pointer: chase, but no faster than the paddle can actually travel, so
    // flinging the mouse across the field isn't a teleport.
    const delta = clamp(
      input.targetX - state.paddleX,
      -PADDLE_SPEED * dt,
      PADDLE_SPEED * dt,
    );
    return clampPaddle(state.paddleX + delta, width);
  }

  return clampPaddle(
    state.paddleX + input.direction * PADDLE_SPEED * dt,
    width,
  );
}

/** Left, right and ceiling. The floor is not a wall — that's the whole game. */
function collideWalls(ball: Moving, events: BreakoutEvent[]): void {
  if (ball.x - BALL_R < 0) {
    ball.x = BALL_R;
    ball.vx = Math.abs(ball.vx);
    events.push({ type: "wall", x: 0, y: ball.y });
  } else if (ball.x + BALL_R > WIDTH) {
    ball.x = WIDTH - BALL_R;
    ball.vx = -Math.abs(ball.vx);
    events.push({ type: "wall", x: WIDTH, y: ball.y });
  }

  if (ball.y - BALL_R < 0) {
    ball.y = BALL_R;
    ball.vy = Math.abs(ball.vy);
    events.push({ type: "wall", x: ball.x, y: 0 });
  }
}

/**
 * Resolves the ball against the brick grid.
 *
 * Only the cells the ball's bounding box actually touches are tested — at most
 * two columns by two rows — rather than all sixty bricks. That is the point of
 * storing bricks as a grid instead of a list: the lookup is O(1) in the number
 * of bricks on screen.
 *
 * At most one brick is resolved per step. Two reflections in a single step
 * would cancel each other out and send the ball straight on through; the
 * second brick is still there next step, one dt later.
 */
function collideBricks(
  ball: Moving,
  bricks: (Brick | null)[],
  rows: number,
): { index: number; brick: Brick } | null {
  const minCol = Math.max(0, Math.floor((ball.x - BALL_R - BRICK_LEFT) / BRICK_W));
  const maxCol = Math.min(
    COLS - 1,
    Math.floor((ball.x + BALL_R - BRICK_LEFT) / BRICK_W),
  );
  const minRow = Math.max(0, Math.floor((ball.y - BALL_R - BRICK_TOP) / BRICK_H));
  const maxRow = Math.min(
    rows - 1,
    Math.floor((ball.y + BALL_R - BRICK_TOP) / BRICK_H),
  );

  if (minCol > maxCol || minRow > maxRow) return null;

  let best: { index: number; brick: Brick; contact: Contact } | null = null;

  for (let row = minRow; row <= maxRow; row++) {
    for (let col = minCol; col <= maxCol; col++) {
      const index = row * COLS + col;
      const brick = bricks[index];
      if (brick === null || brick === undefined) continue;

      const contact = circleVsRect(
        ball.x,
        ball.y,
        BALL_R,
        brickX(col),
        brickY(row),
        BRICK_W,
        BRICK_H,
      );
      if (contact === null) continue;

      // Deepest overlap wins: that's the one the ball actually ran into,
      // rather than a neighbour it is barely grazing.
      if (best === null || contact.depth > best.contact.depth) {
        best = { index, brick, contact };
      }
    }
  }

  if (best === null) return null;

  const { nx, ny, depth } = best.contact;

  // Push clear before reflecting, or the next step starts inside the brick and
  // resolves against it a second time.
  ball.x += nx * depth;
  ball.y += ny * depth;

  // Only reflect if the ball is actually heading into the surface. A ball
  // sliding along a wall of bricks can overlap one it is already leaving.
  if (ball.vx * nx + ball.vy * ny < 0) {
    const bounced = reflect(ball.vx, ball.vy, nx, ny);
    const steered = steepen(bounced.vx, bounced.vy);
    ball.vx = steered.vx;
    ball.vy = steered.vy;
  }

  return { index: best.index, brick: best.brick };
}

/**
 * Resolves the ball against the paddle.
 *
 * The paddle is not a mirror. Where the ball lands across its face sets the
 * outgoing angle outright — the classic trick that turns the paddle into an
 * aiming device and is the only reason the game has any skill in it. A little
 * of the paddle's own motion is mixed in on top, so sliding into the ball
 * carves it sideways.
 */
function collidePaddle(
  ball: Moving,
  paddleX: number,
  width: number,
  paddleVx: number,
  level: number,
): boolean {
  const contact = circleVsRect(
    ball.x,
    ball.y,
    BALL_R,
    paddleX - width / 2,
    PADDLE_Y,
    width,
    PADDLE_H,
  );
  if (contact === null) return false;

  // Coming up from underneath, or clipping the end on the way past: push out
  // and mirror, but don't hand the player a save they didn't earn.
  if (ball.vy <= 0 || contact.ny > -0.35) {
    ball.x += contact.nx * contact.depth;
    ball.y += contact.ny * contact.depth;

    if (ball.vx * contact.nx + ball.vy * contact.ny >= 0) return false;

    const bounced = reflect(ball.vx, ball.vy, contact.nx, contact.ny);
    const steered = steepen(bounced.vx, bounced.vy);
    ball.vx = steered.vx;
    ball.vy = steered.vy;
    return true;
  }

  // Clear of the face by a hair rather than exactly tangent to it, so the
  // next frame's test is unambiguous either way.
  ball.y = PADDLE_Y - BALL_R - 1e-6;

  const offset = clamp((ball.x - paddleX) / (width / 2), -1, 1);
  const angle = offset * MAX_BOUNCE;
  const speed = levelSpeed(level);

  const vx = Math.sin(angle) * speed + paddleVx * ENGLISH;
  const vy = -Math.cos(angle) * speed;

  // Renormalise: english must change the direction, not the pace.
  const magnitude = Math.hypot(vx, vy) || speed;
  const steered = steepen((vx / magnitude) * speed, (vy / magnitude) * speed);

  ball.vx = steered.vx;
  ball.vy = -Math.abs(steered.vy);
  return true;
}
