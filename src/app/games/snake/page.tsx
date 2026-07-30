import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GameShell } from "@/components/GameShell";
import { SnakeBoard } from "@/components/games/SnakeBoard";
import { ACCENT_VAR, getGame } from "@/lib/games";

export const metadata: Metadata = {
  title: "Snake",
  description:
    "Neon snake on a 17×17 grid — arrows, WASD or swipe. Every pellet makes it faster.",
};

export default function SnakePage() {
  const game = getGame("snake");
  if (!game) notFound();

  return (
    <GameShell
      title={game.title}
      tagline={game.tagline}
      accentVar={ACCENT_VAR[game.accent]}
    >
      <SnakeBoard />
    </GameShell>
  );
}
