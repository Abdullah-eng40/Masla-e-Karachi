"use client";

import { Button, Icon, SafeImage } from "@/components/ui";
import { getMessages } from "@/messages";

/**
 * Shown instead of "0 reports" / "no complaints" when the database did not answer.
 * Says what happened, what to do (wait a little, then reload) and gives a reload button. The tone is calm: a neutral box with
 * an amber icon, not a red error. No technical words and no error text: the real reason only goes to the server log.
 * Text comes from the message files (errors.unavailable*), so it follows the page language; the box inherits the page
 * direction, so it is RTL in Urdu. Optional picture: public/images/empty/service-unavailable.webp (IMG-EMPTY-ERROR); until it
 * exists the icon is shown. The button is full width on small phones.
 */
export default function ServiceUnavailable({ isUrdu }: { isUrdu: boolean }) {
  const e = getMessages(isUrdu ? "ur" : "en").errors;
  const iconBadge = (
    <span className="flex h-14 w-14 items-center justify-center rounded-[var(--radius-card)] border border-warn/40 bg-warn/10 text-warn" aria-hidden="true">
      <Icon name="alert-triangle" size={26} />
    </span>
  );

  return (
    <div
      role="alert"
      className="flex flex-col items-center gap-4 rounded-[var(--radius-card)] border border-line bg-surface-1 px-4 py-10 text-center sm:px-6 sm:py-12"
    >
      <SafeImage
        src="/images/empty/service-unavailable.webp"
        alt=""
        width={480}
        height={320}
        sizes="240px"
        className="h-auto w-44 max-w-full sm:w-56"
        fallback={iconBadge}
      />
      <h2 className="text-xl sm:text-2xl">{e.unavailableTitle}</h2>
      <p className="max-w-md text-sm leading-relaxed text-ink-2 sm:text-base">{e.unavailableBody}</p>
      <Button type="button" variant="outline" className="w-full sm:w-auto" onClick={() => window.location.reload()}>
        <Icon name="refresh" size={18} />
        {e.unavailableRetry}
      </Button>
    </div>
  );
}
