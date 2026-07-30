/**
 * The arcade's cabinet registry.
 *
 * This is the single source of truth for what shows up on the hub. Adding a
 * game means appending one entry here and creating `src/app/games/<slug>/`.
 * Keeping it append-only is deliberate: each game is built on its own branch,
 * and entries that never touch each other never conflict on merge.
 */

export type GameStatus = "live" | "building" | "planned";

/** Maps to the neon palette in globals.css. */
export type Accent = "pink" | "cyan" | "gold" | "magenta";

export interface GameDefinition {
  slug: string;
  title: string;
  /** One line on the cabinet marquee. */
  tagline: string;
  status: GameStatus;
  accent: Accent;
  /** Shown on the cabinet back-panel — the interesting engineering bit. */
  tech: string;
  /** Which branch built it, surfaced in the UI as a nod to the workflow. */
  branch: string;
}

export const ACCENT_VAR: Record<Accent, string> = {
  pink: "var(--color-neon-pink)",
  cyan: "var(--color-neon-cyan)",
  gold: "var(--color-neon-gold)",
  magenta: "var(--color-neon-magenta)",
};

export const ACCENT_TEXT: Record<Accent, string> = {
  pink: "text-neon-pink",
  cyan: "text-neon-cyan",
  gold: "text-neon-gold",
  magenta: "text-neon-magenta",
};

export const GAMES: GameDefinition[] = [
  {
    slug: "tic-tac-toe",
    title: "Tic Tac Toe",
    tagline: "Beat the grid. You can't.",
    status: "planned",
    accent: "pink",
    tech: "Minimax w/ alpha-beta pruning",
    branch: "feat/game-tic-tac-toe",
  },
  {
    slug: "snake",
    title: "Snake",
    tagline: "Chase the pellet. Don't bite.",
    status: "planned",
    accent: "cyan",
    tech: "requestAnimationFrame game loop",
    branch: "feat/game-snake",
  },
  {
    slug: "pong",
    title: "Pong",
    tagline: "The one that started it all.",
    status: "planned",
    accent: "gold",
    tech: "Canvas 2D + collision physics",
    branch: "feat/game-pong",
  },
  {
    slug: "breakout",
    title: "Breakout",
    tagline: "Bring the whole wall down.",
    status: "planned",
    accent: "magenta",
    tech: "Vector reflection + particles",
    branch: "feat/game-breakout",
  },
  {
    slug: "simon",
    title: "Simon",
    tagline: "Repeat after the machine.",
    status: "planned",
    accent: "cyan",
    tech: "Web Audio API oscillators",
    branch: "feat/game-simon",
  },
];

export function getGame(slug: string): GameDefinition | undefined {
  return GAMES.find((game) => game.slug === slug);
}

export const playableGames = () => GAMES.filter((g) => g.status === "live");
