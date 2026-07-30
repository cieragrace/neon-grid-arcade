/**
 * Tic Tac Toe rules and opponent AI.
 *
 * Deliberately free of React: everything here is a pure function over an
 * immutable board, which makes the AI straightforward to reason about and to
 * test without mounting a component.
 */

export type Player = "X" | "O";
export type Cell = Player | null;
/** Always length 9, indexed left-to-right, top-to-bottom. */
export type Board = readonly Cell[];

export type Difficulty = "easy" | "medium" | "impossible";

export const EMPTY_BOARD: Board = Object.freeze([
  null,
  null,
  null,
  null,
  null,
  null,
  null,
  null,
  null,
]);

/** Every three-in-a-row: rows, columns, both diagonals. */
export const LINES: readonly (readonly [number, number, number])[] = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

export interface Outcome {
  winner: Player | null;
  /** The winning triple, for highlighting. Null unless someone won. */
  line: readonly [number, number, number] | null;
  isDraw: boolean;
  isOver: boolean;
}

export function evaluate(board: Board): Outcome {
  for (const line of LINES) {
    const [a, b, c] = line;
    const mark = board[a];
    if (mark && mark === board[b] && mark === board[c]) {
      return { winner: mark, line, isDraw: false, isOver: true };
    }
  }

  const isDraw = board.every((cell) => cell !== null);
  return { winner: null, line: null, isDraw, isOver: isDraw };
}

export function availableMoves(board: Board): number[] {
  const moves: number[] = [];
  for (let i = 0; i < board.length; i++) {
    if (board[i] === null) moves.push(i);
  }
  return moves;
}

export function applyMove(board: Board, index: number, player: Player): Board {
  if (board[index] !== null) return board;
  const next = board.slice();
  next[index] = player;
  return next;
}

export const opponentOf = (player: Player): Player => (player === "X" ? "O" : "X");

/**
 * Minimax with alpha-beta pruning.
 *
 * Returns the score of `board` from `ai`'s point of view. Depth is folded into
 * the score so the AI prefers winning sooner and losing later — without it the
 * AI treats "win now" and "win in three moves" as equal and plays listlessly.
 */
function minimax(
  board: Board,
  turn: Player,
  ai: Player,
  depth: number,
  alpha: number,
  beta: number,
): number {
  const { winner, isDraw } = evaluate(board);
  if (winner === ai) return 10 - depth;
  if (winner) return depth - 10;
  if (isDraw) return 0;

  const isMaximizing = turn === ai;
  let best = isMaximizing ? -Infinity : Infinity;

  for (const move of availableMoves(board)) {
    const score = minimax(
      applyMove(board, move, turn),
      opponentOf(turn),
      ai,
      depth + 1,
      alpha,
      beta,
    );

    if (isMaximizing) {
      best = Math.max(best, score);
      alpha = Math.max(alpha, score);
    } else {
      best = Math.min(best, score);
      beta = Math.min(beta, score);
    }

    // This branch can't beat one already found elsewhere — stop exploring it.
    if (beta <= alpha) break;
  }

  return best;
}

/** The strongest available move. Ties are broken randomly so games vary. */
export function perfectMove(board: Board, ai: Player): number | null {
  const moves = availableMoves(board);
  if (moves.length === 0) return null;

  let bestScore = -Infinity;
  let bestMoves: number[] = [];

  for (const move of moves) {
    const score = minimax(
      applyMove(board, move, ai),
      opponentOf(ai),
      ai,
      0,
      -Infinity,
      Infinity,
    );

    if (score > bestScore) {
      bestScore = score;
      bestMoves = [move];
    } else if (score === bestScore) {
      bestMoves.push(move);
    }
  }

  return bestMoves[Math.floor(Math.random() * bestMoves.length)];
}

const randomMove = (board: Board): number | null => {
  const moves = availableMoves(board);
  if (moves.length === 0) return null;
  return moves[Math.floor(Math.random() * moves.length)];
};

/**
 * Picks a move for the given difficulty.
 *
 * Easy and medium are the perfect player with a chance of blundering rather
 * than a separate weaker algorithm — one code path, and the mistakes look
 * human because the rest of the play is still coherent.
 */
export function chooseMove(
  board: Board,
  ai: Player,
  difficulty: Difficulty,
): number | null {
  const blunderChance =
    difficulty === "easy" ? 0.55 : difficulty === "medium" ? 0.2 : 0;

  if (blunderChance > 0 && Math.random() < blunderChance) {
    return randomMove(board);
  }

  return perfectMove(board, ai);
}

export const DIFFICULTY_LABEL: Record<Difficulty, string> = {
  easy: "Rookie",
  medium: "Veteran",
  impossible: "Flawless",
};

export const DIFFICULTY_BLURB: Record<Difficulty, string> = {
  easy: "Blunders often. Beatable.",
  medium: "Sharp, but slips.",
  impossible: "Solved. Draw at best.",
};
