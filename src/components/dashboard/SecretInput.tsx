"use client";

import { useId, useState, type KeyboardEvent } from "react";
import { Icon, cn } from "@/components/ui";

/**
 * Masked field for tokens and passwords, with a show / hide button. Looks like the shared Input
 * (same radius, border, focus ring, error line) and always reads left to right.
 */
export default function SecretInput({
  label,
  hint,
  error,
  value,
  onChange,
  onEnter,
  autoComplete = "off",
  showLabel,
  hideLabel,
  disabled,
}: {
  label: string;
  hint?: string;
  error?: string;
  value: string;
  onChange: (value: string) => void;
  onEnter?: () => void;
  autoComplete?: string;
  showLabel: string;
  hideLabel: string;
  disabled?: boolean;
}) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") onEnter?.();
  }

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-ink">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type={visible ? "text" : "password"}
          dir="ltr"
          autoComplete={autoComplete}
          autoCapitalize="none"
          spellCheck={false}
          value={value}
          disabled={disabled}
          aria-invalid={!!error || undefined}
          aria-describedby={describedBy}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          className={cn(
            "w-full min-h-12 rounded-xl border bg-surface-2 py-2.5 ps-3.5 pe-24 font-mono text-[15px] tracking-wide text-ink",
            "placeholder:text-muted transition-[border-color,box-shadow] duration-200 focus:outline-none focus:ring-[3px] disabled:opacity-50",
            error ? "border-danger focus:border-danger focus:ring-danger/25" : "border-line focus:border-neon focus:ring-neon/15"
          )}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-pressed={visible}
          className="absolute inset-y-1.5 end-1.5 inline-flex items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-ink-2 transition-colors hover:bg-surface-3 hover:text-ink"
        >
          <Icon name="eye" size={16} />
          {visible ? hideLabel : showLabel}
        </button>
      </div>
      {error ? (
        <p id={`${id}-error`} role="alert" className="flex items-start gap-1.5 text-sm text-danger">
          <Icon name="alert-triangle" size={16} className="mt-1" />
          <span>{error}</span>
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-sm text-ink-3">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
