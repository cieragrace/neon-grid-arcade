/**
 * CRT screen simulation laid over the whole viewport: static scanlines, a slow
 * refresh sweep, and an occasional flicker. Purely decorative.
 */
export function CRTOverlay() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-50 overflow-hidden"
    >
      {/* Static scanlines */}
      <div
        className="absolute inset-0 opacity-[0.22] animate-flicker"
        style={{
          backgroundImage:
            "repeating-linear-gradient(to bottom, rgba(0,0,0,0.65) 0px, rgba(0,0,0,0.65) 1px, transparent 1px, transparent 3px)",
        }}
      />
      {/* Slow refresh bar travelling down the tube */}
      <div className="absolute inset-x-0 h-24 animate-scanline-sweep bg-[linear-gradient(to_bottom,transparent,rgba(77,238,234,0.05),transparent)]" />
      {/* Corner darkening, like glass curvature */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_60%,rgba(7,3,15,0.55)_100%)]" />
    </div>
  );
}
