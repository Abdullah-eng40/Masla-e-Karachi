"use client";

import { useId, useState } from "react";
import { usePathname } from "next/navigation";
import { Button, Icon, cn } from "@/components/ui";
import { getLocaleFromPathname } from "@/components/layout/locale";
import { formatMessage, getMessages } from "@/messages";
import type { ComplaintVotes, ConfirmVoteMode } from "./types";
import { saveOwnVote, useOwnVotes } from "./own-votes";
import { useTurnstile } from "./useTurnstile";

export interface VoteButtonsProps {
  complaintId: string;
  votes: ComplaintVotes;
  /**
   * "verify": a citizen claimed a fix, the community confirms it.
   * "reopen": the department said resolved - people can say "still there" (the API reopens it).
   */
  mode?: ConfirmVoteMode;
  disabled?: boolean;
  className?: string;
}

type VoteChoice = "yes" | "no";

interface VoteResponse {
  ok?: boolean;
  yes?: number;
  no?: number;
}

/**
 * Community verification votes: "yes, it is really fixed" / "no, the problem
 * is still there". Posts to
 * POST /api/affected - one vote per visitor, anonymous (no login).
 * The visitor's own choice survives a refresh: the API value wins when it
 * sends one, otherwise the choice saved in this browser is used.
 */
export default function VoteButtons({
  complaintId,
  votes,
  mode = "verify",
  disabled = false,
  className,
}: VoteButtonsProps) {
  const pathname = usePathname();
  const messages = getMessages(getLocaleFromPathname(pathname));
  const t = messages.complaint;
  const captcha = useTurnstile();
  const questionId = useId();

  const own = useOwnVotes(complaintId);
  const [counts, setCounts] = useState({ yes: votes.yes, no: votes.no });
  const [choice, setChoice] = useState<VoteChoice | null>(null); // set by a click in this session
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Click in this session > value from the API > value remembered in this browser.
  const userVote: VoteChoice | null = choice ?? votes.userVote ?? own.confirm ?? null;

  async function castVote(next: VoteChoice) {
    if (pending || disabled || userVote === next || !captcha.ready) return;

    const previousVote = userVote;
    const previousChoice = choice;
    const previousCounts = counts;

    // Optimistic update so voting feels instant.
    setCounts((c) => {
      const updated = { ...c };
      if (previousVote) updated[previousVote] = Math.max(0, updated[previousVote] - 1);
      updated[next] += 1;
      return updated;
    });
    setChoice(next);
    setPending(true);
    setError(null);

    try {
      const res = await fetch("/api/affected", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ complaintId, vote: next, turnstileToken: captcha.consume() }),
      });

      if (!res.ok) {
        setCounts(previousCounts);
        setChoice(previousChoice);
        setError(
          res.status === 429
            ? t.voteRateLimit
            : res.status === 404
              ? t.voteNotFound
              : res.status === 403
                ? messages.report.errCaptcha
                : t.voteError
        );
        return;
      }

      const data = (await res.json().catch(() => null)) as VoteResponse | null;
      if (typeof data?.yes === "number" && typeof data?.no === "number") {
        setCounts({ yes: data.yes, no: data.no });
      }
      saveOwnVote(complaintId, { confirm: next });
    } catch {
      setCounts(previousCounts);
      setChoice(previousChoice);
      setError(t.voteError);
    } finally {
      setPending(false);
    }
  }

  const total = counts.yes + counts.no;
  const yesShare = total === 0 ? 0 : Math.round((counts.yes / total) * 100);

  return (
    <div className={cn("card-surface flex flex-col gap-4 p-5", className)}>
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface-3 text-ink" aria-hidden="true">
          <Icon name="shield-check" size={20} />
        </span>
        <div className="min-w-0">
          <p id={questionId} className="text-base font-semibold leading-snug text-ink">
            {mode === "reopen" ? t.reopenQuestion : t.verifyQuestion}
          </p>
          {mode === "reopen" && <p className="mt-1 text-sm leading-relaxed text-ink-2">{t.reopenHint}</p>}
        </div>
      </div>

      <div role="group" aria-labelledby={questionId} aria-busy={pending} className="grid gap-3 sm:grid-cols-2">
        <Button
          type="button"
          variant={userVote === "yes" ? "primary" : "outline"}
          disabled={disabled || pending || !captcha.ready}
          onClick={() => castVote("yes")}
          aria-pressed={userVote === "yes"}
          fullWidth
        >
          <Icon name="check" size={18} />
          {formatMessage(t.voteYes, { count: counts.yes })}
        </Button>

        <Button
          type="button"
          variant={userVote === "no" ? "danger" : "outline"}
          disabled={disabled || pending || !captcha.ready}
          onClick={() => castVote("no")}
          aria-pressed={userVote === "no"}
          fullWidth
        >
          <Icon name="close" size={18} />
          {formatMessage(t.voteNo, { count: counts.no })}
        </Button>
      </div>

      {/* Live split of the votes: neon for "fixed", red for "still there". Counts above carry the meaning, the bar only supports them. */}
      <div className="flex h-2 w-full overflow-hidden rounded-full bg-surface-3" role="presentation" aria-hidden="true">
        <span className="block h-full bg-neon transition-[width] duration-500 ease-out" style={{ width: `${yesShare}%` }} />
        <span className="block h-full bg-danger/80 transition-[width] duration-500 ease-out" style={{ width: total === 0 ? "0%" : `${100 - yesShare}%` }} />
      </div>

      {captcha.widget}
      {captcha.mode === "blocked" && (
        <p role="alert" className="text-xs text-danger">
          {messages.report.captchaMissingProd}
        </p>
      )}
      {captcha.failed && (
        <p role="alert" className="text-xs text-danger">
          {messages.report.captchaFailed}
        </p>
      )}

      {/* Screen readers: the new counts are said after a vote is saved (the button text alone changes silently). */}
      <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {choice && !pending && !error ? formatMessage(choice === "yes" ? t.voteYes : t.voteNo, { count: counts[choice] }) : ""}
      </p>

      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
