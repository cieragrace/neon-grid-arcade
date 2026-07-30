import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GameShell } from "@/components/GameShell";
import { PongBoard } from "@/components/games/PongBoard";
import { ACCENT_VAR, getGame } from "@/lib/games";

export const metadata: Metadata = {
  title: "Pong",
  description:
    "Neon Pong on canvas — first to seven, three opponents. Arrows, W/S, or drag.",
};

export default function PongPage() {
  const game = getGame("pong");
  if (!game) notFound();

  return (
    <GameShell
      title={game.title}
      tagline={game.tagline}
      accentVar={ACCENT_VAR[game.accent]}
    >
      <PongBoard />
    </GameShell>
  );
}
