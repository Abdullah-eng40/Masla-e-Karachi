"use client";

import { ReactNode, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { Icon } from "./icons";
import { cn } from "./utils";

export type ModalSize = "sm" | "md" | "lg";

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  description?: string;
  size?: ModalSize;
  children?: ReactNode;
  footer?: ReactNode;
  className?: string;
  /** Accessible name of the close button. Pass the translated word; English is the default. */
  closeLabel?: string;
}

const sizes: Record<ModalSize, string> = {
  sm: "max-w-sm",
  md: "max-w-lg",
  lg: "max-w-2xl",
};

/**
 * Dialog used for confirmations, photo previews and similar. Renders via a portal so it always sits above page
 * content, traps focus while open, closes on Escape or overlay click, and
 * restores focus to the trigger element on close.
 */
export default function Modal({
  open,
  onClose,
  title,
  description,
  size = "md",
  children,
  footer,
  className,
  closeLabel = "Close",
}: ModalProps) {
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const previouslyFocused = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    const focusable = panel?.querySelectorAll<HTMLElement>(
      'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
    );
    focusable?.[0]?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
        return;
      }

      if (event.key === "Tab" && focusable && focusable.length > 0) {
        const first = focusable[0];
        const last = focusable[focusable.length - 1];

        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = originalOverflow;
      previouslyFocused?.focus();
    };
  }, [open, onClose]);

  if (!open) return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-4">
      <div
        className="absolute inset-0 bg-[var(--overlay)] motion-safe:animate-fade-in"
        onClick={onClose}
        aria-hidden="true"
      />

      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? "modal-title" : undefined}
        aria-describedby={description ? "modal-description" : undefined}
        className={cn(
          "relative max-h-[90dvh] w-full overflow-y-auto rounded-t-[var(--radius-panel)] border border-line bg-surface-1 p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-[var(--shadow-raised)] motion-safe:animate-sheet-in sm:rounded-[var(--radius-panel)]",
          sizes[size],
          className
        )}
      >
        {title && (
          <h2 id="modal-title" className="pe-10 text-xl font-semibold text-ink">
            {title}
          </h2>
        )}
        {description && (
          <p id="modal-description" className="mt-1 text-sm text-ink-3">
            {description}
          </p>
        )}

        <div className={title || description ? "mt-4" : ""}>{children}</div>

        {footer && <div className="mt-6 flex items-center justify-end gap-3">{footer}</div>}

        <button
          type="button"
          onClick={onClose}
          aria-label={closeLabel}
          className="absolute end-3 top-3 inline-flex h-11 w-11 items-center justify-center rounded-[var(--radius-button)] text-ink-3 transition-colors hover:bg-surface-3 hover:text-ink focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-neon"
        >
          <Icon name="close" size={18} />
        </button>
      </div>
    </div>,
    document.body
  );
}
