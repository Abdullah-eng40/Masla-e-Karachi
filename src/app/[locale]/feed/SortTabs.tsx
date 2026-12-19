import Link from "next/link";
import { cn } from "@/components/ui";

export interface SortOption {
  label: string;
  href: string;
  active: boolean;
}

/** Segmented control for the sort order. Plain links, so every order has its own shareable URL. */
export default function SortTabs({ options, label }: { options: SortOption[]; label: string }) {
  return (
    <nav aria-label={label} className="no-scrollbar max-w-full overflow-x-auto">
      <ul className="inline-flex gap-1 rounded-[var(--radius-button)] border border-[var(--card-border)] bg-surface-1 p-1">
        {options.map((option) => (
          <li key={option.href}>
            <Link
              href={option.href}
              aria-current={option.active ? "true" : undefined}
              className={cn(
                "inline-flex min-h-10 items-center whitespace-nowrap rounded-[4px] px-3.5 text-sm font-medium transition-colors duration-200",
                option.active ? "bg-ink text-bg" : "text-ink-2 hover:bg-surface-3 hover:text-ink"
              )}
            >
              {option.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
