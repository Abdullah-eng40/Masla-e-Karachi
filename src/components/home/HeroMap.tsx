import type { CSSProperties } from "react";
import { Badge, Icon } from "@/components/ui";

export interface HeroMapProps {
  caption: string;
  labels: { pending: string; inProgress: string; resolved: string };
}

/** Per-element animation delay. The mek-hero-* (globals.css) and mek-live-* (motion-live.css) utilities read it as var(--d). */
const delay = (ms: number) => ({ "--d": `${ms}ms` }) as CSSProperties;

// Timeline (ms), counted from the moment the intro video is gone (see "Home hero intro gate" in globals.css):
// road draws 0-1800, pins pop at 600 / 1400 / 2200, the matching badge lights up with its pin,
// the skeleton lines shimmer at ~2800, then the card floats.
// Live loop (9 s cycle, also starts when the intro is done): the road glint, the pending pin blink and the first
// badge turn start at LOOP_START_MS; the badges take turns 3 s apart and the resolved pin glows in its badge's turn.
const PIN_PENDING_MS = 600;
const PIN_PROGRESS_MS = 1400;
const PIN_RESOLVED_MS = 2200;
const LOOP_START_MS = 2800;
const LOOP_STEP_MS = 3000;

/**
 * Abstract Karachi street-grid illustration for the Home hero. Pure SVG + CSS,
 * no image files and no invented data: it only shows how a report appears
 * on the public map (a pin, a status badge and a complaint card outline).
 *
 * Motion: CSS only (no JS, stays a server component). The base styles of all elements ARE the final state; the
 * animations only play "from" a hidden or shifted state. Only transform, opacity and stroke-dashoffset are animated
 * (no layout shift, the SVG viewBox stays 0 0 480 340). The intro utilities live in src/app/globals.css (mek-hero-*),
 * the repeating loop in src/app/motion-live.css (mek-live-*). Live classes sit on their own element, never on the
 * same element as an intro class (two animations on one element would replace each other).
 *
 * Intro gate: while the intro video is on screen (<html class="intro-pending">) every animation inside the map is
 * paused (globals.css), so the road drawing and the pins popping start only after the video is gone.
 *
 * Reduce motion: the mek-hero-* / mek-live-* classes keep the `motion-safe:` prefix, so nothing moves. Instead the
 * elements that have an intro animation also carry `mek-reduced-fade` (globals.css): with "reduce motion" ON they
 * only fade in softly (opacity only, no movement), so the box does not look dead. Without "reduce motion" that
 * class does nothing.
 */
export default function HeroMap({ caption, labels }: HeroMapProps) {
  return (
    <figure className="relative mx-auto w-full max-w-xl" aria-label={caption}>
      <div className="card-raised overflow-hidden rounded-[var(--radius-panel)] p-3">
        <div className="mb-3 flex items-center justify-between gap-3 px-2 pt-1">
          <span className="eyebrow flex items-center gap-2">
            <Icon name="map" size={16} className="shrink-0 text-ink-2" />
            {caption}
          </span>
          <span dir="ltr" className="flex shrink-0 items-center gap-1.5 text-xs font-medium text-ink-2" aria-hidden="true">
            <span className="h-2 w-2 rounded-full bg-neon motion-safe:animate-pulse" />
            LIVE
          </span>
        </div>

        <div className="relative overflow-hidden rounded-[var(--radius-card)] border border-[var(--card-border)] bg-bg-deep">
          <svg viewBox="0 0 480 340" className="block h-auto w-full" role="presentation" aria-hidden="true">
            <defs>
              <linearGradient id="hero-road" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" style={{ stopColor: "var(--color-neon)", stopOpacity: 0 }} />
                <stop offset="0.5" style={{ stopColor: "var(--color-neon)", stopOpacity: 0.7 }} />
                <stop offset="1" style={{ stopColor: "var(--color-neon)", stopOpacity: 0 }} />
              </linearGradient>
            </defs>
            <g className="stroke-line" strokeOpacity="0.45" strokeWidth="1">
              {[60, 120, 180, 240, 300, 360, 420].map((x) => (
                <line key={`v${x}`} x1={x} y1="0" x2={x} y2="340" />
              ))}
              {[50, 100, 150, 200, 250, 300].map((y) => (
                <line key={`h${y}`} x1="0" y1={y} x2="480" y2={y} />
              ))}
            </g>
            <g className="fill-surface-2 stroke-line" fillOpacity="0.9" strokeOpacity="0.6">
              {[
                { x: 70, y: 60 },
                { x: 190, y: 110 },
                { x: 310, y: 60 },
                { x: 130, y: 210 },
                { x: 370, y: 160 },
                { x: 250, y: 260 },
              ].map((b, i) => (
                <rect
                  key={`${b.x}-${b.y}`}
                  x={b.x}
                  y={b.y}
                  width="40"
                  height="30"
                  rx="4"
                  className="mek-reduced-fade motion-safe:mek-hero-rise"
                  style={delay(150 + i * 110)}
                />
              ))}
            </g>
            {/* Road: draws itself once (pathLength 1 makes the dash numbers 0..1), then a light dash travels along it every cycle. */}
            <path
              d="M0 300 C110 240 170 230 240 170 S390 70 480 30"
              pathLength="1"
              fill="none"
              stroke="url(#hero-road)"
              strokeWidth="3"
              strokeLinecap="round"
              className="mek-reduced-fade motion-safe:mek-hero-road"
            />
            <path
              d="M0 300 C110 240 170 230 240 170 S390 70 480 30"
              pathLength="1"
              fill="none"
              strokeOpacity="0"
              strokeWidth="2"
              strokeLinecap="round"
              strokeDasharray="0.12 1"
              className="stroke-ink motion-safe:mek-live-glint"
              style={delay(LOOP_START_MS)}
            />

            {/* Pending: outlined white pin */}
            <g transform="translate(120 130)">
              <g className="motion-safe:mek-hero-pop mek-reduced-fade" style={delay(PIN_PENDING_MS)}>
                <g className="motion-safe:mek-live-blink" style={delay(LOOP_START_MS)}>
                  <circle r="9" className="fill-bg stroke-ink" strokeWidth="2" />
                  <circle r="3" className="fill-ink" />
                </g>
              </g>
            </g>
            {/* In progress: neon outline with a soft pulse ring that starts once the pin has popped */}
            <g transform="translate(290 190)">
              <g className="motion-safe:mek-hero-pop mek-reduced-fade" style={delay(PIN_PROGRESS_MS)}>
                <circle r="9" fill="none" strokeWidth="2" className="stroke-warn motion-safe:mek-hero-ring" style={delay(PIN_PROGRESS_MS + 500)} />
                <circle r="9" className="fill-bg stroke-warn" strokeWidth="2" />
                <circle r="3" className="fill-warn" />
              </g>
            </g>
            {/* Resolved: solid neon pin with a check that is drawn after the pin has popped; a soft halo glows in its badge's turn (invisible when static) */}
            <g transform="translate(380 90)">
              <g className="motion-safe:mek-hero-pop mek-reduced-fade" style={delay(PIN_RESOLVED_MS)}>
                <circle r="11" opacity="0" className="fill-lime motion-safe:mek-live-glow" style={delay(LOOP_START_MS + 2 * LOOP_STEP_MS)} />
                <circle r="11" className="fill-lime" />
                <path
                  d="M-4.5 0.5l3 3 6-6.5"
                  fill="none"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeDasharray="30"
                  className="stroke-on-lime motion-safe:mek-hero-check mek-reduced-fade"
                  style={delay(PIN_RESOLVED_MS + 350)}
                />
              </g>
            </g>
          </svg>

          <div className="pointer-events-none absolute inset-x-3 bottom-3 flex flex-wrap gap-2">
            <span className="inline-flex motion-safe:mek-live-badge" style={delay(LOOP_START_MS)}>
              <Badge variant="pending" className="bg-bg-deep mek-reduced-fade motion-safe:mek-hero-badge" style={delay(PIN_PENDING_MS)}>
                {labels.pending}
              </Badge>
            </span>
            <span className="inline-flex motion-safe:mek-live-badge" style={delay(LOOP_START_MS + LOOP_STEP_MS)}>
              <Badge variant="inProgress" className="bg-bg-deep mek-reduced-fade motion-safe:mek-hero-badge" style={delay(PIN_PROGRESS_MS)}>
                {labels.inProgress}
              </Badge>
            </span>
            <span className="inline-flex motion-safe:mek-live-badge" style={delay(LOOP_START_MS + 2 * LOOP_STEP_MS)}>
              <Badge variant="resolved" className="bg-bg-deep mek-reduced-fade motion-safe:mek-hero-badge" style={delay(PIN_RESOLVED_MS)}>
                {labels.resolved}
              </Badge>
            </span>
          </div>
        </div>

        {/* Complaint card outline: shape only, no fake text. The lines shimmer again every cycle, and the card floats. */}
        <div
          className="mt-3 flex items-center gap-3 rounded-[var(--radius-card)] bg-surface-3 p-3 motion-safe:mek-hero-float mek-reduced-fade"
          style={delay(4200)}
          aria-hidden="true"
        >
          <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-[var(--radius-input)] bg-surface-1 text-ink-2">
            <Icon name="camera" size={24} />
          </span>
          <span className="flex min-w-0 flex-1 flex-col gap-2">
            <span className="relative h-2.5 w-3/4 overflow-hidden rounded-full bg-line/70">
              <span className="absolute inset-0 bg-gradient-to-r from-transparent via-ink/20 to-transparent [transform:translateX(-100%)] motion-safe:mek-live-sweep" style={delay(2800)} />
            </span>
            <span className="relative h-2.5 w-1/2 overflow-hidden rounded-full bg-line/40">
              <span className="absolute inset-0 bg-gradient-to-r from-transparent via-ink/20 to-transparent [transform:translateX(-100%)] motion-safe:mek-live-sweep" style={delay(3000)} />
            </span>
          </span>
          <Icon name="map-pin" size={18} className="text-ink-2" />
        </div>
      </div>
    </figure>
  );
}
