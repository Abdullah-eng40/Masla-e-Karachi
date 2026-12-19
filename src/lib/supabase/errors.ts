/**
 * Thrown by getSupabaseAdmin() when the Supabase env keys are missing.
 * Kept in its own file (not server.ts) so API routes can check for it without
 * importing the service-role client. The message still starts with
 * "Supabase is not configured" because src/app/_lib/data.ts checks that text.
 */
export class SupabaseNotConfiguredError extends Error {
  constructor() {
    super(
      "Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local."
    );
    this.name = "SupabaseNotConfiguredError";
  }
}

export function isSupabaseNotConfigured(err: unknown): boolean {
  return (
    err instanceof SupabaseNotConfiguredError ||
    (err instanceof Error && err.message.startsWith("Supabase is not configured"))
  );
}

/** Body for the HTTP 503 answer. `code` is an existing i18n error key (errors.NOT_CONFIGURED). */
export const SERVICE_UNAVAILABLE_BODY = {
  ok: false,
  error: "service_unavailable",
  message: "The service is not ready yet. Please try again later.",
  code: "NOT_CONFIGURED",
} as const;
