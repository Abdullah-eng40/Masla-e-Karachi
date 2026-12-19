"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { Button, Icon, Modal } from "@/components/ui";
import { getLocaleFromPathname } from "@/components/layout/locale";
import { getMessages } from "@/messages";
import { useTurnstile } from "./useTurnstile";

export interface ReportPhotoButtonProps {
  complaintId: string;
  className?: string;
}

/**
 * "This photo looks wrong": anyone can tell the team that the photo of a complaint looks fake, edited or taken
 * somewhere else. It goes into the moderators' inbox through the existing POST /api/contact
 * (kind "false_complaint", linked to the complaint), so it uses the same human check (Turnstile), the same
 * daily limit and the same anonymity: no name, no e-mail. Nothing is hidden or removed automatically.
 */
export default function ReportPhotoButton({ complaintId, className }: ReportPhotoButtonProps) {
  const pathname = usePathname();
  const locale = getLocaleFromPathname(pathname);
  const messages = getMessages(locale);
  const t = messages.photoCheck;
  const report = messages.report;
  const captcha = useTurnstile();

  const [open, setOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function handleClose() {
    if (sending) return;
    setOpen(false);
    setError(null);
  }

  async function handleSend() {
    if (!captcha.ready) return;
    setSending(true);
    setError(null);
    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "false_complaint",
          message: t.reportMessage,
          complaintRef: complaintId,
          turnstileToken: captcha.consume(),
        }),
      });
      if (res.ok) {
        setSent(true);
        setOpen(false);
        return;
      }
      if (res.status === 403) setError(report.errCaptcha);
      else if (res.status === 429) setError(t.reportRateLimited);
      else setError(t.reportFailed);
    } catch {
      setError(t.reportFailed);
    } finally {
      setSending(false);
    }
  }

  if (sent) {
    return (
      <p role="status" className="flex items-start gap-2 px-1 text-xs leading-relaxed text-ink-2">
        <Icon name="check-circle" size={15} className="mt-0.5 shrink-0 text-neon" />
        <span>{t.reportSent}</span>
      </p>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={
          className ??
          "inline-flex items-start gap-2 px-1 text-start text-xs leading-relaxed text-ink-3 transition-colors hover:text-danger"
        }
      >
        <Icon name="alert-triangle" size={15} className="mt-0.5 shrink-0" />
        <span className="link-underline">{t.reportButton}</span>
      </button>

      <Modal
        open={open}
        onClose={handleClose}
        title={t.reportTitle}
        description={t.reportDescription}
        footer={
          <>
            <Button type="button" variant="ghost" onClick={handleClose} disabled={sending}>
              {messages.common.cancel}
            </Button>
            <Button type="button" variant="action" loading={sending} disabled={!captcha.ready} onClick={handleSend}>
              {t.reportSend}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          {captcha.widget}
          {captcha.mode === "blocked" && <p className="text-sm text-danger">{report.captchaMissingProd}</p>}
          {captcha.failed && <p className="text-sm text-danger">{report.captchaFailed}</p>}
          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
        </div>
      </Modal>
    </>
  );
}
