"use client";

import { useRef, useState } from "react";
import { Turnstile, type TurnstileInstance } from "@marsidev/react-turnstile";
import { Button, Icon, Input, cn, type IconName } from "@/components/ui";
import { formatMessage, getMessages } from "@/messages";

export type ContactKind = "general" | "false_complaint" | "takedown";

interface ContactFormProps {
  locale: "en" | "ur";
  initialKind?: ContactKind;
  initialComplaint?: string;
}

const MESSAGE_MIN = 10;
const MESSAGE_MAX = 1000;

// Cloudflare Turnstile. The site key is public; the secret key is checked on the server only.
const TURNSTILE_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "";
// No key: allowed in local development only. In production the form refuses to send.
const CAPTCHA_MODE: "turnstile" | "dev-bypass" | "blocked" = TURNSTILE_SITE_KEY
  ? "turnstile"
  : process.env.NODE_ENV === "production"
    ? "blocked"
    : "dev-bypass";

type ContactMessages = ReturnType<typeof getMessages>["contact"];
type ErrorKey =
  | "errInvalidKind"
  | "errInvalidMessage"
  | "errComplaintRequired"
  | "errRateLimited"
  | "errCaptchaFailed"
  | "errCaptchaUnavailable"
  | "errGeneric"
  | "errNetwork";
type KindLabelKey = "kindGeneral" | "kindFalse" | "kindTakedown";

const KINDS: { value: ContactKind; icon: IconName; label: KindLabelKey }[] = [
  { value: "general", icon: "info", label: "kindGeneral" },
  { value: "false_complaint", icon: "alert-triangle", label: "kindFalse" },
  { value: "takedown", icon: "shield-alert", label: "kindTakedown" },
];

// Error codes returned by /api/contact -> text key.
const API_ERROR_KEYS: Record<string, ErrorKey> = {
  INVALID_KIND: "errInvalidKind",
  INVALID_MESSAGE: "errInvalidMessage",
  COMPLAINT_REQUIRED: "errComplaintRequired",
  RATE_LIMITED: "errRateLimited",
  CAPTCHA_FAILED: "errCaptchaFailed",
  CAPTCHA_UNAVAILABLE: "errCaptchaUnavailable",
};

type FormError = { field: "message" | "complaint" | "form"; text: string };

function errorText(t: ContactMessages, key: ErrorKey): string {
  return formatMessage(t[key], { min: MESSAGE_MIN, max: MESSAGE_MAX });
}

/** Page 18: contact / "this complaint is wrong" / takedown form. Posts to /api/contact. No login, no name. */
export default function ContactForm({ locale, initialKind = "general", initialComplaint = "" }: ContactFormProps) {
  const t = getMessages(locale).contact;
  const [kind, setKind] = useState<ContactKind>(initialKind);
  const [complaintRef, setComplaintRef] = useState(initialComplaint);
  const [message, setMessage] = useState("");
  const [replyContact, setReplyContact] = useState("");
  const [website, setWebsite] = useState(""); // honeypot - must stay empty
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<FormError | null>(null);
  const [sent, setSent] = useState(false);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const turnstileRef = useRef<TurnstileInstance>(null);
  const messageField = useRef<HTMLInputElement | HTMLTextAreaElement>(null);
  const complaintField = useRef<HTMLInputElement | HTMLTextAreaElement>(null);

  const needsComplaint = kind !== "general";
  const captchaOk = CAPTCHA_MODE === "dev-bypass" || (CAPTCHA_MODE === "turnstile" && captchaToken !== null);
  const length = message.trim().length;

  const resetCaptcha = () => {
    setCaptchaToken(null);
    turnstileRef.current?.reset();
  };

  const fail = (field: FormError["field"], text: string) => {
    setError({ field, text });
    if (field === "message") messageField.current?.focus();
    if (field === "complaint") complaintField.current?.focus();
  };

  const startAgain = () => {
    setSent(false);
    setMessage("");
    setReplyContact("");
    setComplaintRef("");
    setKind("general");
    setError(null);
    setCaptchaToken(null);
  };

  async function submit() {
    setError(null);
    const text = message.trim();
    if (needsComplaint && !complaintRef.trim()) {
      fail("complaint", errorText(t, "errComplaintRequired"));
      return;
    }
    if (text.length < MESSAGE_MIN || text.length > MESSAGE_MAX) {
      fail("message", errorText(t, "errInvalidMessage"));
      return;
    }
    if (!captchaOk) {
      fail("form", errorText(t, "errCaptchaFailed"));
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind,
          message: text,
          complaintRef: needsComplaint ? complaintRef.trim() : "",
          replyContact: replyContact.trim(),
          website,
          turnstileToken: captchaToken ?? "",
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; code?: string };
      if (!res.ok || !data.ok) {
        resetCaptcha(); // a Turnstile token works only once
        const key = data.code ? API_ERROR_KEYS[data.code] : undefined;
        const field = key === "errInvalidMessage" ? "message" : key === "errComplaintRequired" ? "complaint" : "form";
        fail(field, errorText(t, key ?? "errGeneric"));
        return;
      }
      setSent(true);
    } catch {
      fail("form", errorText(t, "errNetwork"));
    } finally {
      setLoading(false);
    }
  }

  if (sent) {
    return (
      <div
        role="status"
        className="flex flex-col items-start gap-5 rounded-2xl border border-neon/30 bg-neon/5 p-6 motion-safe:animate-fade-in sm:p-8"
      >
        <span className="flex h-14 w-14 items-center justify-center rounded-full bg-surface-3 text-ink">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path className="draw-check" d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
        </span>
        <div>
          <p className="text-lg font-semibold text-ink">{t.sentTitle}</p>
          <p className="mt-1.5 text-sm leading-relaxed text-ink-2 sm:text-base">{t.sentText}</p>
        </div>
        <Button type="button" variant="outline" onClick={startAgain}>
          {t.sentAgain}
        </Button>
      </div>
    );
  }

  const messageHint =
    kind === "takedown" ? t.messageHintTakedown : kind === "false_complaint" ? t.messageHintFalse : formatMessage(t.messageHintGeneral, { min: MESSAGE_MIN, max: MESSAGE_MAX });

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      className="flex flex-col gap-5"
    >
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium text-ink">{t.kindLegend}</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {KINDS.map((option) => (
            <label
              key={option.value}
              className={cn(
                "group flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border border-line bg-surface-2 px-4 py-3 text-sm font-medium leading-snug text-ink-2",
                "transition-[border-color,background-color,color] duration-200 hover:border-neon/50",
                "has-[:checked]:border-neon has-[:checked]:bg-neon/10 has-[:checked]:text-ink",
                "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-neon",
                "sm:flex-col sm:items-start sm:gap-2.5"
              )}
            >
              <input
                type="radio"
                name="kind"
                value={option.value}
                checked={kind === option.value}
                onChange={() => {
                  setKind(option.value);
                  setError(null);
                }}
                className="sr-only"
              />
              <Icon name={option.icon} size={20} className="text-ink-3 transition-colors duration-200 group-has-[:checked]:text-neon" />
              <span>{t[option.label]}</span>
            </label>
          ))}
        </div>
      </fieldset>

      {needsComplaint && (
        <Input
          ref={complaintField}
          label={t.complaintLabel}
          hint={t.complaintHint}
          error={error?.field === "complaint" ? error.text : undefined}
          containerClassName="motion-safe:animate-fade-in"
          required
          dir="ltr"
          maxLength={200}
          value={complaintRef}
          onChange={(e) => setComplaintRef(e.target.value)}
        />
      )}

      <div className="flex flex-col gap-1.5">
        <Input
          ref={messageField}
          multiline
          label={t.messageLabel}
          hint={messageHint}
          error={error?.field === "message" ? error.text : undefined}
          required
          rows={6}
          maxLength={MESSAGE_MAX}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
        />
        <p
          className={cn("text-end font-mono text-xs tabular", length > MESSAGE_MAX * 0.9 ? "text-warn" : "text-ink-3")}
          dir="ltr"
          aria-hidden="true"
        >
          {length}/{MESSAGE_MAX}
        </p>
      </div>

      <Input
        label={t.replyLabel}
        hint={t.replyHint}
        dir="ltr"
        autoComplete="off"
        maxLength={120}
        value={replyContact}
        onChange={(e) => setReplyContact(e.target.value)}
      />

      {/* Honeypot: hidden from people, bots fill it. */}
      <div aria-hidden="true" className="absolute h-0 w-0 overflow-hidden opacity-0">
        <label>
          Website
          <input type="text" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
        </label>
      </div>

      <div className="flex flex-col gap-3 rounded-xl border border-line bg-surface-2/60 p-4">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-line bg-bg text-neon" aria-hidden="true">
            <Icon name="shield-check" size={18} />
          </span>
          <div>
            <p className="text-sm font-medium text-ink">{t.humanCheck}</p>
            <p className="text-xs text-ink-3">{t.humanCheckHint}</p>
          </div>
        </div>
        {CAPTCHA_MODE === "turnstile" && (
          <div className="overflow-x-auto">
            <Turnstile
              ref={turnstileRef}
              siteKey={TURNSTILE_SITE_KEY}
              options={{ theme: "dark", language: "auto", size: "flexible" }}
              onSuccess={(token) => setCaptchaToken(token)}
              onExpire={() => setCaptchaToken(null)}
              onError={() => setCaptchaToken(null)}
            />
          </div>
        )}
        {CAPTCHA_MODE === "dev-bypass" && <p className="text-xs leading-relaxed text-warn">{t.captchaDev}</p>}
        {CAPTCHA_MODE === "blocked" && (
          <p role="alert" className="flex items-start gap-2 text-sm text-danger">
            <Icon name="alert-triangle" size={16} className="mt-1.5" />
            <span>{t.captchaBlocked}</span>
          </p>
        )}
      </div>

      {error?.field === "form" && (
        <p role="alert" className="flex items-start gap-2.5 rounded-xl border border-danger/40 bg-danger/10 p-3.5 text-sm leading-relaxed text-ink">
          <Icon name="alert-triangle" size={18} className="mt-1 text-danger" />
          <span>{error.text}</span>
        </p>
      )}

      <div>
        <Button type="submit" size="lg" loading={loading} disabled={!captchaOk} className="w-full sm:w-auto">
          <Icon name="mail" size={18} />
          {t.submit}
        </Button>
      </div>
    </form>
  );
}
