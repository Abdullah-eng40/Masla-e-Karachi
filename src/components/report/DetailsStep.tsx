"use client";

import { usePathname } from "next/navigation";
import { Input, cn } from "@/components/ui";
import { getLocaleFromPathname } from "@/components/layout/locale";
import { formatMessage, getMessages } from "@/messages";

export interface DetailsStepProps {
  value: string;
  onChange: (value: string) => void;
  className?: string;
}

export const DETAILS_MIN_LENGTH = 10;
export const DETAILS_MAX_LENGTH = 500;

/**
 * Step 4 of the report form: a short free-text description, in Urdu or English.
 */
export default function DetailsStep({ value, onChange, className }: DetailsStepProps) {
  const pathname = usePathname();
  const locale = getLocaleFromPathname(pathname);
  const isUrdu = locale === "ur";
  const t = getMessages(locale).report;

  const trimmedLength = value.trim().length;
  const remaining = DETAILS_MAX_LENGTH - value.length;
  const tooShort = trimmedLength > 0 && trimmedLength < DETAILS_MIN_LENGTH;
  const used = Math.min(100, Math.round((value.length / DETAILS_MAX_LENGTH) * 100));

  return (
    <div className={cn("flex flex-col gap-4", className)}>
      <div>
        <h2 className="text-xl font-semibold text-ink sm:text-2xl">{t.describe}</h2>
        <p className="mt-1 text-sm text-ink-3">{t.detailsHint}</p>
      </div>

      <div className="flex flex-col gap-2">
        <Input
          multiline
          rows={5}
          dir={isUrdu ? "rtl" : "ltr"}
          value={value}
          maxLength={DETAILS_MAX_LENGTH}
          onChange={(e) => onChange(e.target.value)}
          placeholder={t.detailsPlaceholder}
          error={tooShort ? formatMessage(t.detailsTooShort, { min: DETAILS_MIN_LENGTH }) : undefined}
          hint={!tooShort ? formatMessage(t.detailsLeft, { count: remaining }) : undefined}
        />

        <div className="h-1 overflow-hidden rounded-full bg-line/60" aria-hidden="true">
          <div
            className={cn(
              "h-full origin-left rounded-full transition-[width,background-color] duration-300 rtl:origin-right",
              tooShort ? "bg-danger" : remaining < 50 ? "bg-warn" : "bg-neon"
            )}
            style={{ width: `${used}%` }}
          />
        </div>
      </div>
    </div>
  );
}
