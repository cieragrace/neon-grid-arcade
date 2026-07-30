"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  createRecordStore,
  parseRecord,
  type GameRecord,
} from "@/lib/game-record";
import {
  DIFFICULTY_BLURB,
  DIFFICULTY_LABEL,
  EMPTY_BOARD,
  applyMove,
  chooseMove,
  evaluate,
  type Board,
  type Difficulty,
  type Outcome,
  type Player,
} from "@/lib/tic-tac-toe";

const HUMAN: Player = "X";
const AI: Player = "O";
const DIFFICULTIES: Difficulty[] = ["easy", "medium", "impossible"];

/** Module scope, so the store outlives re-renders. */
const recordStore = createRecordStore("nga:tic-tac-toe:record");

/** How long the CPU pretends to think. Instant moves feel broken. */
const THINK_MS = 420;

const CELL_NAMES = [
  "top left",
  "top centre",
  "top right",
  "middle left",
  "centre",
  "middle right",
  "bottom left",
  "bottom centre",
  "bottom right",
];

function Mark({ player }: { player: Player }) {
  const color =
    player === HUMAN ? "var(--color-neon-pink)" : "var(--color-neon-cyan)";

  return (
    <svg
      viewBox="0 0 100 100"
      className="h-full w-full [filter:drop-shadow(0_0_10px_currentColor)]"
      style={{ color }}
      aria-hidden="true"
    >
      {player === HUMAN ? (
        <g
          stroke="currentColor"
          strokeWidth="11"
          strokeLinecap="round"
          fill="none"
        >
          <path d="M26 26 L74 74" />
          <path d="M74 26 L26 74" />
        </g>
      ) : (
        <circle
          cx="50"
          cy="50"
          r="25"
          stroke="currentColor"
          strokeWidth="11"
          fill="none"
        />
      )}
    </svg>
  );
}

export function TicTacToeBoard() {
  const [difficulty, setDifficulty] = useState<Difficulty>("impossible");
  const [board, setBoard] = useState<Board>(EMPTY_BOARD);
  const [turn, setTurn] = useState<Player>(HUMAN);

  const recordJson = useSyncExternalStore(
    recordStore.subscribe,
    recordStore.getSnapshot,
    recordStore.getServerSnapshot,
  );
  const record: GameRecord = useMemo(
    () => parseRecord(recordJson),
    [recordJson],
  );

  const outcome = evaluate(board);
  /** Derived, not stored: the CPU is thinking exactly while it owes a move. */
  const thinking = !outcome.isOver && turn === AI;

  /**
   * Applies a move and, if it ended the game, banks the result.
   *
   * Tallying happens here rather than in an effect watching the outcome. An
   * effect would fire again on any remount that observed a finished board and
   * double-count; committing on the move that ends the game can only run once.
   */
  const commitMove = (index: number, mover: Player) => {
    const next = applyMove(board, index, mover);
    setBoard(next);

    const result: Outcome = evaluate(next);
    if (!result.isOver) {
      setTurn(mover === HUMAN ? AI : HUMAN);
      return;
    }

    recordStore.save({
      wins: record.wins + (result.winner === HUMAN ? 1 : 0),
      losses: record.losses + (result.winner === AI ? 1 : 0),
      draws: record.draws + (result.isDraw ? 1 : 0),
    });
  };

  // The CPU's turn.
  useEffect(() => {
    if (outcome.isOver || turn !== AI) return;

    const timer = window.setTimeout(() => {
      const move = chooseMove(board, AI, difficulty);
      if (move !== null) commitMove(move, AI);
    }, THINK_MS);

    return () => window.clearTimeout(timer);
    // commitMove is recreated every render; the board/turn deps already cover
    // every input it reads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [board, turn, outcome.isOver, difficulty]);

  const newGame = () => {
    setBoard(EMPTY_BOARD);
    setTurn(HUMAN);
  };

  const play = (index: number) => {
    if (outcome.isOver || turn !== HUMAN || board[index] !== null) return;
    commitMove(index, HUMAN);
  };

  const changeDifficulty = (next: Difficulty) => {
    setDifficulty(next);
    newGame();
  };

  const status = outcome.isOver
    ? outcome.winner === HUMAN
      ? "You win."
      : outcome.winner === AI
        ? "CPU wins."
        : "Draw."
    : thinking
      ? "CPU is thinking…"
      : "Your move.";

  const statusColor = outcome.isOver
    ? outcome.winner === HUMAN
      ? "text-neon-pink"
      : outcome.winner === AI
        ? "text-neon-cyan"
        : "text-neon-gold"
    : "text-ink-dim";

  return (
    <div className="flex flex-col items-center gap-8">
      {/* Difficulty */}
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
                    ? "border-neon-magenta bg-neon-magenta/15 text-neon-magenta text-glow-soft"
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

      {/* Status — announced to screen readers as it changes */}
      <p
        role="status"
        aria-live="polite"
        className={`font-display text-lg font-bold uppercase tracking-[0.2em] ${statusColor} ${
          outcome.isOver ? "text-glow-soft" : ""
        }`}
      >
        {status}
      </p>

      {/* Board */}
      <div
        className="grid w-full max-w-md grid-cols-3 gap-3"
        role="group"
        aria-label="Tic tac toe board"
      >
        {board.map((cell, index) => {
          const isWinning = outcome.line?.includes(index) ?? false;
          const playable = cell === null && !outcome.isOver && turn === HUMAN;

          return (
            <button
              key={index}
              type="button"
              onClick={() => play(index)}
              disabled={!playable}
              aria-label={`${CELL_NAMES[index]}, ${
                cell === null ? "empty" : cell === HUMAN ? "yours" : "CPU"
              }`}
              style={
                {
                  "--glow": isWinning
                    ? outcome.winner === HUMAN
                      ? "var(--color-neon-pink)"
                      : "var(--color-neon-cyan)"
                    : "var(--color-neon-magenta)",
                } as React.CSSProperties
              }
              className={`aspect-square rounded-lg border-2 bg-abyss/70 p-4 backdrop-blur-sm transition-all duration-200 ${
                isWinning
                  ? "box-glow-lg border-[color:var(--glow)] scale-[1.03]"
                  : "border-neon-magenta/25"
              } ${
                playable
                  ? "cursor-pointer hover:border-neon-magenta hover:bg-violet/40"
                  : "cursor-default"
              }`}
            >
              {cell && <Mark player={cell} />}
            </button>
          );
        })}
      </div>

      <button
        type="button"
        onClick={newGame}
        className="rounded-md border-2 border-neon-gold/70 bg-neon-gold/10 px-8 py-3 font-display text-sm font-bold uppercase tracking-[0.2em] text-neon-gold transition-all hover:bg-neon-gold/20 hover:text-glow-soft"
      >
        {outcome.isOver ? "Play Again" : "Restart"}
      </button>

      {/* Running record */}
      <dl className="grid w-full max-w-md grid-cols-3 gap-3 border-t border-white/10 pt-6">
        {(
          [
            ["You", record.wins, "text-neon-pink"],
            ["Draws", record.draws, "text-neon-gold"],
            ["CPU", record.losses, "text-neon-cyan"],
          ] as const
        ).map(([label, value, color]) => (
          <div key={label} className="text-center">
            <dt className="font-arcade text-[8px] tracking-widest text-ink-dim">
              {label.toUpperCase()}
            </dt>
            {/* Rajdhani, not Orbitron: Orbitron ships a slashed zero that
                reads as a filled box at this size. No glow either — a blurred
                text-shadow paints behind the glyph and floods a 0's counter. */}
            <dd
              className={`mt-2 font-body text-4xl font-bold tabular-nums ${color}`}
            >
              {value}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
