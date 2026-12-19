import type { ReactNode } from "react";

export default function PageHeader({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children?: ReactNode;
}) {
  return (
    <div className="mb-8 flex flex-col gap-3">
      <h1 className="text-[clamp(1.75rem,4.5vw,3rem)] font-bold leading-tight tracking-tight text-ink">{title}</h1>
      {subtitle && <p className="max-w-2xl text-sm leading-relaxed text-ink-2 sm:text-base">{subtitle}</p>}
      {children}
    </div>
  );
}
