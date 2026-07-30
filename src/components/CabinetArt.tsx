/**
 * Per-cabinet screen art, keyed by game slug.
 *
 * Append-only, same as the game registry: a new game branch adds its entry at
 * the bottom and touches nothing above it, so branches merge without conflict.
 */

interface ArtProps {
  color: string;
}

const TicTacToeArt = ({ color }: ArtProps) => (
  <svg viewBox="0 0 100 100" fill="none" className="h-full w-full">
    <g stroke={color} strokeWidth="2.5" opacity="0.5">
      <path d="M35 12 V88 M65 12 V88 M12 35 H88 M12 65 H88" />
    </g>
    <g stroke={color} strokeWidth="5" strokeLinecap="round">
      <path d="M17 17 L30 30 M30 17 L17 30" />
      <path d="M70 70 L83 83 M83 70 L70 83" />
      <path d="M17 70 L30 83 M30 70 L17 83" />
    </g>
    <g stroke={color} strokeWidth="5" opacity="0.85">
      <circle cx="50" cy="50" r="8" />
      <circle cx="76.5" cy="23.5" r="8" />
    </g>
  </svg>
);

const SnakeArt = ({ color }: ArtProps) => (
  <svg viewBox="0 0 100 100" fill="none" className="h-full w-full">
    <path
      d="M20 75 H45 V50 H70 V28"
      stroke={color}
      strokeWidth="9"
      strokeLinecap="square"
      strokeLinejoin="miter"
    />
    <rect x="64" y="14" width="12" height="12" fill={color} />
    <circle cx="28" cy="30" r="6" fill={color} opacity="0.9" />
  </svg>
);

const PongArt = ({ color }: ArtProps) => (
  <svg viewBox="0 0 100 100" fill="none" className="h-full w-full">
    <rect x="10" y="32" width="7" height="30" fill={color} />
    <rect x="83" y="46" width="7" height="30" fill={color} />
    <circle cx="54" cy="48" r="6" fill={color} />
    <path
      d="M50 8 V92"
      stroke={color}
      strokeWidth="2"
      strokeDasharray="6 8"
      opacity="0.45"
    />
  </svg>
);

const BreakoutArt = ({ color }: ArtProps) => (
  <svg viewBox="0 0 100 100" fill="none" className="h-full w-full">
    <g fill={color}>
      <rect x="12" y="16" width="20" height="8" opacity="0.9" />
      <rect x="36" y="16" width="20" height="8" opacity="0.7" />
      <rect x="60" y="16" width="20" height="8" opacity="0.9" />
      <rect x="12" y="28" width="20" height="8" opacity="0.6" />
      <rect x="36" y="28" width="20" height="8" opacity="0.85" />
      <rect x="60" y="28" width="20" height="8" opacity="0.55" />
    </g>
    <circle cx="52" cy="58" r="5" fill={color} />
    <rect x="36" y="80" width="30" height="7" rx="3" fill={color} />
  </svg>
);

const SimonArt = ({ color }: ArtProps) => (
  <svg viewBox="0 0 100 100" fill="none" className="h-full w-full">
    <g stroke={color} strokeWidth="3">
      <path d="M50 12 A38 38 0 0 0 12 50 L46 50 Z" fill={color} fillOpacity="0.55" />
      <path d="M50 12 A38 38 0 0 1 88 50 L54 50 Z" fill={color} fillOpacity="0.15" />
      <path d="M12 54 A38 38 0 0 0 50 88 L50 54 Z" fill={color} fillOpacity="0.15" />
      <path d="M54 54 A38 38 0 0 1 50 88 L50 54 Z" fill={color} fillOpacity="0.4" />
      <path d="M88 54 A38 38 0 0 1 50 88 L50 54 Z" fill={color} fillOpacity="0.4" />
    </g>
    <circle cx="50" cy="50" r="11" fill="#07030f" stroke={color} strokeWidth="3" />
  </svg>
);

const FallbackArt = ({ color }: ArtProps) => (
  <svg viewBox="0 0 100 100" fill="none" className="h-full w-full">
    <rect
      x="18"
      y="18"
      width="64"
      height="64"
      stroke={color}
      strokeWidth="3"
      strokeDasharray="7 7"
      opacity="0.6"
    />
    <text
      x="50"
      y="58"
      textAnchor="middle"
      fill={color}
      fontSize="26"
      fontFamily="monospace"
      opacity="0.8"
    >
      ?
    </text>
  </svg>
);

const ART: Record<string, (props: ArtProps) => React.ReactElement> = {
  "tic-tac-toe": TicTacToeArt,
  snake: SnakeArt,
  pong: PongArt,
  breakout: BreakoutArt,
  simon: SimonArt,
};

export function CabinetArt({ slug, color }: { slug: string; color: string }) {
  const Art = ART[slug] ?? FallbackArt;
  return <Art color={color} />;
}
