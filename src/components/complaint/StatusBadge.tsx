"use client";

import { usePathname } from "next/navigation";
import { Badge } from "@/components/ui";
import { getLocaleFromPathname } from "@/components/layout/locale";
import type { ComplaintStatus } from "./types";
import { STATUS_META, getStatusLabel } from "./types";

export interface StatusBadgeProps {
  status: ComplaintStatus;
  className?: string;
}

/**
 * Bilingual status pill for a complaint. Just resolves the status -> the
 * existing design system's Badge variant + label, so every place a status
 * is shown (card, detail page, admin table) stays visually consistent.
 */
export default function StatusBadge({ status, className }: StatusBadgeProps) {
  const pathname = usePathname();
  const locale = getLocaleFromPathname(pathname);
  const meta = STATUS_META[status];

  return (
    <Badge variant={meta.variant} className={className}>
      {getStatusLabel(status, locale)}
    </Badge>
  );
}
