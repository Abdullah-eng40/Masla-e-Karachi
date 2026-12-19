"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { Button, Icon, Modal, cn, type IconName } from "@/components/ui";
import InstallApp from "@/components/layout/InstallApp";
import {
  DEVICE_SAVE_EVENT,
  DEVICE_SAVE_KEY,
  SAVED_CODES_EVENT,
  SAVED_CODES_KEY,
  isDeviceSaveEnabled,
  parseSavedCodes,
  readSavedCodesRaw,
} from "@/components/report/savedCodes";
import { clearOwnVotes } from "@/components/complaint/own-votes";
import {
  NOTIFICATIONS_EVENT,
  clearAllNotificationData,
  notificationsEnabled,
  parseNotifications,
  readNotificationsRaw,
  setNotificationsEnabled,
} from "@/components/notifications/notifications";
import { getMessages } from "@/messages";

type Confirm = "codes" | "all" | null;

function subscribeAny(onChange: () => void) {
  const events = [DEVICE_SAVE_EVENT, SAVED_CODES_EVENT, NOTIFICATIONS_EVENT, "storage"];
  events.forEach((name) => window.addEventListener(name, onChange));
  return () => events.forEach((name) => window.removeEventListener(name, onChange));
}

function setDeviceSave(enabled: boolean) {
  try {
    if (enabled) window.localStorage.removeItem(DEVICE_SAVE_KEY);
    else window.localStorage.setItem(DEVICE_SAVE_KEY, "off");
  } catch {
    /* storage blocked: nothing is kept anyway */
  }
  window.dispatchEvent(new Event(DEVICE_SAVE_EVENT));
}

/** Accessible on/off switch. The visible label sits in the row, so the switch is named through aria-labelledby. */
function Switch({ checked, onChange, labelledBy, describedBy, onLabel, offLabel }: {
  checked: boolean;
  onChange: (next: boolean) => void;
  labelledBy: string;
  describedBy?: string;
  onLabel: string;
  offLabel: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      onClick={() => onChange(!checked)}
      className="group inline-flex min-h-11 shrink-0 items-center gap-3 rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neon"
    >
      <span className={cn("min-w-7 text-xs font-semibold", checked ? "text-ink" : "text-ink-3")} aria-hidden="true">
        {checked ? onLabel : offLabel}
      </span>
      <span
        className={cn(
          "relative h-7 w-12 rounded-full border transition-[background-color,border-color,box-shadow] duration-200",
          checked ? "border-ink bg-ink" : "border-line bg-surface-3"
        )}
        aria-hidden="true"
      >
        <span
          className={cn(
            "absolute top-0.5 h-[22px] w-[22px] rounded-full transition-[inset-inline-start,background-color] duration-200",
            checked ? "start-[24px] bg-bg" : "start-0.5 bg-ink-2"
          )}
        />
      </span>
    </button>
  );
}

function Section({ icon, title, hint, children }: { icon: IconName; title: string; hint?: string; children: ReactNode }) {
  const id = `section-${icon}`;
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface-3 text-ink" aria-hidden="true">
          <Icon name={icon} size={20} />
        </span>
        <div className="min-w-0">
          <h2 id={id} className="text-lg font-semibold text-ink">
            {title}
          </h2>
          {hint && <p className="mt-0.5 text-sm leading-relaxed text-ink-3">{hint}</p>}
        </div>
      </div>
      {children}
    </section>
  );
}

function Row({ id, title, body, children, tone = "default" }: { id: string; title: string; body: string; children: ReactNode; tone?: "default" | "danger" }) {
  return (
    <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
      <div className="min-w-0 max-w-xl">
        <h3 id={`${id}-title`} className={cn("text-[15px] font-semibold", tone === "danger" ? "text-danger" : "text-ink")}>
          {title}
        </h3>
        <p id={`${id}-body`} className="mt-1 text-sm leading-relaxed text-ink-2">
          {body}
        </p>
      </div>
      {children}
    </div>
  );
}

/** Page 9: Settings. Language, alerts, app install and the data this browser keeps - nothing here touches the server. */
export default function SettingsPanel({ locale }: { locale: "en" | "ur" }) {
  const isUrdu = locale === "ur";
  const m = getMessages(locale);
  const t = m.settings;
  const other = isUrdu ? "en" : "ur";

  const [confirm, setConfirm] = useState<Confirm>(null);
  const [done, setDone] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  // Server and first client render both say "on"; the real value arrives after hydration.
  const saveOn = useSyncExternalStore(subscribeAny, isDeviceSaveEnabled, () => true);
  const alertsOn = useSyncExternalStore(subscribeAny, notificationsEnabled, () => true);
  const codesRaw = useSyncExternalStore(subscribeAny, readSavedCodesRaw, () => "[]");
  const alertsRaw = useSyncExternalStore(subscribeAny, readNotificationsRaw, () => "[]");
  const codesCount = parseSavedCodes(codesRaw).length;
  const alertsCount = parseNotifications(alertsRaw).length;

  function announce(text: string) {
    setDone(text);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setDone(null), 4500);
  }

  function clearCodes() {
    try {
      window.localStorage.removeItem(SAVED_CODES_KEY);
      window.dispatchEvent(new Event(SAVED_CODES_EVENT));
    } catch {
      /* ignore */
    }
  }

  function confirmAction() {
    if (confirm === "codes") {
      clearCodes();
      announce(t.clearCodesDone);
    } else if (confirm === "all") {
      clearCodes();
      clearOwnVotes();
      clearAllNotificationData();
      announce(t.eraseDone);
    }
    setConfirm(null);
  }

  const languages = [
    { id: "en" as const, label: "English", sub: "EN" },
    { id: "ur" as const, label: "اردو", sub: "UR" },
  ];

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-10">
      {/* ------------------------------------------------------------ Language */}
      <Section icon="globe" title={t.languageTitle} hint={t.languageHint}>
        <div className="grid gap-3 sm:grid-cols-2">
          {languages.map((lang) => {
            const active = lang.id === locale;
            const body = (
              <>
                <span
                  className={cn(
                    "flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border font-mono text-sm font-bold",
                    active ? "border-ink bg-ink text-bg" : "border-line bg-surface-2 text-ink-2"
                  )}
                  aria-hidden="true"
                >
                  {lang.sub}
                </span>
                <span className="min-w-0 flex-1 text-start">
                  <span
                    lang={lang.id}
                    dir={lang.id === "ur" ? "rtl" : "ltr"}
                    className="block text-lg font-semibold leading-snug text-ink"
                    style={lang.id === "ur" ? { fontFamily: 'var(--font-urdu), "Noto Nastaliq Urdu", serif', lineHeight: 1.9 } : undefined}
                  >
                    {lang.label}
                  </span>
                  {active && <span className="text-xs font-medium text-neon">{t.current}</span>}
                </span>
                {active ? <Icon name="check-circle" size={22} className="text-neon" /> : <Icon name="arrow-right" size={18} mirror className="text-ink-3" />}
              </>
            );
            return active ? (
              <div key={lang.id} aria-current="true" className="flex items-center gap-4 rounded-2xl border border-neon bg-neon/5 p-4">
                {body}
              </div>
            ) : (
              <Link
                key={lang.id}
                href={`/${other}/settings`}
                hrefLang={lang.id}
                lang={lang.id}
                className="card-surface hover-lift flex items-center gap-4 p-4"
              >
                {body}
              </Link>
            );
          })}
        </div>
      </Section>

      {/* ------------------------------------------------------- Alerts and app */}
      <Section icon="bell" title={t.alertsTitle}>
        <div className="flex flex-col gap-3">
          <div className="card-surface">
            <Row id="alerts" title={t.alertsLabel} body={t.alertsHint}>
              <Switch
                checked={alertsOn}
                onChange={setNotificationsEnabled}
                labelledBy="alerts-title"
                describedBy="alerts-body"
                onLabel={t.on}
                offLabel={t.off}
              />
            </Row>
          </div>
          <InstallApp variant="card" />
        </div>
      </Section>

      {/* ------------------------------------------------------- Privacy and data */}
      <Section icon="shield-check" title={t.privacyTitle} hint={t.privacyHint}>
        <dl className="grid grid-cols-2 gap-3">
          {[
            { icon: "file-text" as const, label: t.dataSavedCodes, value: codesCount },
            { icon: "bell" as const, label: t.dataAlerts, value: alertsCount },
          ].map((item) => (
            <div key={item.label} className="card-surface flex items-center gap-3.5 p-4">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface-3 text-ink" aria-hidden="true">
                <Icon name={item.icon} size={20} />
              </span>
              <div>
                <dd className="font-mono text-2xl font-bold leading-none text-ink tabular">{item.value}</dd>
                <dt className="mt-1.5 text-xs text-ink-3 sm:text-sm">{item.label}</dt>
              </div>
            </div>
          ))}
        </dl>

        <div className="card-surface divide-y divide-line/60">
          <Row id="nosave" title={t.noSaveTitle} body={t.noSaveBody}>
            <Switch
              checked={!saveOn}
              onChange={(next) => setDeviceSave(!next)}
              labelledBy="nosave-title"
              describedBy="nosave-body"
              onLabel={t.on}
              offLabel={t.off}
            />
          </Row>
          <Row id="codes" title={t.clearCodesTitle} body={t.clearCodesBody}>
            <Button variant="outline" size="sm" onClick={() => setConfirm("codes")} disabled={codesCount === 0} className="self-start sm:self-auto">
              <Icon name="trash" size={16} />
              {t.clearCodesButton}
            </Button>
          </Row>
          <Row id="erase" title={t.eraseTitle} body={t.eraseBody} tone="danger">
            <Button variant="danger" size="sm" onClick={() => setConfirm("all")} className="self-start sm:self-auto">
              <Icon name="trash" size={16} />
              {t.eraseButton}
            </Button>
          </Row>
        </div>

        <div aria-live="polite" className="min-h-8">
          {done && (
            <span
              role="status"
              className="inline-flex items-center gap-1.5 rounded-full border border-neon/40 bg-neon/10 px-3 py-1 text-xs font-medium text-neon motion-safe:animate-fade-in"
            >
              <Icon name="check-circle" size={14} />
              {done}
            </span>
          )}
        </div>
      </Section>

      <Modal
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        size="sm"
        title={confirm === "all" ? t.eraseConfirmTitle : t.clearCodesConfirmTitle}
        description={confirm === "all" ? t.eraseConfirmBody : t.clearCodesConfirmBody}
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirm(null)}>
              {m.common.cancel}
            </Button>
            <Button variant="danger" onClick={confirmAction}>
              <Icon name="trash" size={16} />
              {confirm === "all" ? t.eraseButton : t.clearCodesButton}
            </Button>
          </>
        }
      />
    </div>
  );
}
