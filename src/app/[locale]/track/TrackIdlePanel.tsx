import type { CSSProperties } from "react";
import { Icon } from "@/components/ui";

export interface TrackIdlePanelProps {
  /** Already translated texts (t.idleTitle, t.idleBody and the three stage labels). */
  title: string;
  body: string;
  stageLabels: [string, string, string];
}

/** Per-element animation delay. The mek-live-* utilities in motion-live.css read it as var(--d). */
const delay = (ms: number) => ({ "--d": `${ms}ms` }) as CSSProperties;

// The three stage dots light up one after another; both connecting lines fill in between them.
// Full class names are written out on purpose: Tailwind only generates classes it can read as complete strings.
const DOT_CLASSES = ["motion-safe:mek-live-track-dot-1", "motion-safe:mek-live-track-dot-2", "motion-safe:mek-live-track-dot-3"] as const;
const LINE_CLASSES = ["motion-safe:mek-live-track-line-1", "motion-safe:mek-live-track-line-2"] as const;

/**
 * The empty state of the Track page ("Your report status will appear here"). Same motion language as the
 * Home hero card: pulse rings and a soft radar sweep behind the target icon, and the three stages
 * (Reported, In progress, Resolved) lighting up in a calm 7.2 s loop.
 *
 * Server-safe: no hooks, no state, no random values or dates (no hydration risk). CSS-only motion from
 * src/app/motion-live.css, always with the `motion-safe:` prefix: with "reduce motion" the finished static
 * panel is shown. Everything decorative is aria-hidden; the title and the body stay readable by screen readers.
 */
export default function TrackIdlePanel({ title, body, stageLabels }: TrackIdlePanelProps) {
  return (
    <div className="relative flex flex-col items-center gap-6 overflow-hidden rounded-2xl border border-dashed border-line bg-surface-1/60 px-6 py-12 text-center sm:py-16">
      <div className="bg-glow-neon absolute -top-24 start-1/2 h-72 w-[28rem] -translate-x-1/2 rtl:translate-x-1/2" aria-hidden="true" />

      {/* Radar: faint static rings, expanding pulse rings, a slow sweep and the target icon */}
      <div className="relative flex h-32 w-32 items-center justify-center" aria-hidden="true">
        <span className="absolute inset-0 rounded-full border border-neon/15 motion-safe:animate-glow-breathe" />
        <span className="absolute inset-4 rounded-full border border-neon/25 motion-safe:animate-glow-breathe [animation-delay:600ms]" />
        <span className="absolute inset-8 rounded-full border border-neon/40 motion-safe:animate-glow-breathe [animation-delay:1200ms]" />
        {[0, 800, 1600].map((ms) => (
          <span key={ms} className="absolute inset-0 rounded-full border border-neon/50 opacity-0 motion-safe:mek-live-track-ring" style={delay(ms)} />
        ))}
        <span className="absolute inset-1 rounded-full opacity-0 [background:conic-gradient(from_0deg,transparent_0%,transparent_72%,rgba(195,255,1,0.28)_100%)] motion-safe:mek-live-track-sweep" />
        <span className="relative flex h-14 w-14 items-center justify-center rounded-full bg-surface-3 text-ink">
          <Icon name="target" size={26} />
        </span>
      </div>

      <div className="relative flex flex-col gap-2">
        <p className="text-lg font-semibold text-ink sm:text-xl">{title}</p>
        <p className="mx-auto max-w-md text-sm leading-relaxed text-ink-2 sm:text-base">{body}</p>
      </div>

      {/* Stages: Reported -> In progress -> Resolved */}
      <div className="relative w-full max-w-md" aria-hidden="true">
        <ol className="grid grid-cols-3">
          {stageLabels.map((label, index) => (
            <li key={label} className="relative flex flex-col items-center gap-2.5 text-center">
              {index < stageLabels.length - 1 && (
                <span className="absolute top-4 h-0.5 w-[calc(100%-2.5rem)] -translate-y-1/2 overflow-hidden rounded-full bg-line/70 start-[calc(50%+1.25rem)]">
                  <span className={`absolute inset-0 origin-left rounded-full bg-neon/80 opacity-0 rtl:origin-right ${LINE_CLASSES[index]}`} />
                </span>
              )}
              <span className="relative flex h-8 w-8 items-center justify-center rounded-full border-2 border-line bg-surface-1 text-ink-3">
                <span className="h-2 w-2 rounded-full bg-line" />
                <span
                  className={`absolute -inset-0.5 flex items-center justify-center rounded-full border-2 border-ink bg-ink text-bg opacity-0 ${DOT_CLASSES[index]}`}
                >
                  <Icon name="check" size={16} />
                </span>
              </span>
              <span className="px-1 text-xs font-semibold leading-snug text-ink-3 sm:text-sm">{label}</span>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
