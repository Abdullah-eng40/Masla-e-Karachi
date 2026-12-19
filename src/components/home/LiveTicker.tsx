import Link from "next/link";
import { Marquee } from "@/components/motion";

export interface LiveTickerItem {
  id: string;
  /** Category name, already translated. */
  category: string;
  area: string;
  /** Status name, already translated. */
  status: string;
}

export interface LiveTickerProps {
  items: readonly LiveTickerItem[];
  /** Accessible name of the strip, read once. */
  label: string;
  /** "/en" or "/ur". */
  base: string;
}

/**
 * Slow strip of the latest public reports under the Home hero. Server component: it only lays out text; the movement is
 * the CSS-only Marquee. It shows category, area and status of reports that are already public in the feed, nothing else.
 * The caller leaves sensitive-category reports out (they never show an area publicly). With fewer than 6 reports the list is
 * repeated so the strip never has a visible gap. Renders nothing when there is nothing to show.
 */
export default function LiveTicker({ items, label, base }: LiveTickerProps) {
  if (items.length === 0) return null;
  const rows = items.length >= 6 ? items : Array.from({ length: Math.ceil(6 / items.length) }, () => items).flat();

  return (
    <div className="border-b border-[var(--hairline)] bg-surface-1 py-3">
      <Marquee label={label} duration={Math.max(36, rows.length * 7)} gap="2.5rem">
        {rows.map((item, index) => (
          <Link
            key={`${item.id}-${index}`}
            href={`${base}/complaint/${item.id}`}
            tabIndex={index >= items.length ? -1 : undefined}
            className="eyebrow inline-flex min-h-8 shrink-0 items-center gap-2 whitespace-nowrap transition-colors duration-200 hover:text-ink focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-neon"
          >
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-neon" aria-hidden="true" />
            <span className="text-ink">{item.category}</span>
            <span aria-hidden="true">/</span>
            <span>{item.area}</span>
            <span aria-hidden="true">/</span>
            <span>{item.status}</span>
          </Link>
        ))}
      </Marquee>
    </div>
  );
}
