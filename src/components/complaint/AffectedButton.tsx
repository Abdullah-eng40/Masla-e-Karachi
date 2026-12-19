"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { Button, Icon, cn } from "@/components/ui";
import { getLocaleFromPathname } from "@/components/layout/locale";
import { formatMessage, getMessages } from "@/messages";
import { saveOwnVote, useOwnVotes } from "./own-votes";
import { useTurnstile } from "./useTurnstile";

export interface AffectedButtonProps {
  complaintId: string;
  /** Current "affected" count from the server, if the API sent it. */
  initialCount?: number;
  /** True when the server says this visitor already voted. */
  serverAffected?: boolean;
  disabled?: boolean;
  className?: string;
}

interface AffectedResponse {
  ok?: boolean;
  affectedCount?: number;
}

/**
 * "I am affected too". Anonymous: posts
 * { complaintId, vote: "affected" } to /api/affected. The count goes up at
 * once (optimistic) and is rolled back with a translated error if the server
 * says no. After voting the button stays disabled, also after a refresh.
 */
export default function AffectedButton({
  complaintId,
  initialCount,
  serverAffected,
  disabled = false,
  className,
}: AffectedButtonProps) {
  const pathname = usePathname();
  const locale = getLocaleFromPathname(pathname);
  const messages = getMessages(locale);
  const t = messages.complaint;
  const captcha = useTurnstile();

  const own = useOwnVotes(complaintId);
  const [count, setCount] = useState<number | undefined>(initialCount);
  const [justVoted, setJustVoted] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const affected = justVoted || serverAffected === true || own.affected === true;

  async function handleClick() {
    if (pending || disabled || affected || !captcha.ready) return;

    const previousCount = count;
    setJustVoted(true); // optimistic
    setCount((c) => (c ?? 0) + 1);
    setPending(true);
    setError(null);

    try {
      const res = await fetch("/api/affected", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ complaintId, vote: "affected", turnstileToken: captcha.consume() }),
      });

      if (!res.ok) {
        setJustVoted(false);
        setCount(previousCount);
        setError(
          res.status === 429
            ? t.voteRateLimit
            : res.status === 404
              ? t.voteNotFound
              : res.status === 403
                ? messages.report.errCaptcha
                : t.affectedError
        );
        return;
      }

      const data = (await res.json().catch(() => null)) as AffectedResponse | null;
      if (typeof data?.affectedCount === "number") setCount(data.affectedCount);
      saveOwnVote(complaintId, { affected: true });
    } catch {
      setJustVoted(false);
      setCount(previousCount);
      setError(t.affectedError);
    } finally {
      setPending(false);
    }
  }

  const countLabel =
    typeof count === "number" && count > 0
      ? count === 1
        ? t.affectedCountOne
        : formatMessage(t.affectedCount, { count })
      : null;

  return (
    <div className={cn("flex flex-col gap-3", className)}>
      <div className="flex items-center gap-3">
        <span
          className={cn(
            "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border",
            affected ? "border-ink bg-ink text-bg" : "border-neon/30 bg-surface-3 text-ink"
          )}
          aria-hidden="true"
        >
          <Icon name="users" size={22} />
        </span>
        <p aria-live="polite" className="min-w-0 text-base font-semibold leading-snug text-ink">
          {countLabel ?? <span className="text-sm font-normal text-ink-2">{t.affectedHint}</span>}
        </p>
      </div>

      <Button
        type="button"
        variant={affected ? "primary" : "outline"}
        disabled={disabled || affected || !captcha.ready}
        loading={pending}
        onClick={handleClick}
        aria-pressed={affected}
        fullWidth
      >
        {affected ? <Icon name="check" size={18} /> : <Icon name="thumbs-up" size={18} />}
        {affected ? t.affectedDone : t.affected}
      </Button>

      {captcha.widget}
      {countLabel && !affected && !error && <p className="text-xs leading-relaxed text-ink-3">{t.affectedHint}</p>}
      {captcha.mode === "blocked" && <p className="text-xs text-danger">{messages.report.captchaMissingProd}</p>}
      {captcha.failed && <p className="text-xs text-danger">{messages.report.captchaFailed}</p>}
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
