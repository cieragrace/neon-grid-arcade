import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GameShell } from "@/components/GameShell";
import { SimonBoard } from "@/components/games/SimonBoard";
import { ACCENT_VAR, getGame } from "@/lib/games";

export const metadata: Metadata = {
  title: "Simon",
  description:
    "Echo the machine. Four hand-written Web Audio oscillators on the original A major triad, and a sequence that gets faster as it grows.",
};

export default function SimonPage() {
  const game = getGame("simon");
  if (!game) notFound();

  return (
    <GameShell
      title={game.title}
      tagline={game.tagline}
      accentVar={ACCENT_VAR[game.accent]}
    >
      <SimonBoard />
    </GameShell>
  );
}
