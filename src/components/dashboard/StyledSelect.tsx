import type { ReactNode } from "react";
import { Icon, cn } from "@/components/ui";

/** Dropdown with the same look as the text fields: no native arrow, a chevron at the end side. */
export default function StyledSelect({
  label,
  value,
  onChange,
  children,
  className,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("relative", className)}>
      <select
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="min-h-10 w-full cursor-pointer appearance-none rounded-full border border-line bg-surface-2 ps-4 pe-10 text-sm font-medium text-ink transition-[border-color,box-shadow] duration-200 hover:border-neon/60 focus:border-neon focus:outline-none focus:ring-[3px] focus:ring-neon/15"
      >
        {children}
      </select>
      <Icon name="chevron-down" size={16} className="pointer-events-none absolute end-3.5 top-1/2 -translate-y-1/2 text-ink-3" />
    </div>
  );
}
