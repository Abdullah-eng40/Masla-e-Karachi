"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { Button, Icon, Modal } from "@/components/ui";
import { getLocaleFromPathname } from "@/components/layout/locale";
import SecretInput from "@/components/dashboard/SecretInput";
import { DEFAULT_HELPER_CLAIM_DAYS } from "@/lib/helper-claims";
import { formatMessage, getMessages } from "@/messages";

export interface ClaimWorkButtonProps {
  complaintId: string;
  /** Days a helper has to show proof. Only used for the help text; the server decides the real period. */
  claimDays?: number;
  disabled?: boolean;
  className?: string;
  /** Called after the claim was saved, so the parent can reload the complaint and show the banner. */
  onClaimed?: (expiresAt: string | null) => void;
}

const ERROR_KEYS: Record<string, string> = {
  UNAUTHORIZED: "unauthorized",
  RATE_LIMITED: "rateLimited",
  NOT_FOUND: "notFound",
  SENSITIVE: "sensitive",
  DUPLICATE: "duplicate",
  NOT_CLAIMABLE: "notClaimable",
  TOO_MANY_CLAIMS: "tooManyClaims",
  ALREADY_CLAIMED: "alreadyClaimed",
  CLAIMED_BY_OTHER: "claimedByOther",
  NOT_ALLOWED_STATE: "notAllowedState",
  SERVER_ERROR: "serverError",
};

/**
 * Turns an API error code (from POST /api/helper/claims or the helper path of PATCH /api/complaints/[id])
 * into the matching text of complaint.claimErrors.*. Unknown codes get the generic text.
 */
export function helperErrorMessage(code: unknown, claimErrors: Record<string, string>): string {
  const key = typeof code === "string" ? ERROR_KEYS[code] : undefined;
  return (key && claimErrors[key]) || claimErrors.generic;
}

/**
 * "I will work on this": a verified helper tells everyone they are on it.
 * Needs the helper's secret token (sent in the x-helper-token header). It is only held in memory while
 * the dialog is open: never in localStorage, never in the URL, and it is cleared on close or success.
 * No captcha: the token is the proof, and the server rate-limits before it looks at the token.
 * The complaint status does NOT change; only a claim record is made.
 */
export default function ClaimWorkButton({
  complaintId,
  claimDays = DEFAULT_HELPER_CLAIM_DAYS,
  disabled = false,
  className,
  onClaimed,
}: ClaimWorkButtonProps) {
  const pathname = usePathname();
  const locale = getLocaleFromPathname(pathname);
  const messages = getMessages(locale);
  const t = messages.complaint;
  const claimErrors = t.claimErrors as Record<string, string>;

  const [open, setOpen] = useState(false);
  const [token, setToken] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  function handleClose() {
    if (submitting) return;
    setOpen(false);
    setToken("");
    setError(null);
  }

  async function handleSubmit() {
    const value = token.trim();
    if (!value) {
      setError(claimErrors.unauthorized);
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/helper/claims", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-helper-token": value },
        body: JSON.stringify({ complaintId }),
      });
      if (!res.ok) {
        let code: unknown;
        try {
          code = ((await res.json()) as { code?: unknown }).code;
        } catch {
          code = undefined;
        }
        setError(helperErrorMessage(code, claimErrors));
        return;
      }

      let expiresAt: string | null = null;
      try {
        const data = (await res.json()) as { expiresAt?: unknown };
        expiresAt = typeof data.expiresAt === "string" ? data.expiresAt : null;
      } catch {
        expiresAt = null;
      }
      setToken("");
      setOpen(false);
      setDone(true);
      onClaimed?.(expiresAt);
    } catch {
      setError(claimErrors.generic);
    } finally {
      setSubmitting(false);
    }
  }

  if (done) {
    return (
      <p role="status" className="flex items-start gap-2 text-sm leading-relaxed text-ink-2">
        <Icon name="check-circle" size={18} className="mt-0.5 shrink-0 text-neon" />
        <span>{t.claimSuccess}</span>
      </p>
    );
  }

  return (
    <>
      <Button type="button" variant="outline" disabled={disabled} onClick={() => setOpen(true)} className={className} fullWidth>
        <Icon name="shield-check" size={18} />
        {t.claimWork}
      </Button>

      <Modal
        open={open}
        onClose={handleClose}
        title={t.claimWork}
        description={formatMessage(t.claimWorkHelp, { days: claimDays })}
        footer={
          <>
            <Button type="button" variant="ghost" onClick={handleClose} disabled={submitting}>
              {messages.common.cancel}
            </Button>
            <Button type="button" variant="action" loading={submitting} disabled={!token.trim()} onClick={handleSubmit}>
              {t.claimWork}
            </Button>
          </>
        }
      >
        <SecretInput
          label={t.helperToken}
          hint={t.helperTokenHelp}
          error={error ?? undefined}
          value={token}
          onChange={setToken}
          onEnter={handleSubmit}
          showLabel={messages.admin.showPassword}
          hideLabel={messages.admin.hidePassword}
          disabled={submitting}
        />
      </Modal>
    </>
  );
}
