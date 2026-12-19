"use client";

import { useParams } from "next/navigation";
import { useEffect } from "react";
import { getMessages } from "@/messages";
import { Button, Icon } from "@/components/ui";
import LinkButton from "../_components/LinkButton";
import { toAppLocale } from "../_lib/format";

/**
 * Any error inside a page. Navbar + Footer stay visible; the visitor can retry or go home.
 * Only fixed texts from the message files are shown: error.message / digest are NEVER rendered
 * (they can hold internal details). The real error goes to the console / server log only.
 * The box inherits the page direction, so Urdu is RTL; buttons are full width on small phones.
 */
export default function LocaleError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const params = useParams<{ locale?: string }>();
  const locale = toAppLocale(params?.locale ?? "en");
  const m = getMessages(locale);

  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div
      role="alert"
      className="mx-auto flex min-h-[50vh] w-full max-w-xl flex-col items-center justify-center gap-4 px-4 py-16 text-center"
    >
      <span
        className="flex h-14 w-14 items-center justify-center rounded-2xl border border-danger/40 bg-danger/10 text-danger"
        aria-hidden="true"
      >
        <Icon name="alert-triangle" size={28} />
      </span>
      <h1 className="heading-2 text-ink">{m.errors.pageTitle}</h1>
      <p className="text-sm leading-relaxed text-ink-2">{m.errors.serverBody}</p>
      <div className="mt-2 flex w-full flex-col items-center justify-center gap-3 sm:w-auto sm:flex-row">
        <Button type="button" variant="primary" className="w-full sm:w-auto" onClick={reset}>
          <Icon name="refresh" size={18} />
          {m.common.tryAgain}
        </Button>
        <LinkButton href={`/${locale}`} variant="outline" className="w-full sm:w-auto">
          {m.errors.goHome}
        </LinkButton>
      </div>
    </div>
  );
}
