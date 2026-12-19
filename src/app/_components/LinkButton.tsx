import Link from "next/link";
import type { ReactNode } from "react";
import { buttonBase, buttonSizes, buttonVariants, cn, type ButtonSize } from "@/components/ui";

const styles = {
  action: buttonVariants.primary,
  primary: buttonVariants.primary,
  outline: buttonVariants.outline,
  ghost: buttonVariants.ghost,
} as const;

/**
 * A real <a> styled exactly like Button (Button renders a <button>, which cannot navigate). It shares Button's base,
 * variants and sizes, so the two can never drift apart. Put an <Icon data-arrow /> inside for the arrow that slides on hover.
 */
export default function LinkButton({
  href,
  children,
  variant = "primary",
  size = "md",
  className,
}: {
  href: string;
  children: ReactNode;
  variant?: keyof typeof styles;
  size?: ButtonSize;
  className?: string;
}) {
  return (
    <Link href={href} className={cn(buttonBase, buttonSizes[size], styles[variant], className)}>
      {children}
    </Link>
  );
}
