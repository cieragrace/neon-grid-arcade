import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GameShell } from "@/components/GameShell";
import { TicTacToeBoard } from "@/components/games/TicTacToeBoard";
import { ACCENT_VAR, getGame } from "@/lib/games";

export const metadata: Metadata = {
  title: "Tic Tac Toe",
  description:
    "Play tic tac toe against a minimax opponent that cannot be beaten — a draw is the best you can do.",
};

export default function TicTacToePage() {
  const game = getGame("tic-tac-toe");
  if (!game) notFound();

  return (
    <GameShell
      title={game.title}
      tagline={game.tagline}
      accentVar={ACCENT_VAR[game.accent]}
    >
      <TicTacToeBoard />
    </GameShell>
  );
}
