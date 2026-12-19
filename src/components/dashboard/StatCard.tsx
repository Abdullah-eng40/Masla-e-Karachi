import { CountUp } from "@/components/motion";
import Bone from "./Bone";
import { Icon, cn, type IconName } from "@/components/ui";
import type { AppLocale } from "@/app/_lib/format";

export type StatTone = "neutral" | "neon" | "danger" | "warn";

const RING: Record<StatTone, string> = {
  neutral: "border-line bg-surface-3 text-ink-2",
  neon: "border-line bg-surface-3 text-ink",
  danger: "border-danger/45 bg-danger/10 text-danger",
  warn: "border-warn/45 bg-warn/10 text-warn",
};

/** Number card used at the top of the staff screens. The number counts up once and then stays put. */
export function StatCard({
  label,
  value,
  locale,
  icon,
  tone = "neutral",
  hint,
}: {
  label: string;
  value: number;
  locale: AppLocale;
  icon: IconName;
  tone?: StatTone;
  hint?: string;
}) {
  return (
    <div className={cn("card-surface flex items-center gap-4 p-4", tone === "danger" && value > 0 && "border-danger/40")}>
      <span className={cn("flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border", RING[tone])} aria-hidden="true">
        <Icon name={icon} size={22} />
      </span>
      <div className="min-w-0">
        <p className="font-mono text-3xl font-semibold leading-none tabular text-ink" dir="ltr">
          <CountUp value={value} locale={locale} />
        </p>
        <p className="mt-2 text-sm text-ink-2">{label}</p>
        {hint && <p className="mt-0.5 text-xs text-ink-3">{hint}</p>}
      </div>
    </div>
  );
}

export function StatCardSkeleton() {
  return (
    <div className="card-surface flex items-center gap-4 p-4" aria-hidden="true">
      <Bone className="h-12 w-12 rounded-xl" />
      <div className="flex flex-1 flex-col gap-2">
        <Bone className="rounded-md h-7 w-14" />
        <Bone className="rounded-md h-3.5 w-24" />
      </div>
    </div>
  );
}
