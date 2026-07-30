import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GameShell } from "@/components/GameShell";
import { BreakoutBoard } from "@/components/games/BreakoutBoard";
import { ACCENT_VAR, getGame } from "@/lib/games";

export const metadata: Metadata = {
  title: "Breakout",
  description:
    "Neon Breakout on canvas — four layouts, falling power-ups, and a combo multiplier. Arrows, A/D, or drag.",
};

export default function BreakoutPage() {
  const game = getGame("breakout");
  if (!game) notFound();

  return (
    <GameShell
      title={game.title}
      tagline={game.tagline}
      accentVar={ACCENT_VAR[game.accent]}
    >
      <BreakoutBoard />
    </GameShell>
  );
}
