"use client";

import { KeyboardEvent } from "react";
import { usePathname } from "next/navigation";
import { Badge, CategoryIcon, Icon, cn } from "@/components/ui";
import { getLocaleFromPathname } from "@/components/layout/locale";
import { getMessages } from "@/messages";

export type CategoryId =
  | "gutter_sewerage"
  | "road_pothole"
  | "garbage"
  | "water_supply"
  | "electricity"
  | "gas"
  | "street_light"
  | "sensitive_activity";

export interface CategoryOption {
  id: CategoryId;
  icon: string;
  labelEn: string;
  labelUr: string;
  descriptionEn: string;
  descriptionUr: string;
  /** Sensitive categories never show their exact location or photo publicly. */
  sensitive?: boolean;
}

const MESSAGES_EN = getMessages("en");
const MESSAGES_UR = getMessages("ur");

// Names and short descriptions live in en.json / ur.json (categories.* and categoryHints.*).
// Ids, icons, order and the sensitive flag stay here; they never change.
function option(id: CategoryId, icon: string, sensitive?: true): CategoryOption {
  return {
    id,
    icon,
    labelEn: MESSAGES_EN.categories[id],
    labelUr: MESSAGES_UR.categories[id],
    descriptionEn: MESSAGES_EN.categoryHints[id],
    descriptionUr: MESSAGES_UR.categoryHints[id],
    ...(sensitive ? { sensitive } : {}),
  };
}

export const CATEGORIES: CategoryOption[] = [
  option("gutter_sewerage", "sewer"),
  option("road_pothole", "road"),
  option("garbage", "bin"),
  option("water_supply", "water"),
  option("electricity", "bolt"),
  option("gas", "flame"),
  option("street_light", "lamp"),
  option("sensitive_activity", "shield-alert", true),
];

export interface CategoryStepProps {
  value: CategoryId | null;
  onChange: (id: CategoryId) => void;
  className?: string;
}

/**
 * Step 1 of the report form: pick which kind of civic problem this is.
 * Picking the "sensitive" category tells the form and the server to hide the
 * exact location and photo from the public feed.
 */
export default function CategoryStep({ value, onChange, className }: CategoryStepProps) {
  const pathname = usePathname();
  const locale = getLocaleFromPathname(pathname);
  const m = getMessages(locale);
  const t = m.report;

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>, id: CategoryId) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onChange(id);
    }
  };

  return (
    <div className={cn("flex flex-col gap-5", className)}>
      <div>
        <h2 className="text-xl font-semibold text-ink sm:text-2xl">{t.categoryQuestion}</h2>
        <p className="mt-1 text-sm text-ink-3">{t.categoryHint}</p>
      </div>

      <div role="radiogroup" aria-label={t.categoryLabel} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {CATEGORIES.map((category) => {
          const selected = value === category.id;
          const tone = category.sensitive ? "warn" : "neon";
          return (
            <div
              key={category.id}
              role="radio"
              tabIndex={0}
              aria-checked={selected}
              onClick={() => onChange(category.id)}
              onKeyDown={(event) => handleKeyDown(event, category.id)}
              className={cn(
                "group relative cursor-pointer select-none rounded-[var(--radius-card)] border bg-surface-2/60 p-4 outline-none",
                "transition-[border-color,background-color,transform] duration-200",
                "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neon motion-safe:active:scale-[0.99]",
                selected
                  ? tone === "warn"
                    ? "border-warn bg-warn/5"
                    : "border-ink bg-surface-3"
                  : "border-[var(--card-border)] hover:border-[var(--card-border-hover)] hover:bg-surface-3/60"
              )}
            >
              <div className="flex items-start gap-3">
                <span
                  className={cn(
                    "flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-chip)] border border-transparent transition-colors duration-200",
                    category.sensitive ? "border-warn/40 bg-warn/10 text-warn" : "bg-surface-3 text-ink",
                    selected && !category.sensitive && "bg-ink text-bg",
                    selected && category.sensitive && "bg-warn text-bg"
                  )}
                  aria-hidden="true"
                >
                  <CategoryIcon id={category.id} size={22} />
                </span>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-ink">{m.categories[category.id]}</span>
                    {category.sensitive && (
                      <Badge variant="neutral" dot={false} className="border-warn/50 text-warn">
                        {t.sensitiveBadge}
                      </Badge>
                    )}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-ink-3">
                    {m.categoryHints[category.id]}
                  </p>
                </div>

                <span
                  className={cn(
                    "flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-[background-color,border-color,opacity] duration-200",
                    selected
                      ? tone === "warn"
                        ? "border-warn bg-warn text-bg"
                        : "border-ink bg-ink text-bg"
                      : "border-line text-transparent"
                  )}
                  aria-hidden="true"
                >
                  <Icon name="check" size={13} strokeWidth={3} />
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {value === "sensitive_activity" && (
        <p
          role="note"
          className="flex items-start gap-2.5 rounded-[var(--radius-card)] border border-warn/30 bg-warn/10 p-3.5 text-sm leading-relaxed text-warn motion-safe:animate-fade-in"
        >
          <Icon name="shield-alert" size={18} className="mt-1" />
          <span>{t.sensitiveNote}</span>
        </p>
      )}
    </div>
  );
}
