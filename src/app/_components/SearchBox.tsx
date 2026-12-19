import Link from "next/link";
import { Icon } from "@/components/ui";
import { getMessages } from "@/messages";
import { toAppLocale } from "../_lib/format";

/**
 * Simple text search. A plain <form method="get">: it reloads the page with ?q=...
 * and keeps the other filters through hidden fields. `action` is the page URL.
 */
export default function SearchBox({
  locale,
  action,
  value,
  hidden = {},
  clearHref,
}: {
  locale: string;
  action: string;
  value: string;
  /** Other query params to keep (category, status, sort ...). Empty values are skipped. */
  hidden?: Record<string, string | undefined>;
  clearHref: string;
}) {
  const m = getMessages(toAppLocale(locale));

  return (
    <form action={action} method="get" role="search" className="flex flex-wrap items-center gap-2">
      {Object.entries(hidden).map(([name, val]) =>
        val ? <input key={name} type="hidden" name={name} value={val} /> : null
      )}
      <label htmlFor="feed-search" className="sr-only">
        {m.search.label}
      </label>
      <div className="relative min-w-0 flex-1 sm:max-w-md">
        <Icon name="search" size={18} className="pointer-events-none absolute start-4 top-1/2 -translate-y-1/2 text-ink-3" />
        <input
          id="feed-search"
          name="q"
          type="search"
          defaultValue={value}
          maxLength={60}
          placeholder={m.search.placeholder}
          className="min-h-11 w-full rounded-[var(--radius-input)] border border-[var(--card-border)] bg-surface-2 ps-11 pe-4 text-[15px] text-ink placeholder:text-muted transition-[border-color] duration-200 focus:border-ink focus:outline-none focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-neon"
        />
      </div>
      <button
        type="submit"
        className="min-h-11 rounded-[var(--radius-button)] border border-ink bg-transparent px-5 text-[15px] font-semibold text-ink transition-colors duration-200 hover:bg-ink hover:text-bg focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-neon"
      >
        {m.search.button}
      </button>
      {value && (
        <Link href={clearHref} className="text-sm font-medium text-ink-2 underline underline-offset-4 hover:text-ink">
          {m.search.clear}
        </Link>
      )}
    </form>
  );
}
