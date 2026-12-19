import { Icon, cn } from "@/components/ui";
import type { ComplaintStatus } from "./types";

type StepState = "done" | "current" | "upcoming" | "alert";
type StepKey = "reported" | "inProgress" | "resolved" | "verifying" | "reopened";

export interface TimelineLabels {
  reported: string;
  inProgress: string;
  resolved: string;
  verifying: string;
  reopened: string;
}

interface Step {
  key: StepKey;
  state: StepState;
}

/** Turns a complaint status into the three visible stages and says which one is current. */
function buildSteps(status: ComplaintStatus): Step[] {
  switch (status) {
    case "in_progress":
      return [
        { key: "reported", state: "done" },
        { key: "inProgress", state: "current" },
        { key: "resolved", state: "upcoming" },
      ];
    case "citizen_fix_pending_verification":
      return [
        { key: "reported", state: "done" },
        { key: "inProgress", state: "done" },
        { key: "verifying", state: "current" },
      ];
    case "resolved_department":
    case "resolved_community":
      return [
        { key: "reported", state: "done" },
        { key: "inProgress", state: "done" },
        { key: "resolved", state: "done" },
      ];
    case "reopened":
      return [
        { key: "reported", state: "done" },
        { key: "reopened", state: "alert" },
        { key: "resolved", state: "upcoming" },
      ];
    default:
      return [
        { key: "reported", state: "current" },
        { key: "inProgress", state: "upcoming" },
        { key: "resolved", state: "upcoming" },
      ];
  }
}

const dotStyle: Record<StepState, string> = {
  done: "border-ink bg-ink text-bg",
  current: "border-ink bg-transparent text-ink",
  alert: "border-danger bg-danger/10 text-danger",
  upcoming: "border-line bg-transparent text-ink-3",
};

/**
 * Vertical progress tracker for the status card: Reported, In progress, Resolved.
 * Colour is never the only signal: every stage has a label, and the icon changes with its state.
 */
export default function StatusTimeline({
  status,
  labels,
  reportedOn,
  notes,
}: {
  status: ComplaintStatus;
  labels: TimelineLabels;
  reportedOn: string;
  notes: { verifying: string; reopened: string };
}) {
  const steps = buildSteps(status);

  return (
    <ol className="flex flex-col" aria-label={labels.reported}>
      {steps.map((step, index) => {
        const isLast = index === steps.length - 1;
        const note = step.key === "reported" ? reportedOn : step.key === "verifying" ? notes.verifying : step.key === "reopened" ? notes.reopened : null;

        return (
          <li key={step.key} className="grid grid-cols-[2rem_1fr] gap-x-3" aria-current={step.state === "current" || step.state === "alert" ? "step" : undefined}>
            <div className="flex flex-col items-center">
              <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-chip)] border-2 transition-colors duration-500", dotStyle[step.state])} aria-hidden="true">
                {step.state === "done" ? (
                  <Icon name="check" size={16} />
                ) : step.state === "alert" ? (
                  <Icon name="alert-triangle" size={15} />
                ) : (
                  <span className={cn("h-2 w-2 rounded-full", step.state === "current" ? "bg-ink" : "bg-line")} />
                )}
              </span>
              {!isLast && (
                <span className="timeline-line my-1 w-0.5 flex-1 min-h-6" style={{ "--d": `${index * 220}ms` } as React.CSSProperties} aria-hidden="true">
                  <span className={cn("block h-full w-full", step.state === "done" ? "bg-neon" : "bg-line")} />
                </span>
              )}
            </div>
            <div className={cn("min-w-0 pt-1", !isLast && "pb-4")}>
              <p className={cn("text-sm font-semibold", step.state === "upcoming" ? "text-ink-3" : step.state === "alert" ? "text-danger" : "text-ink")}>
                {labels[step.key]}
              </p>
              {note && <p className="mt-0.5 text-xs leading-relaxed text-ink-3">{note}</p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
