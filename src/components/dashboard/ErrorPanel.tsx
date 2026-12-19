import type { ReactNode } from "react";
import { Button, Icon } from "@/components/ui";

/** Restrained red panel for a failed load, with a retry button. Never shows technical details. */
export default function ErrorPanel({
  message,
  retryLabel,
  onRetry,
  children,
}: {
  message: string;
  retryLabel: string;
  onRetry?: () => void;
  children?: ReactNode;
}) {
  return (
    <div role="alert" className="flex flex-col items-start gap-4 rounded-2xl border border-danger/40 bg-danger/5 p-5 sm:flex-row sm:items-center">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-danger/45 bg-danger/10 text-danger" aria-hidden="true">
        <Icon name="alert-triangle" size={22} />
      </span>
      <p className="min-w-0 flex-1 text-sm leading-relaxed text-ink">{message}</p>
      {children}
      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry}>
          <Icon name="refresh" size={16} />
          {retryLabel}
        </Button>
      )}
    </div>
  );
}
