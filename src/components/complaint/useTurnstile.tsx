"use client";

import { useRef, useState, type ReactNode } from "react";
import { Turnstile, type TurnstileInstance } from "@marsidev/react-turnstile";

// Cloudflare Turnstile for votes and "mark as fixed". The site key is public; the secret
// key is only used on the server. Same modes as the report form.
const TURNSTILE_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "";
export const CAPTCHA_MODE: "turnstile" | "dev-bypass" | "blocked" = TURNSTILE_SITE_KEY
  ? "turnstile"
  : process.env.NODE_ENV === "production"
    ? "blocked"
    : "dev-bypass";

export interface TurnstileGate {
  /** Put this somewhere in the component. It is invisible unless Cloudflare needs a challenge. */
  widget: ReactNode;
  mode: typeof CAPTCHA_MODE;
  /** True when an action may be sent now (token present, or local dev without keys). */
  ready: boolean;
  /** True when the widget could not load. */
  failed: boolean;
  /** Returns the token for ONE request and asks Cloudflare for a fresh one (a token works only once). */
  consume: () => string | undefined;
}

export function useTurnstile(): TurnstileGate {
  const instance = useRef<TurnstileInstance>(null);
  const tokenRef = useRef<string | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  const update = (value: string | null) => {
    tokenRef.current = value;
    setToken(value);
  };

  const widget =
    CAPTCHA_MODE === "turnstile" ? (
      <Turnstile
        ref={instance}
        siteKey={TURNSTILE_SITE_KEY}
        options={{ theme: "dark", language: "auto", appearance: "interaction-only", size: "flexible" }}
        onSuccess={(value) => {
          update(value);
          setFailed(false);
        }}
        onExpire={() => update(null)}
        onError={() => {
          update(null);
          setFailed(true);
        }}
      />
    ) : null;

  const consume = () => {
    const used = tokenRef.current ?? undefined;
    update(null);
    instance.current?.reset();
    return used;
  };

  return {
    widget,
    mode: CAPTCHA_MODE,
    ready: CAPTCHA_MODE === "dev-bypass" || (CAPTCHA_MODE === "turnstile" && token !== null),
    failed,
    consume,
  };
}
