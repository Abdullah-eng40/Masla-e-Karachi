"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Button, CategoryIcon, Icon, Modal, SafeImage, cn } from "@/components/ui";
import { getLocaleFromPathname } from "@/components/layout/locale";
import { formatMessage, getMessages } from "@/messages";
import { CATEGORIES } from "@/components/report/CategoryStep";
import type { ComplaintSummary } from "./types";
import { formatDaysAgo, getCategoryLabel } from "./types";
import StatusBadge from "./StatusBadge";
import { buildShareContent, buildShareLinks, copyText, getBaseUrl, getEnvSiteUrl } from "./share-links";

export interface ComplaintCardProps {
  complaint: ComplaintSummary;
  className?: string;
}

/** Native share sheet exists on most phones. Server render + hydration assume "no". */
function subscribeNever(): () => void {
  return () => {};
}
function getCanNativeShare(): boolean {
  return typeof navigator !== "undefined" && typeof navigator.share === "function";
}
function getCanNativeShareOnServer(): boolean {
  return false;
}

const SHARE_ROW_CLASS =
  "inline-flex min-h-11 w-full items-center gap-3 rounded-xl border border-line bg-surface-2 px-4 text-[15px] font-medium text-ink transition-colors hover:border-neon/40 hover:bg-surface-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neon";

/**
 * Small share icon for the card footer. It opens a dialog (not an inline popup, so the
 * card's rounded overflow never clips it) with WhatsApp, Facebook, X, Telegram, Copy link
 * and the phone's own Share... where the browser has one. There is no Instagram button:
 * Instagram has no web share link, so people use Copy link or the phone's Share... menu.
 * Sensitive reports share a generic message with no category or area.
 */
function CardShare({ complaint, isSensitive }: { complaint: ComplaintSummary; isSensitive: boolean }) {
  const pathname = usePathname();
  const locale = getLocaleFromPathname(pathname);
  const t = getMessages(locale).complaint;
  const canNativeShare = useSyncExternalStore(subscribeNever, getCanNativeShare, getCanNativeShareOnServer);
  const baseUrl = useSyncExternalStore(subscribeNever, getBaseUrl, getEnvSiteUrl);
  const [open, setOpen] = useState(false);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const resetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const content = buildShareContent({
    baseUrl,
    locale,
    complaintId: complaint.id,
    categoryLabelEn: getCategoryLabel(complaint.category, "en"),
    categoryLabelUr: getCategoryLabel(complaint.category, "ur"),
    areaName: complaint.areaName,
    isSensitive,
  });
  const links = open ? buildShareLinks(content) : null;

  function close() {
    setOpen(false);
    setCopyState("idle");
    if (resetTimer.current) clearTimeout(resetTimer.current);
  }

  async function handleCopy() {
    const ok = await copyText(content.url);
    setCopyState(ok ? "copied" : "failed");
    if (resetTimer.current) clearTimeout(resetTimer.current);
    resetTimer.current = setTimeout(() => setCopyState("idle"), 2500);
  }

  async function handleNativeShare() {
    try {
      // The link goes in the `url` field only, so apps do not show it twice.
      await navigator.share({ title: "Masla-e-Karachi", text: `${content.lineEn}\n${content.lineUr}`, url: content.url });
    } catch {
      // The visitor closed the share sheet (AbortError) or it is not allowed: nothing to do.
    }
  }

  const platforms = links
    ? [
        { key: "whatsapp", href: links.whatsapp, label: t.shareWhatsApp },
        { key: "facebook", href: links.facebook, label: t.shareFacebook },
        { key: "x", href: links.x, label: t.shareX },
        { key: "telegram", href: links.telegram, label: t.shareTelegram },
      ]
    : [];

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={t.shareOpen}
        title={t.shareOpen}
        className="relative z-10 inline-flex h-9 w-9 items-center justify-center rounded-lg text-ink-3 transition-colors hover:bg-surface-3 hover:text-neon focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neon"
      >
        <Icon name="share" size={18} />
      </button>

      <Modal open={open} onClose={close} title={t.shareTitle} description={t.shareHint} size="sm">
        <div className="flex flex-col gap-2">
          {platforms.map((p) => (
            <a key={p.key} href={p.href} target="_blank" rel="noopener noreferrer" className={SHARE_ROW_CLASS}>
              <Icon name="external-link" size={18} className="text-neon" />
              {p.label}
            </a>
          ))}
          <Button type="button" variant="outline" onClick={handleCopy} fullWidth>
            <Icon name={copyState === "copied" ? "check" : "copy"} size={18} />
            {copyState === "copied" ? t.shareCopied : t.shareCopy}
          </Button>
          {canNativeShare && (
            <Button type="button" variant="outline" onClick={handleNativeShare} fullWidth>
              <Icon name="share" size={18} />
              {t.shareNative}
            </Button>
          )}
          <p aria-live="polite" role="status" className="min-h-4 text-xs text-danger">
            {copyState === "failed" ? t.shareCopyFailed : ""}
          </p>
        </div>
      </Modal>
    </>
  );
}

/** Calm stand-in for a photo: grid, one icon, no colour fill. */
function CardPhotoFallback({ id }: { id: ComplaintSummary["category"] }) {
  return (
    <div className="bg-grid absolute inset-0 flex items-center justify-center bg-surface-2 text-ink-3" aria-hidden="true">
      <CategoryIcon id={id} size={36} />
    </div>
  );
}

/**
 * Complaint summary card used on Home, Feed, Area and Authority pages.
 * Links through to the Complaint Detail page for the current locale (the whole card is the link
 * area, via a stretched link, so the share button is not nested inside an anchor).
 * Sensitive reports never show a photo or a place (the data layer blanks them).
 */
export default function ComplaintCard({ complaint, className }: ComplaintCardProps) {
  const pathname = usePathname();
  const locale = getLocaleFromPathname(pathname);
  const isUrdu = locale === "ur";
  const category = CATEGORIES.find((c) => c.id === complaint.category);
  const t = getMessages(locale).complaint;
  const showPhoto = Boolean(complaint.photoUrl) && category?.sensitive !== true;
  const affected = complaint.affectedCount ?? 0;
  const categoryLabel = getCategoryLabel(complaint.category, locale);
  const isSensitive = category?.sensitive === true;

  return (
    <div className={cn("card-surface hover-lift group relative flex h-full flex-col overflow-hidden", className)}>
      <div className="relative aspect-[16/10] w-full overflow-hidden bg-surface-2">
        {/* Fixed shape: a missing or broken photo falls back to a flat panel with the category icon, never a broken-image icon. */}
        {showPhoto ? (
          <SafeImage
            src={complaint.photoUrl}
            alt={categoryLabel}
            fill
            sizes="(min-width: 1024px) 380px, (min-width: 640px) 50vw, 100vw"
            className="object-cover transition-transform duration-500 ease-out motion-safe:group-hover:scale-[1.04]"
            fallback={<CardPhotoFallback id={complaint.category} />}
          />
        ) : (
          <CardPhotoFallback id={complaint.category} />
        )}
        <div className="absolute start-3 top-3">
          <StatusBadge status={complaint.status} className="bg-bg-deep" />
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="heading-3 flex items-center gap-2 !text-base text-ink">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-chip)] bg-surface-3 text-ink" aria-hidden="true">
            <CategoryIcon id={complaint.category} size={18} />
          </span>
          <Link
            href={`/${locale}/complaint/${complaint.id}`}
            className="truncate after:absolute after:inset-0 after:content-[''] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neon"
          >
            {categoryLabel}
          </Link>
        </div>

        {complaint.areaName && (
          <p className="flex items-center gap-1.5 text-sm text-ink-2">
            <Icon name="map-pin" size={15} className="text-ink-3" />
            <span className="truncate">{complaint.areaName}</span>
          </p>
        )}

        <div className="mt-auto flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-[var(--hairline)] pt-3 font-mono text-xs text-ink-3">
          <span className="truncate font-medium text-ink-2">{complaint.authority.shortName}</span>
          <span className="flex items-center gap-2">
            {affected > 0 && (
              <span className="flex items-center gap-1">
                <Icon name="users" size={14} />
                {formatMessage(t.affectedShort, { count: affected })}
              </span>
            )}
            <span className="flex items-center gap-1">
              <Icon name="clock" size={14} />
              {formatDaysAgo(complaint.createdAt, isUrdu)}
            </span>
            <CardShare complaint={complaint} isSensitive={isSensitive} />
          </span>
        </div>
      </div>
    </div>
  );
}
