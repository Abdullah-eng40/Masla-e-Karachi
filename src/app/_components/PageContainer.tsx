import type { ReactNode } from "react";
import { cn } from "@/components/ui";

/** "default" = the standard page width; "narrow" = reading width (forms, long text); "wide" = dashboards and tables. */
export type PageWidth = "default" | "narrow" | "wide";

const WIDTH: Record<PageWidth, string> = {
  default: "max-w-7xl",
  narrow: "max-w-3xl",
  wide: "max-w-[90rem]",
};

/** Standard page width + padding used by every content page. The side padding follows the header (16 / 24 / 32 px). */
export default function PageContainer({
  children,
  className,
  width = "default",
}: {
  children: ReactNode;
  className?: string;
  width?: PageWidth;
}) {
  return <div className={cn("mx-auto w-full px-4 py-10 sm:px-6 sm:py-14 lg:px-8", WIDTH[width], className)}>{children}</div>;
}
