import Link from "next/link";
import { CRTOverlay } from "./CRTOverlay";
import { SynthwaveScene } from "./SynthwaveScene";

/**
 * Chrome shared by every cabinet: backdrop, CRT, a way back to the floor.
 * Introduced with the first game so later ones inherit it.
 */
export function GameShell({
  title,
  tagline,
  accentVar,
  children,
}: {
  title: string;
  tagline: string;
  accentVar: string;
  children: React.ReactNode;
}) {
  return (
    <>
      <SynthwaveScene />
      <CRTOverlay />

      <main className="relative z-10 mx-auto flex w-full max-w-3xl flex-1 flex-col px-6 pb-20">
        <nav className="pt-8">
          <Link
            href="/"
            className="inline-flex items-center gap-2 font-arcade text-[9px] tracking-widest text-ink-dim transition-colors hover:text-neon-cyan"
          >
            {/* An SVG chevron, not a glyph: Press Start 2P has no arrow
                characters and renders them as tofu. */}
            <svg
              viewBox="0 0 8 12"
              className="h-2.5 w-2"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <path d="M6.5 1 L1.5 6 L6.5 11" />
            </svg>
            ARCADE
          </Link>
        </nav>

        <header className="pt-10 pb-10 text-center">
          <h1
            className="font-display text-4xl font-black uppercase tracking-widest text-glow sm:text-5xl"
            style={{ color: accentVar }}
          >
            {title}
          </h1>
          <p className="mt-3 text-base text-ink/70">{tagline}</p>
        </header>

        {/* The game gets its own surface. Without it the controls sit directly
            on the sun and the whole panel turns to soup. */}
        <div className="rounded-2xl border border-white/10 bg-void/75 p-6 backdrop-blur-md sm:p-8">
          {children}
        </div>
      </main>
    </>
  );
}
