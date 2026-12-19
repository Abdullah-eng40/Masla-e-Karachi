"use client";

import {
  InputHTMLAttributes,
  Ref,
  TextareaHTMLAttributes,
  forwardRef,
  useId,
} from "react";
import { Icon } from "./icons";
import { cn } from "./utils";

type BaseProps = {
  label?: string;
  hint?: string;
  error?: string;
  required?: boolean;
  containerClassName?: string;
};

type InputOnlyProps = BaseProps &
  InputHTMLAttributes<HTMLInputElement> & { multiline?: false };

type TextareaOnlyProps = BaseProps &
  TextareaHTMLAttributes<HTMLTextAreaElement> & { multiline: true };

export type InputProps = InputOnlyProps | TextareaOnlyProps;

const fieldBase =
  "w-full min-h-11 rounded-[var(--radius-input)] border bg-surface-2 px-3.5 py-2.5 text-[15px] text-ink " +
  // Placeholder uses ink-3: 5.6:1 on the field in Dark, 6.9:1 in Light (4.5:1 needed). Field border is ink-3 too (3:1 or more).
  "placeholder:text-ink-3 transition-[border-color,box-shadow] duration-200 focus:outline-none " +
  "focus:ring-[3px] disabled:opacity-50 disabled:cursor-not-allowed read-only:bg-surface-1";

/**
 * Text field used across the report form and everywhere else a label +
 * hint/error message is needed. Pass `multiline` to render a textarea
 * (e.g. the "Tafseel" description field) with the exact same styling.
 */
const Input = forwardRef<HTMLInputElement | HTMLTextAreaElement, InputProps>(
  function Input(
    { label, hint, error, required, containerClassName, className, multiline, id, ...props },
    ref
  ) {
    const generatedId = useId();
    const fieldId = id ?? generatedId;
    const describedBy = error ? `${fieldId}-error` : hint ? `${fieldId}-hint` : undefined;

    const stateClasses = error
      ? "border-danger bg-danger/5 focus:border-danger focus:ring-danger/30"
      : "border-ink-3 hover:border-ink-2 focus:border-neon focus:ring-neon/30";

    return (
      <div className={cn("flex flex-col gap-1.5", containerClassName)}>
        {label && (
          <label htmlFor={fieldId} className="text-sm font-medium text-ink">
            {label}
            {required && <span className="text-danger"> *</span>}
          </label>
        )}

        {multiline ? (
          <textarea
            id={fieldId}
            ref={ref as Ref<HTMLTextAreaElement>}
            rows={(props as TextareaHTMLAttributes<HTMLTextAreaElement>).rows ?? 4}
            aria-invalid={!!error || undefined}
            aria-describedby={describedBy}
            className={cn(fieldBase, stateClasses, "resize-y", className)}
            {...(props as TextareaHTMLAttributes<HTMLTextAreaElement>)}
          />
        ) : (
          <input
            id={fieldId}
            ref={ref as Ref<HTMLInputElement>}
            aria-invalid={!!error || undefined}
            aria-describedby={describedBy}
            className={cn(fieldBase, stateClasses, className)}
            {...(props as InputHTMLAttributes<HTMLInputElement>)}
          />
        )}

        {error ? (
          <p id={`${fieldId}-error`} className="flex items-start gap-1.5 text-sm text-danger">
            <Icon name="alert-triangle" size={16} className="mt-1" />
            <span>{error}</span>
          </p>
        ) : hint ? (
          <p id={`${fieldId}-hint`} className="text-sm text-ink-3">
            {hint}
          </p>
        ) : null}
      </div>
    );
  }
);

export default Input;
