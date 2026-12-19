import type { ReactNode } from "react";
import { Icon, SafeImage } from "@/components/ui";

/** Illustration files the owner adds under public/images/empty/ (IMG-EMPTY-*). Missing files fall back to the icon. */
export type EmptyIllustration = "no-data" | "error" | "not-found";

const ILLUSTRATIONS: Record<EmptyIllustration, string> = {
  "no-data": "/images/empty/no-data.webp",
  error: "/images/empty/service-unavailable.webp",
  "not-found": "/images/empty/not-found.webp",
};

/**
 * Calm box for "nothing here". `icon` accepts a ReactNode (for example <Icon name="trophy" />); plain text values are ignored:
 * older call sites passed emoji strings, and the design has no emoji, so they fall back to the default inbox icon.
 * `illustration` is the optional picture slot: it shows the file when it exists and the icon when it does not.
 */
export default function EmptyState({
  icon,
  message,
  title,
  children,
  illustration,
}: {
  icon?: ReactNode;
  message: string;
  title?: string;
  children?: ReactNode;
  illustration?: EmptyIllustration;
}) {
  const custom = icon && typeof icon !== "string" ? icon : null;
  const iconBadge = (
    <span className="flex h-16 w-16 items-center justify-center rounded-[var(--radius-card)] border border-line text-ink-2" aria-hidden="true">
      {custom ?? <Icon name="inbox" size={28} />}
    </span>
  );

  return (
    <div className="flex flex-col items-center gap-4 rounded-[var(--radius-card)] border border-dashed border-line bg-surface-1 px-6 py-14 text-center">
      {illustration ? (
        <SafeImage src={ILLUSTRATIONS[illustration]} alt="" width={480} height={320} sizes="240px" className="h-auto w-48 max-w-full sm:w-60" fallback={iconBadge} />
      ) : (
        iconBadge
      )}
      {title && <p className="font-display text-xl font-semibold text-ink">{title}</p>}
      <p className="max-w-md text-sm text-ink-2 sm:text-base">{message}</p>
      {children}
    </div>
  );
}
