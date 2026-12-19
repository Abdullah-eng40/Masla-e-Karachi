"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { Icon, SafeImage, cn } from "@/components/ui";
import { getLocaleFromPathname } from "@/components/layout/locale";
import { getMessages } from "@/messages";

export interface BeforeAfterPhotosProps {
  /** May be an empty string (video-only report, or media withheld by the server). */
  beforePhotoUrl: string;
  beforeVideoUrl?: string | null;
  afterPhotoUrl?: string | null;
  className?: string;
}

/**
 * Shows the original ("before") photo or video (new reports are photo-only, older
 * ones may still have a video) and, once someone has claimed the problem is fixed,
 * the "after" photo next to it so people can compare before voting. The "before"
 * media - photo OR video - stays visible when the after photo arrives.
 */
export default function BeforeAfterPhotos({
  beforePhotoUrl,
  beforeVideoUrl,
  afterPhotoUrl,
  className,
}: BeforeAfterPhotosProps) {
  const pathname = usePathname();
  const messages = getMessages(getLocaleFromPathname(pathname));
  const { before: beforeLabel, after: afterLabel } = messages.common;
  const emptyText = messages.complaint.noPhoto;
  const [activeTab, setActiveTab] = useState<"before" | "after">("before");

  if (!afterPhotoUrl) {
    return (
      <div className={className}>
        <MediaPane
          photoUrl={beforePhotoUrl}
          videoUrl={beforeVideoUrl}
          alt={beforeLabel}
          emptyText={emptyText}
          sizes="(min-width: 1024px) 760px, 100vw"
          priority
        />
      </div>
    );
  }

  return (
    <div className={className}>
      {/* Tablet and desktop: side by side */}
      <div className="hidden gap-3 sm:grid sm:grid-cols-2">
        <MediaPane photoUrl={beforePhotoUrl} videoUrl={beforeVideoUrl} alt={beforeLabel} label={beforeLabel} emptyText={emptyText} sizes="(min-width: 1024px) 380px, 50vw" />
        <MediaPane photoUrl={afterPhotoUrl} alt={afterLabel} label={afterLabel} emptyText={emptyText} sizes="(min-width: 1024px) 380px, 50vw" accent />
      </div>

      {/* Phone: one at a time, with a segmented switch */}
      <div className="sm:hidden">
        <div role="group" aria-label={`${beforeLabel} / ${afterLabel}`} className="mb-3 grid grid-cols-2 gap-1 rounded-xl border border-line bg-surface-1 p-1">
          {(["before", "after"] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              aria-pressed={activeTab === tab}
              className={cn(
                "min-h-10 rounded-lg text-sm font-semibold transition-colors duration-200",
                activeTab === tab ? "bg-ink text-bg" : "text-ink-2 hover:bg-surface-3 hover:text-ink"
              )}
            >
              {tab === "before" ? beforeLabel : afterLabel}
            </button>
          ))}
        </div>
        {activeTab === "before" ? (
          <MediaPane photoUrl={beforePhotoUrl} videoUrl={beforeVideoUrl} alt={beforeLabel} emptyText={emptyText} sizes="100vw" />
        ) : (
          <MediaPane photoUrl={afterPhotoUrl} alt={afterLabel} emptyText={emptyText} sizes="100vw" accent />
        )}
      </div>
    </div>
  );
}

interface MediaPaneProps {
  photoUrl: string;
  videoUrl?: string | null;
  alt: string;
  emptyText: string;
  sizes: string;
  label?: string;
  accent?: boolean;
  priority?: boolean;
}

/** One 16:9 frame: video if there is one, else the photo, else a quiet placeholder. */
function MediaPane({ photoUrl, videoUrl, alt, emptyText, sizes, label, accent = false, priority = false }: MediaPaneProps) {
  return (
    <figure
      className={cn(
        "relative aspect-video w-full overflow-hidden rounded-2xl border bg-surface-2",
        accent ? "border-ink" : "border-[var(--card-border)]"
      )}
    >
      {videoUrl ? (
        <video src={videoUrl} controls playsInline preload="metadata" aria-label={alt} className="h-full w-full bg-black object-contain" />
      ) : photoUrl ? (
        <>
          <SafeImage src={photoUrl} alt={alt} fill sizes={sizes} className="object-cover" priority={priority} fallback={<div className="bg-grid absolute inset-0 bg-surface-2" aria-hidden="true" />} />
        </>
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-grid bg-surface-2 text-ink-3">
          <span className="flex h-14 w-14 items-center justify-center rounded-[var(--radius-card)] border border-[var(--card-border)]" aria-hidden="true">
            <Icon name="camera" size={26} />
          </span>
          <span className="text-sm">{emptyText}</span>
        </div>
      )}
      {label && (
        <figcaption
          className={cn(
            "pointer-events-none absolute start-3 top-3 rounded-[var(--radius-chip)] px-3 py-1 font-mono text-xs font-semibold uppercase",
            accent ? "bg-lime text-on-lime" : "border border-line bg-bg-deep text-ink"
          )}
        >
          {label}
        </figcaption>
      )}
    </figure>
  );
}
