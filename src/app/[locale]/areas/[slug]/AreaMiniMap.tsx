export interface AreaMapPoint {
  id: string;
  latitude: number;
  longitude: number;
  resolved: boolean;
}

const W = 400;
const H = 240;
const PAD = 36;
// One degree of longitude is shorter than one of latitude at Karachi's latitude (about 25 N).
const LNG_SCALE = 0.906;

/**
 * Small locator map for the Area page: the report locations of one area drawn as pins on a faint grid.
 * Pure inline SVG (no tiles, no script, no network), so it is instant and works on slow connections.
 * The full interactive map is one click away on the Live Map page.
 */
export default function AreaMiniMap({
  points,
  label,
  legendResolved,
  legendOpen,
}: {
  points: AreaMapPoint[];
  label: string;
  legendResolved: string;
  legendOpen: string;
}) {
  const shown = points.slice(0, 80);
  const lats = shown.map((p) => p.latitude);
  const lngs = shown.map((p) => p.longitude * LNG_SCALE);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs);
  const maxLng = Math.max(...lngs);
  const span = Math.max(maxLat - minLat, maxLng - minLng, 0.004);
  const cx = (minLng + maxLng) / 2;
  const cy = (minLat + maxLat) / 2;
  const scale = (Math.min(W, H) - PAD * 2) / span;

  const placed = shown.map((p) => ({
    id: p.id,
    resolved: p.resolved,
    x: W / 2 + (p.longitude * LNG_SCALE - cx) * scale,
    y: H / 2 - (p.latitude - cy) * scale,
  }));

  return (
    <figure className="flex h-full flex-col gap-3">
      {/* The map is never mirrored in RTL: north stays up and east stays right. */}
      <div dir="ltr" className="relative overflow-hidden rounded-xl border border-line bg-bg-deep">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="block h-auto w-full">
          <defs>
            <pattern id="area-grid" width="40" height="40" patternUnits="userSpaceOnUse">
              <path d="M40 0H0V40" fill="none" stroke="currentColor" strokeOpacity="0.08" strokeWidth="1" />
            </pattern>
            <radialGradient id="area-glow" cx="50%" cy="50%" r="60%">
              <stop offset="0%" stopColor="#C3FF01" stopOpacity="0.08" />
              <stop offset="100%" stopColor="#C3FF01" stopOpacity="0" />
            </radialGradient>
          </defs>
          <rect width={W} height={H} fill="url(#area-grid)" />
          <rect width={W} height={H} fill="url(#area-glow)" />
          {placed.map((p) =>
            p.resolved ? (
              <g key={p.id}>
                <circle cx={p.x} cy={p.y} r="9" fill="#C3FF01" fillOpacity="0.2" />
                <circle cx={p.x} cy={p.y} r="4.5" fill="#C3FF01" stroke="#0C1010" strokeWidth="1.5" />
              </g>
            ) : (
              <g key={p.id}>
                <circle cx={p.x} cy={p.y} r="9" fill="currentColor" fillOpacity="0.1" />
                <circle cx={p.x} cy={p.y} r="4.5" fill="#0C1010" stroke="#ffffff" strokeWidth="2" />
              </g>
            )
          )}
        </svg>
      </div>
      <figcaption className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-ink-2">
        <span className="inline-flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-full bg-neon" aria-hidden="true" />
          {legendResolved}
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-full border-2 border-ink bg-bg" aria-hidden="true" />
          {legendOpen}
        </span>
      </figcaption>
    </figure>
  );
}
