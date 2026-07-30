/**
 * The arcade backdrop: star field, retro sun, wireframe range, scrolling grid.
 *
 * Deliberately CSS/SVG only — no canvas, no JS per frame. It sits behind every
 * page, so it has to be cheap and it has to survive prefers-reduced-motion.
 */

/* Fixed positions, not Math.random(): random stars would differ between the
   server render and the client render and trip a hydration mismatch. */
const STARS = [
  { x: 4, y: 8, s: 2, d: 0 },
  { x: 11, y: 22, s: 1, d: 1.2 },
  { x: 17, y: 5, s: 1, d: 2.4 },
  { x: 23, y: 30, s: 2, d: 0.6 },
  { x: 29, y: 14, s: 1, d: 3 },
  { x: 35, y: 25, s: 1, d: 1.8 },
  { x: 41, y: 7, s: 2, d: 2.2 },
  { x: 47, y: 19, s: 1, d: 0.4 },
  { x: 53, y: 11, s: 1, d: 2.8 },
  { x: 59, y: 28, s: 2, d: 1.4 },
  { x: 65, y: 6, s: 1, d: 3.4 },
  { x: 71, y: 21, s: 1, d: 0.9 },
  { x: 77, y: 13, s: 2, d: 2.6 },
  { x: 83, y: 27, s: 1, d: 1.6 },
  { x: 89, y: 9, s: 1, d: 3.2 },
  { x: 94, y: 18, s: 2, d: 0.2 },
  { x: 8, y: 33, s: 1, d: 2 },
  { x: 26, y: 3, s: 1, d: 1 },
  { x: 68, y: 34, s: 1, d: 2.9 },
  { x: 86, y: 2, s: 1, d: 1.7 },
];

export function SynthwaveScene() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-20 overflow-hidden bg-void"
    >
      {/* Sky: violet void bleeding into magenta at the horizon */}
      <div className="absolute inset-0 bg-[linear-gradient(to_bottom,#07030f_0%,#12062b_30%,#2a0f4d_52%,#7a1a6b_62%,#ff2a6d_66%,#12062b_68%,#07030f_100%)]" />

      {/* Stars, only above the horizon */}
      <div className="absolute inset-x-0 top-0 h-[62%]">
        {STARS.map((star, i) => (
          <span
            key={i}
            className="absolute rounded-full bg-ink animate-star-twinkle"
            style={{
              left: `${star.x}%`,
              top: `${star.y}%`,
              width: `${star.s}px`,
              height: `${star.s}px`,
              animationDelay: `${star.d}s`,
            }}
          />
        ))}
      </div>

      {/* The sun. Banded lower half is the signature retro move. */}
      <div className="absolute left-1/2 top-[7%] w-[min(34vw,320px)] -translate-x-1/2 animate-sun-drift">
        <div className="relative aspect-square">
          <div
            className="absolute inset-0 rounded-full"
            style={{
              background:
                "linear-gradient(to bottom, #FFE9A3 0%, #FFB627 26%, #FF6C11 55%, #FF2A6D 82%, #B026FF 100%)",
            }}
          />
          {/* Slits cut through the lower portion */}
          <div
            className="absolute inset-0 rounded-full"
            style={{
              background:
                "repeating-linear-gradient(to bottom, transparent 0 9px, #12062b 9px 15px)",
              maskImage:
                "linear-gradient(to bottom, transparent 44%, #000 52%, #000 100%)",
              WebkitMaskImage:
                "linear-gradient(to bottom, transparent 44%, #000 52%, #000 100%)",
            }}
          />
          {/* Bloom */}
          <div className="absolute inset-0 rounded-full blur-3xl opacity-60 bg-[radial-gradient(circle,#FF6C11_0%,#FF2A6D_45%,transparent_70%)]" />
        </div>
      </div>

      {/* Wireframe mountain range, sitting on the horizon */}
      <svg
        className="absolute inset-x-0 top-[42%] h-[22%] w-full [filter:drop-shadow(0_0_6px_#05D9E8)]"
        viewBox="0 0 1200 300"
        preserveAspectRatio="none"
        fill="none"
      >
        <path
          d="M0,300 L60,210 L120,240 L200,150 L260,190 L340,110 L420,175 L500,95 L560,150 L640,60 L720,140 L800,90 L880,170 L960,120 L1040,200 L1120,160 L1200,230 L1200,300 Z"
          fill="#0B0524"
          stroke="#05D9E8"
          strokeWidth="2"
        />
        {/* Contour lines give the range its faceted, low-poly read */}
        <g stroke="#B026FF" strokeWidth="1" opacity="0.55">
          <path d="M200,150 L200,300 M340,110 L340,300 M500,95 L500,300 M640,60 L640,300 M800,90 L800,300 M960,120 L960,300 M1120,160 L1120,300" />
          <path d="M0,255 L1200,255 M0,280 L1200,280" opacity="0.4" />
        </g>
      </svg>

      {/* Horizon flare */}
      <div className="absolute inset-x-0 top-[63.5%] h-px bg-neon-pink shadow-[0_0_18px_6px_#FF2A6D]" />

      {/* Grid floor — perspective plane scrolling toward the viewer */}
      <div className="absolute inset-x-0 bottom-0 top-[64%] [perspective:280px] [perspective-origin:50%_0%]">
        <div
          className="absolute inset-0 origin-top animate-grid-scroll [transform:rotateX(76deg)]"
          style={{
            backgroundImage:
              "linear-gradient(to right, rgba(5,217,232,0.55) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,42,109,0.55) 1px, transparent 1px)",
            backgroundSize: "60px 60px",
          }}
        />
        {/* Fade the far edge so the grid dissolves into the horizon */}
        <div className="absolute inset-0 bg-[linear-gradient(to_bottom,#07030f_0%,transparent_28%)]" />
      </div>

      {/* Vignette */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_45%,rgba(7,3,15,0.85)_100%)]" />

      {/* Readability scrim. The scene is fixed, so every scrolled section
          passes over it — without this, body copy sits on top of a bright
          neon grid. Smoked glass keeps the art legible and the words too. */}
      <div className="absolute inset-0 bg-void/60" />
      <div className="absolute inset-0 bg-[linear-gradient(to_bottom,rgba(7,3,15,0.35)_0%,rgba(7,3,15,0.15)_30%,rgba(7,3,15,0.55)_70%,rgba(7,3,15,0.8)_100%)]" />
    </div>
  );
}
