"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { Button, Icon, Input, Modal } from "@/components/ui";
import SecretInput from "@/components/dashboard/SecretInput";
import { getLocaleFromPathname } from "@/components/layout/locale";
import { getMessages } from "@/messages";
import PhotoStep, { EMPTY_PHOTO, type PhotoValue } from "@/components/report/PhotoStep";
import { useTurnstile } from "./useTurnstile";
import { helperErrorMessage } from "./ClaimWorkButton";

export interface MarkAsFixedButtonProps {
  complaintId: string;
  disabled?: boolean;
  className?: string;
  /** Called once the claim is submitted, so the parent can update the UI optimistically. */
  onSubmitted?: (afterPhotoUrl: string, info?: { asHelper: boolean }) => void;
}

/**
 * "Mark as Fixed": anyone viewing a complaint can claim it has been fixed
 * (by the department, a citizen, a neighbourhood group or anyone else).
 * This is NOT the same as the department resolving it: it always starts as a
 * citizen claim that the community must confirm with VoteButtons.
 *
 * Submitting does two things on the server:
 *   1. /api/upload stores the after-photo (EXIF removed, compressed).
 *   2. PATCH /api/complaints/[id] moves the complaint to
 *      "citizen_fix_pending_verification" with resolved_by = "community",
 *      so a citizen fix never counts in the authority's ranking.
 * The claim needs a Turnstile token (human check).
 *
 * A verified helper can open the "I am a verified helper" part and type the secret helper token.
 * The token goes in the x-helper-token header (the token is the proof, so no captcha), and the fix is
 * credited to the helper once the community confirms it. The token is only kept in memory (never in
 * localStorage or the URL) and is cleared on close or success. Without a token nothing changes:
 * it is the same anonymous flow as before. A wrong token is refused (401), never treated as anonymous.
 */
export default function MarkAsFixedButton({
  complaintId,
  disabled = false,
  className,
  onSubmitted,
}: MarkAsFixedButtonProps) {
  const pathname = usePathname();
  const locale = getLocaleFromPathname(pathname);
  const messages = getMessages(locale);
  const report = messages.report;
  const t = messages.complaint;
  const captcha = useTurnstile();

  const [open, setOpen] = useState(false);
  const [photo, setPhoto] = useState<PhotoValue>(EMPTY_PHOTO);
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [helperOpen, setHelperOpen] = useState(false);
  const [helperToken, setHelperToken] = useState("");

  const claimErrors = t.claimErrors as Record<string, string>;
  // Helper mode = the section is open AND a token was typed. Otherwise it is the anonymous flow.
  const asHelper = helperOpen && helperToken.trim() !== "";
  const canSubmit = asHelper ? true : captcha.ready;

  function resetHelper() {
    setHelperOpen(false);
    setHelperToken("");
  }

  function handleClose() {
    if (submitting) return;
    setOpen(false);
    setPhoto(EMPTY_PHOTO);
    setNote("");
    setError(null);
    resetHelper();
  }

  async function handleSubmit() {
    if (!photo.file) {
      setError(t.needAfterPhoto);
      return;
    }
    if (helperOpen && helperToken.trim() === "") {
      setError(claimErrors.unauthorized);
      return;
    }
    if (!canSubmit) return;

    setSubmitting(true);
    setError(null);

    try {
      const formData = new FormData();
      formData.append("file", photo.file);
      formData.append("complaintId", complaintId);
      formData.append("purpose", "citizen_fix_after_photo");

      const uploadRes = await fetch("/api/upload", { method: "POST", body: formData });
      if (!uploadRes.ok) throw new Error("upload failed");
      const { url: afterPhotoUrl } = (await uploadRes.json()) as { url: string };

      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (asHelper) headers["x-helper-token"] = helperToken.trim();

      const patchRes = await fetch(`/api/complaints/${complaintId}`, {
        method: "PATCH",
        headers,
        body: JSON.stringify({
          action: "citizen_mark_fixed",
          afterPhotoUrl,
          note: note.trim() || null,
          // Helpers are checked by their token; only the anonymous flow sends (and uses up) a captcha token.
          turnstileToken: asHelper ? undefined : captcha.consume(),
        }),
      });

      if (asHelper) {
        // Helper path: show the exact reason (wrong token, someone else is already working on it, ...).
        if (!patchRes.ok) {
          let code: unknown;
          try {
            code = ((await patchRes.json()) as { code?: unknown }).code;
          } catch {
            code = undefined;
          }
          setError(helperErrorMessage(code, claimErrors));
          return;
        }
      } else {
        if (patchRes.status === 403) {
          setError(report.errCaptcha);
          return;
        }
        if (patchRes.status === 409) {
          // Someone (a verified helper) is already working on this complaint, or its status changed meanwhile.
          let code: unknown;
          try {
            code = ((await patchRes.json()) as { code?: unknown }).code;
          } catch {
            code = undefined;
          }
          setError(helperErrorMessage(code, claimErrors));
          return;
        }
        if (!patchRes.ok) throw new Error("update failed");
      }

      onSubmitted?.(afterPhotoUrl, { asHelper });
      setOpen(false);
      setPhoto(EMPTY_PHOTO);
      setNote("");
      resetHelper();
    } catch {
      setError(t.claimFailed);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <Button type="button" variant="outline" disabled={disabled} onClick={() => setOpen(true)} className={className} fullWidth>
        <Icon name="check-circle" size={18} />
        {t.markFixed}
      </Button>

      <Modal
        open={open}
        onClose={handleClose}
        title={t.markFixedTitle}
        description={t.markFixedDescription}
        footer={
          <>
            <Button type="button" variant="ghost" onClick={handleClose} disabled={submitting}>
              {messages.common.cancel}
            </Button>
            <Button type="button" variant="action" loading={submitting} disabled={!canSubmit} onClick={handleSubmit}>
              {t.submitClaim}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <PhotoStep value={photo} onChange={setPhoto} />

          <Input
            multiline
            rows={3}
            label={t.note}
            hint={t.noteHint}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={300}
          />

          {/* Verified helpers: closed by default. The token stays in memory only. */}
          <div className="flex flex-col gap-3 rounded-xl border border-line bg-surface-1 p-3">
            <button
              type="button"
              onClick={() => {
                if (helperOpen) setHelperToken("");
                setHelperOpen((v) => !v);
              }}
              aria-expanded={helperOpen}
              disabled={submitting}
              className="flex min-h-11 w-full items-center justify-between gap-3 text-start text-sm font-medium text-ink-2 transition-colors hover:text-ink"
            >
              <span className="inline-flex items-center gap-2">
                <Icon name="shield-check" size={18} className="text-ink-3" />
                {report.helperToggle}
              </span>
              <Icon name="chevron-down" size={16} className={helperOpen ? "rotate-180 transition-transform" : "transition-transform"} />
            </button>
            {helperOpen && (
              <SecretInput
                label={t.helperToken}
                hint={t.helperTokenHelp}
                value={helperToken}
                onChange={setHelperToken}
                showLabel={messages.admin.showPassword}
                hideLabel={messages.admin.hidePassword}
                disabled={submitting}
              />
            )}
          </div>

          <div hidden={asHelper}>{captcha.widget}</div>
          {!asHelper && captcha.mode === "blocked" && <p className="text-sm text-danger">{report.captchaMissingProd}</p>}
          {!asHelper && captcha.failed && <p className="text-sm text-danger">{report.captchaFailed}</p>}

          {error && <p className="text-sm text-danger">{error}</p>}
        </div>
      </Modal>
    </>
  );
}
