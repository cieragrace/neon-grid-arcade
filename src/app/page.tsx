import { CabinetCard } from "@/components/CabinetCard";
import { CRTOverlay } from "@/components/CRTOverlay";
import { SynthwaveScene } from "@/components/SynthwaveScene";
import { GAMES, playableGames } from "@/lib/games";

export default function Home() {
  const liveCount = playableGames().length;

  return (
    <>
      <SynthwaveScene />
      <CRTOverlay />

      <main className="relative z-10 mx-auto flex w-full max-w-6xl flex-1 flex-col px-6 pb-24">
        {/* Title card */}
        <header className="flex flex-col items-center pt-24 pb-20 text-center sm:pt-32">
          <p className="font-arcade text-[10px] tracking-[0.4em] text-neon-cyan text-glow-soft">
            NOW ENTERING
          </p>

          <h1 className="mt-6 font-display text-5xl font-black uppercase leading-none tracking-tight sm:text-7xl md:text-8xl">
            <span className="block bg-[linear-gradient(to_bottom,#FFE9A3_0%,#FFB627_35%,#FF6C11_60%,#FF2A6D_100%)] bg-clip-text text-transparent [filter:drop-shadow(0_0_24px_rgba(255,42,109,0.55))]">
              Neon Grid
            </span>
            <span className="mt-2 block text-neon-cyan text-glow sm:mt-4">
              Arcade
            </span>
          </h1>

          <p className="mt-8 max-w-xl text-lg leading-relaxed text-ink/80">
            A cabinet hall of browser games, built one at a time. Every machine
            on this floor ships from its own branch.
          </p>

          <div className="mt-8 flex items-center gap-3 font-arcade text-[9px] tracking-widest text-ink-dim">
            <span className="inline-block h-2 w-2 rounded-full bg-neon-pink animate-pulse-glow" />
            <span>
              {liveCount} OF {GAMES.length} CABINETS ONLINE
            </span>
          </div>
        </header>

        {/* Cabinet floor */}
        <section aria-labelledby="cabinets-heading">
          <div className="mb-8 flex items-center gap-4">
            <h2
              id="cabinets-heading"
              className="font-display text-sm font-bold uppercase tracking-[0.3em] text-neon-magenta text-glow-soft"
            >
              Select Your Machine
            </h2>
            <div className="h-px flex-1 bg-gradient-to-r from-neon-magenta/60 to-transparent" />
          </div>

          <ul className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-3">
            {GAMES.map((game) => (
              <CabinetCard key={game.slug} game={game} />
            ))}
          </ul>
        </section>
      </main>

      <footer className="relative z-10 border-t border-white/10 bg-void/60 py-8 backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl flex-col items-center gap-2 px-6 text-center">
          <p className="font-arcade text-[9px] tracking-widest text-ink-dim">
            NEXT.JS · TYPESCRIPT · TAILWIND
          </p>
          <p className="text-sm text-ink-dim/70">
            Built by Ciera Muniz — no game engines, no canvas libraries.
          </p>
        </div>
      </footer>
    </>
  );
}
