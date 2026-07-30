/**
 * Snake rules.
 *
 * Same shape as the tic tac toe engine: pure functions over immutable state,
 * no React, no timers. The component owns the clock; this file owns the rules.
 */

export interface Point {
  readonly x: number;
  readonly y: number;
}

export type SnakeStatus = "idle" | "running" | "paused" | "over";

export interface SnakeState {
  readonly snake: readonly Point[]; // head first
  readonly direction: Point;
  /** Turns waiting to be applied, at most one per tick. */
  readonly queue: readonly Point[];
  readonly food: Point;
  readonly score: number;
  readonly status: SnakeStatus;
}

export const GRID = 17;

export const UP: Point = { x: 0, y: -1 };
export const DOWN: Point = { x: 0, y: 1 };
export const LEFT: Point = { x: -1, y: 0 };
export const RIGHT: Point = { x: 1, y: 0 };

const samePoint = (a: Point, b: Point) => a.x === b.x && a.y === b.y;
const isOpposite = (a: Point, b: Point) => a.x + b.x === 0 && a.y + b.y === 0;

/**
 * Starting position is fixed rather than random so the server prerender and
 * the client's first render agree. Randomness only begins once food is eaten.
 */
const START_FOOD: Point = { x: 12, y: 8 };

export function createInitialState(): SnakeState {
  const midY = Math.floor(GRID / 2);
  return {
    snake: [
      { x: 4, y: midY },
      { x: 3, y: midY },
      { x: 2, y: midY },
    ],
    direction: RIGHT,
    queue: [],
    food: START_FOOD,
    score: 0,
    status: "idle",
  };
}

/**
 * Queues a turn.
 *
 * Validated against the last *queued* direction, not the current one. Pressing
 * up-then-left in a single tick while moving right is legal; checking only the
 * current direction would let the second press reverse the snake into itself.
 */
export function turn(state: SnakeState, next: Point): SnakeState {
  if (state.status === "over") return state;

  const reference =
    state.queue.length > 0 ? state.queue[state.queue.length - 1] : state.direction;

  if (samePoint(reference, next) || isOpposite(reference, next)) return state;
  if (state.queue.length >= 2) return state;

  return { ...state, queue: [...state.queue, next] };
}

const inBounds = (p: Point) =>
  p.x >= 0 && p.x < GRID && p.y >= 0 && p.y < GRID;

/** Uniformly picks a free cell. Returns null when the board is full — a win. */
function placeFood(
  snake: readonly Point[],
  random: () => number,
): Point | null {
  const occupied = new Set(snake.map((p) => `${p.x},${p.y}`));
  const free: Point[] = [];

  for (let y = 0; y < GRID; y++) {
    for (let x = 0; x < GRID; x++) {
      if (!occupied.has(`${x},${y}`)) free.push({ x, y });
    }
  }

  if (free.length === 0) return null;
  return free[Math.floor(random() * free.length)];
}

/** Advances one tick. `random` is injected so the step stays testable. */
export function step(
  state: SnakeState,
  random: () => number = Math.random,
): SnakeState {
  if (state.status !== "running") return state;

  const [nextDirection, ...restQueue] =
    state.queue.length > 0 ? state.queue : [state.direction];

  const head = state.snake[0];
  const nextHead: Point = {
    x: head.x + nextDirection.x,
    y: head.y + nextDirection.y,
  };

  if (!inBounds(nextHead)) {
    return { ...state, direction: nextDirection, queue: [], status: "over" };
  }

  const willEat = samePoint(nextHead, state.food);
  // The tail vacates its cell this tick unless the snake grows into it, so it
  // is not an obstacle — excluding it is what makes tight turns survivable.
  const body = willEat ? state.snake : state.snake.slice(0, -1);

  if (body.some((segment) => samePoint(segment, nextHead))) {
    return { ...state, direction: nextDirection, queue: [], status: "over" };
  }

  const snake = [nextHead, ...body];

  if (!willEat) {
    return {
      ...state,
      snake,
      direction: nextDirection,
      queue: restQueue,
    };
  }

  const food = placeFood(snake, random);
  return {
    ...state,
    snake,
    direction: nextDirection,
    queue: restQueue,
    score: state.score + 1,
    // Board full: nowhere left to place food, so the run is complete.
    food: food ?? state.food,
    status: food === null ? "over" : "running",
  };
}

/** Milliseconds per tick. Speeds up as the score climbs, with a floor. */
export function tickInterval(score: number): number {
  return Math.max(65, 145 - score * 4);
}
