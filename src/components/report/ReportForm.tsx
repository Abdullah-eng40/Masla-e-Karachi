"use client";

import { useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { Turnstile, type TurnstileInstance } from "@marsidev/react-turnstile";
import { Button, Card, CategoryIcon, Icon, cn } from "@/components/ui";
import { getLocaleFromPathname } from "@/components/layout/locale";
import { formatMessage, getMessages } from "@/messages";
import { getCategoryLabel } from "@/components/complaint/types";
import CategoryStep, { CATEGORIES, type CategoryId } from "./CategoryStep";
import LocationStep, { EMPTY_LOCATION, type LocationValue } from "./LocationStep";
import PhotoStep, { EMPTY_PHOTO, type PhotoValue } from "./PhotoStep";
import DetailsStep, { DETAILS_MIN_LENGTH } from "./DetailsStep";
import TrackingCodeDisplay from "./TrackingCodeDisplay";
import NearbyComplaints from "./NearbyComplaints";
import { formatBytes } from "./compress-image";
import { isWithinKarachi } from "./karachi";
import { NEARBY_EXCLUDED_CATEGORIES, type NearbyComplaint } from "@/lib/nearby";

const TOTAL_STEPS = 4;

const TRACKING_CODE_REGEX =
  /^MEK-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4}-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{2}$/;

// Cloudflare Turnstile. The site key is public; the secret key is checked on the server only.
const TURNSTILE_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "";
// No key: allowed in local development only. In production the form refuses to send.
const CAPTCHA_MODE: "turnstile" | "dev-bypass" | "blocked" = TURNSTILE_SITE_KEY
  ? "turnstile"
  : process.env.NODE_ENV === "production"
    ? "blocked"
    : "dev-bypass";

type ErrorKey =
  | "errInvalid"
  | "errCaptcha"
  | "errDuplicate"
  | "errTooLarge"
  | "errRateLimit"
  | "errServer"
  | "errNetwork"
  | "errNoCode";

interface ApiResponse {
  ok?: boolean;
  id?: string;
  trackingCode?: string;
  error?: string;
  code?: string;
}

/** Picks the message for a failed request: the server's machine code first, then the HTTP status. */
function errorKeyFor(status: number, code: string | undefined): ErrorKey {
  const c = (code ?? "").toLowerCase();
  if (c.includes("captcha") || c.includes("turnstile")) return "errCaptcha";
  if (c.includes("rate")) return "errRateLimit";
  if (c.includes("too_large") || c.includes("payload")) return "errTooLarge";
  if (c.includes("duplicate") || c.includes("conflict")) return "errDuplicate";

  if (status === 429) return "errRateLimit";
  if (status === 413) return "errTooLarge";
  if (status === 409) return "errDuplicate";
  if (status === 403) return "errCaptcha";
  if (status >= 500) return "errServer";
  return "errInvalid"; // 400 and other 4xx
}

const NEARBY_TIMEOUT_MS = 5000;

/**
 * Asks the server for open reports of the same category close to the pin.
 * Never blocks reporting: any problem (network, timeout, server) just means "no suggestions".
 */
async function fetchNearby(category: CategoryId, lat: number, lng: number): Promise<NearbyComplaint[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), NEARBY_TIMEOUT_MS);
  try {
    const query = new URLSearchParams({ category, lat: String(lat), lng: String(lng) });
    const res = await fetch(`/api/complaints/nearby?${query.toString()}`, { signal: controller.signal });
    if (!res.ok) return [];
    const data = (await res.json().catch(() => null)) as { ok?: boolean; complaints?: unknown } | null;
    return data?.ok === true && Array.isArray(data.complaints) ? (data.complaints as NearbyComplaint[]) : [];
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

export interface ReportFormProps {
  className?: string;
}

/**
 * Full 4-step "Report a Problem" flow: category -> location -> photo ->
 * details + human check, then a one-time tracking code. No login, name,
 * phone, or email is ever asked for.
 *
 * The tracking code is created by the SERVER and shown only after the
 * server confirms the report was saved. Any failure shows an error and
 * no code.
 */
export default function ReportForm({ className }: ReportFormProps) {
  const pathname = usePathname();
  const locale = getLocaleFromPathname(pathname);
  const t = getMessages(locale).report;

  const [step, setStep] = useState(1);
  const [category, setCategory] = useState<CategoryId | null>(null);
  const [location, setLocation] = useState<LocationValue>(EMPTY_LOCATION);
  const [photo, setPhoto] = useState<PhotoValue>(EMPTY_PHOTO);
  const [details, setDetails] = useState("");

  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaLoadFailed, setCaptchaLoadFailed] = useState(false);
  const turnstileRef = useRef<TurnstileInstance>(null);

  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false); // blocks a second submit before React re-renders
  const [submitError, setSubmitError] = useState<ErrorKey | null>(null);
  const [trackingCode, setTrackingCode] = useState<string | null>(null);

  // Duplicate check: runs once per (category, pin) when leaving the location step.
  const [nearby, setNearby] = useState<NearbyComplaint[] | null>(null);
  const [checkingNearby, setCheckingNearby] = useState(false);
  const [checkedKey, setCheckedKey] = useState<string | null>(null);

  const stepValid = useMemo(() => {
    switch (step) {
      case 1:
        return category !== null;
      case 2:
        return isWithinKarachi(location.lat, location.lng);
      case 3:
        return photo.file !== null;
      case 4:
        return details.trim().length >= DETAILS_MIN_LENGTH;
      default:
        return false;
    }
  }, [step, category, location, photo, details]);

  const captchaOk = CAPTCHA_MODE === "dev-bypass" || (CAPTCHA_MODE === "turnstile" && captchaToken !== null);
  const canSubmit = stepValid && captchaOk && !submitting;

  const resetCaptcha = () => {
    setCaptchaToken(null);
    turnstileRef.current?.reset();
  };

  const handleNext = async () => {
    if (!stepValid || checkingNearby) return;

    const { lat, lng } = location;
    if (step === 2 && category && lat !== null && lng !== null && !NEARBY_EXCLUDED_CATEGORIES.includes(category)) {
      const key = `${category}:${lat.toFixed(5)}:${lng.toFixed(5)}`;
      if (key !== checkedKey) {
        setCheckingNearby(true);
        const found = await fetchNearby(category, lat, lng);
        setCheckingNearby(false);
        setCheckedKey(key);
        if (found.length > 0) {
          setNearby(found); // stay on this step and ask "is this the same problem?"
          return;
        }
      }
    }
    setStep((s) => Math.min(TOTAL_STEPS, s + 1));
  };

  const handleNearbyContinue = () => {
    setNearby(null);
    setStep(3);
  };

  const handleBack = () => {
    if (nearby) {
      // Back from the suggestions: edit the pin again, and ask again on the next "Next".
      setNearby(null);
      setCheckedKey(null);
      return;
    }
    // The widget unmounts when leaving step 4, so its old token is dropped too.
    if (step === TOTAL_STEPS) setCaptchaToken(null);
    setSubmitError(null);
    setStep((s) => Math.max(1, s - 1));
  };

  const handleSubmit = async () => {
    if (submittingRef.current || !canSubmit || !category) return;

    submittingRef.current = true;
    setSubmitting(true);
    setSubmitError(null);

    try {
      const formData = new FormData();
      formData.append("category", category);
      formData.append("lat", String(location.lat));
      formData.append("lng", String(location.lng));
      formData.append("details", details.trim());
      if (photo.file) formData.append("photo", photo.file);
      if (captchaToken) formData.append("turnstileToken", captchaToken);

      const res = await fetch("/api/complaints", { method: "POST", body: formData });
      const data = (await res.json().catch(() => null)) as ApiResponse | null;

      if (!res.ok || data?.ok === false) {
        setSubmitError(errorKeyFor(res.status, data?.code));
        resetCaptcha(); // a Turnstile token works only once
        return;
      }

      const code = typeof data?.trackingCode === "string" ? data.trackingCode.trim().toUpperCase() : "";
      if (!TRACKING_CODE_REGEX.test(code)) {
        setSubmitError("errNoCode");
        resetCaptcha();
        return;
      }

      setTrackingCode(code);
    } catch {
      setSubmitError("errNetwork");
      resetCaptcha();
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleReset = () => {
    setStep(1);
    setCategory(null);
    setLocation(EMPTY_LOCATION);
    setPhoto(EMPTY_PHOTO);
    setDetails("");
    setTrackingCode(null);
    setSubmitError(null);
    setCaptchaToken(null);
    setCaptchaLoadFailed(false);
    setNearby(null);
    setCheckedKey(null);
  };

  if (trackingCode) {
    return <TrackingCodeDisplay code={trackingCode} onReportAnother={handleReset} className={className} />;
  }

  const stepTitles = [t.stepCategory, t.stepLocation, t.stepPhoto, t.stepDetails];
  const common = getMessages(locale).common;
  const selectedCategory = CATEGORIES.find((c) => c.id === category) ?? null;

  const summaryRows = [
    {
      key: "category",
      label: t.summaryCategory,
      icon: category ? <CategoryIcon id={category} size={18} /> : <Icon name="list" size={18} />,
      value: selectedCategory ? getCategoryLabel(selectedCategory.id, locale) : "-",
      ltr: false,
    },
    {
      key: "location",
      label: t.summaryLocation,
      icon: <Icon name="map-pin" size={18} />,
      value: location.lat !== null && location.lng !== null ? `${location.lat.toFixed(5)}, ${location.lng.toFixed(5)}` : "-",
      ltr: true,
    },
    {
      key: "photo",
      label: t.summaryPhoto,
      icon: <Icon name="camera" size={18} />,
      value: photo.file ? formatMessage(t.photoReady, { size: formatBytes(photo.file.size) }) : "-",
      ltr: false,
    },
  ];

  return (
    <Card className={cn("mx-auto w-full", className)}>
      {/* Screen readers: the step changes without a page load, so the new step (or the duplicate check) is said out loud. */}
      <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {checkingNearby ? t.nearbyChecking : `${formatMessage(t.stepOf, { current: step, total: TOTAL_STEPS })}: ${stepTitles[step - 1]}`}
      </p>

      {/* Progress header */}
      <div className="border-b border-[var(--hairline)] bg-surface-2/50 px-5 pb-5 pt-5 sm:px-8 sm:pt-6">
        <div className="mb-4 flex items-center justify-between gap-3">
          <p className="eyebrow">
            <span className="numeral text-2xl text-ink">{String(step).padStart(2, "0")}</span>
            <span className="mx-1 text-ink-3">/</span>
            {String(TOTAL_STEPS).padStart(2, "0")}
          </p>
          <p className="heading-3 !text-lg text-ink">{stepTitles[step - 1]}</p>
        </div>

        <ol className="flex items-center" aria-label={t.formSteps}>
          {stepTitles.map((title, index) => {
            const stepNumber = index + 1;
            const active = stepNumber === step;
            const done = stepNumber < step;
            const last = stepNumber === TOTAL_STEPS;
            return (
              <li
                key={stepNumber}
                className={cn("flex items-center", !last && "flex-1")}
                aria-current={active ? "step" : undefined}
              >
                <span
                  className={cn(
                    "flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-chip)] border text-sm font-semibold transition-[background-color,border-color,color] duration-300",
                    done && "border-ink bg-ink text-bg",
                    active && "border-ink bg-transparent text-ink",
                    !done && !active && "border-line bg-surface-1 text-ink-3"
                  )}
                >
                  {done ? <Icon name="check" size={18} strokeWidth={2.5} /> : <span className="tabular">{stepNumber}</span>}
                  <span className="sr-only">{title}</span>
                </span>
                <span
                  className={cn(
                    "ms-2 hidden text-xs font-medium sm:inline",
                    active ? "text-ink" : done ? "text-ink-2" : "text-ink-3"
                  )}
                  aria-hidden="true"
                >
                  {title}
                </span>
                {!last && (
                  <span className="mx-2 h-0.5 flex-1 overflow-hidden bg-line sm:mx-3" aria-hidden="true">
                    <span
                      className={cn(
                        "block h-full origin-left bg-ink transition-transform duration-500 ease-out rtl:origin-right",
                        done ? "scale-x-100" : "scale-x-0"
                      )}
                    />
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      </div>

      {/* Step body */}
      <div key={`${step}-${nearby ? "nearby" : "step"}`} className="step-enter flex flex-col gap-6 p-5 sm:p-8">
        {step === 1 && <CategoryStep value={category} onChange={setCategory} />}
        {step === 2 && !nearby && <LocationStep value={location} onChange={setLocation} />}
        {step === 2 && nearby && (
          <NearbyComplaints
            complaints={nearby}
            locale={locale}
            onContinue={handleNearbyContinue}
            onReportAnother={handleReset}
          />
        )}
        {step === 3 && <PhotoStep value={photo} onChange={setPhoto} />}
        {step === 4 && (
          <div className="flex flex-col gap-6">
            <DetailsStep value={details} onChange={setDetails} />

            <div className="card-filled overflow-hidden">
              <p className="border-b border-[var(--hairline)] px-4 py-2.5 text-sm font-semibold text-ink">{t.summaryTitle}</p>
              <dl className="divide-y divide-[var(--hairline)]">
                {summaryRows.map((row) => (
                  <div key={row.key} className="flex items-center gap-3 px-4 py-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-chip)] bg-surface-3 text-ink" aria-hidden="true">
                      {row.icon}
                    </span>
                    <dt className="w-20 shrink-0 text-xs text-ink-3 sm:w-24">{row.label}</dt>
                    <dd dir={row.ltr ? "ltr" : undefined} className={cn("min-w-0 flex-1 truncate text-sm text-ink", row.ltr && "font-mono text-start")}>
                      {row.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>

            <div className="card-filled p-4">
              <p className="mb-3 flex items-center gap-2 text-sm font-semibold text-ink">
                <Icon name="shield-check" size={18} className="text-ink-2" />
                {t.humanCheck}
              </p>

              {CAPTCHA_MODE === "turnstile" && (
                <Turnstile
                  ref={turnstileRef}
                  siteKey={TURNSTILE_SITE_KEY}
                  options={{ theme: "auto", language: "auto" }}
                  onSuccess={(token) => {
                    setCaptchaToken(token);
                    setCaptchaLoadFailed(false);
                  }}
                  onExpire={() => setCaptchaToken(null)}
                  onError={() => {
                    setCaptchaToken(null);
                    setCaptchaLoadFailed(true);
                  }}
                />
              )}

              {CAPTCHA_MODE === "dev-bypass" && (
                <p className="rounded-lg border border-warn/30 bg-warn/10 p-3 text-xs text-warn">{t.captchaDevNote}</p>
              )}

              {CAPTCHA_MODE === "blocked" && (
                <p role="alert" className="text-sm text-danger">
                  {t.captchaMissingProd}
                </p>
              )}

              {captchaLoadFailed && (
                <p role="alert" className="mt-2 text-sm text-danger">
                  {t.captchaFailed}
                </p>
              )}
            </div>
          </div>
        )}

        {submitError && (
          <p
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-danger/40 bg-danger/10 p-3.5 text-sm text-danger"
          >
            <Icon name="alert-triangle" size={18} className="mt-1" />
            <span>{t[submitError]}</span>
          </p>
        )}
      </div>

      {/* Navigation */}
      <div className="flex items-center justify-between gap-3 border-t border-[var(--hairline)] bg-surface-2/50 px-5 py-4 sm:px-8">
        <Button type="button" variant="ghost" onClick={handleBack} disabled={step === 1 || submitting}>
          <Icon name="arrow-left" size={18} mirror />
          {common.back}
        </Button>

        {step < TOTAL_STEPS ? (
          nearby ? (
            <span aria-hidden="true" />
          ) : (
            <Button type="button" variant="primary" onClick={handleNext} loading={checkingNearby} disabled={!stepValid || checkingNearby}>
              {checkingNearby ? t.nearbyChecking : common.next}
              {!checkingNearby && <Icon name="arrow-right" size={18} mirror />}
            </Button>
          )
        ) : (
          <Button type="button" variant="primary" size="lg" onClick={handleSubmit} loading={submitting} disabled={!canSubmit}>
            {submitting ? t.sending : t.send}
            {!submitting && <Icon name="send" size={18} mirror />}
          </Button>
        )}
      </div>
    </Card>
  );
}
