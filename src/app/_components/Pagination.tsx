import Link from "next/link";
import { Icon } from "@/components/ui";
import { formatMessage, getMessages } from "@/messages";
import { formatNumber, toAppLocale } from "../_lib/format";

/**
 * "Newer / Older" links with "Page 2 of 5". Plain links (no JavaScript needed),
 * so every page of results has its own URL that can be shared or bookmarked.
 * `hrefForPage(n)` must return the full URL for page n.
 */
export default function Pagination({
  locale,
  page,
  totalPages,
  hrefForPage,
}: {
  locale: string;
  page: number;
  totalPages: number;
  hrefForPage: (page: number) => string;
}) {
  if (totalPages <= 1) return null;
  const loc = toAppLocale(locale);
  const m = getMessages(loc);
  const linkClass =
    "inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-button)] border border-[var(--card-border)] bg-transparent px-4 text-sm font-medium text-ink transition-colors duration-200 hover:border-[var(--card-border-hover)] hover:bg-surface-3";
  const offClass =
    "inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-button)] border border-[var(--hairline)] bg-transparent px-4 text-sm text-ink-3 opacity-50";

  return (
    <nav className="mt-8 flex items-center justify-between gap-3" aria-label="Pagination">
      {page > 1 ? (
        <Link href={hrefForPage(page - 1)} className={linkClass} rel="prev">
          <Icon name="arrow-left" size={16} mirror />
          {m.pagination.newer}
        </Link>
      ) : (
        <span className={offClass} aria-disabled="true">
          <Icon name="arrow-left" size={16} mirror />
          {m.pagination.newer}
        </span>
      )}

      <span className="font-mono text-sm text-ink-3 tabular" aria-current="page">
        {formatMessage(m.pagination.pageOf, { page: formatNumber(page, loc), total: formatNumber(totalPages, loc) })}
      </span>

      {page < totalPages ? (
        <Link href={hrefForPage(page + 1)} className={linkClass} rel="next">
          {m.pagination.older}
          <Icon name="arrow-right" size={16} mirror />
        </Link>
      ) : (
        <span className={offClass} aria-disabled="true">
          {m.pagination.older}
          <Icon name="arrow-right" size={16} mirror />
        </span>
      )}
    </nav>
  );
}
