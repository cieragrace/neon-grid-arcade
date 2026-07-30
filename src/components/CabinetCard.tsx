import Link from "next/link";
import { ACCENT_TEXT, ACCENT_VAR, type GameDefinition } from "@/lib/games";
import { CabinetArt } from "./CabinetArt";

const STATUS_LABEL: Record<GameDefinition["status"], string> = {
  live: "Insert Coin",
  building: "In Progress",
  planned: "Coming Soon",
};

export function CabinetCard({ game }: { game: GameDefinition }) {
  const accent = ACCENT_VAR[game.accent];
  const isLive = game.status === "live";

  const cabinet = (
    <div
      style={{ "--glow": accent } as React.CSSProperties}
      className={`group relative flex h-full flex-col overflow-hidden rounded-t-3xl rounded-b-lg border-2 bg-abyss/85 backdrop-blur-md transition-all duration-300 ${
        isLive
          ? "box-glow border-[color:var(--glow)] hover:-translate-y-1.5 hover:box-glow-lg"
          : "border-white/10 opacity-60"
      }`}
    >
      {/* Marquee */}
      <div className="border-b-2 border-[color:var(--glow)]/40 bg-gradient-to-b from-violet/80 to-abyss/40 px-4 py-3 text-center">
        <h3
          className={`font-display text-lg font-bold tracking-widest uppercase ${
            ACCENT_TEXT[game.accent]
          } ${isLive ? "text-glow" : ""}`}
        >
          {game.title}
        </h3>
      </div>

      {/* Screen */}
      <div className="relative m-4 aspect-square overflow-hidden rounded-md border border-white/10 bg-void p-5">
        <div className="h-full w-full transition-transform duration-500 group-hover:scale-105">
          <CabinetArt slug={game.slug} color={accent} />
        </div>
        {/* Screen scanlines */}
        <div
          className="pointer-events-none absolute inset-0 opacity-25"
          style={{
            backgroundImage:
              "repeating-linear-gradient(to bottom, rgba(0,0,0,0.7) 0px, rgba(0,0,0,0.7) 1px, transparent 1px, transparent 3px)",
          }}
        />
        {!isLive && (
          <div className="absolute inset-0 flex items-end justify-center bg-void/75 pb-4">
            <span className="rounded-full border border-white/15 bg-void/80 px-3 py-1.5 font-arcade text-[8px] tracking-widest text-ink-dim">
              {STATUS_LABEL[game.status]}
            </span>
          </div>
        )}
      </div>

      {/* Control panel */}
      <div className="mt-auto flex flex-col gap-2 border-t border-white/10 px-4 py-4">
        <p className="text-base leading-snug text-ink/90">{game.tagline}</p>
        <p className="font-mono text-[11px] tracking-wide text-ink-dim">
          {game.tech}
        </p>
        <div className="flex items-center justify-between pt-1">
          <code className="font-mono text-[10px] text-ink-dim/70">
            {game.branch}
          </code>
          {isLive && (
            <span
              className={`font-arcade text-[8px] tracking-widest animate-pulse-glow ${
                ACCENT_TEXT[game.accent]
              }`}
            >
              PLAY ▸
            </span>
          )}
        </div>
      </div>
    </div>
  );

  if (!isLive) {
    return <li aria-label={`${game.title} — ${STATUS_LABEL[game.status]}`}>{cabinet}</li>;
  }

  return (
    <li>
      <Link
        href={`/games/${game.slug}`}
        className="block h-full rounded-t-3xl rounded-b-lg"
        aria-label={`Play ${game.title}`}
      >
        {cabinet}
      </Link>
    </li>
  );
}
