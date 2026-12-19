/**
 * Demo (showcase) mode: the site runs WITHOUT Supabase on built-in FAKE sample data (read-only).
 *
 * It is on when:
 *  - NEXT_PUBLIC_DEMO_MODE=true and Supabase is not configured (works for `next start` and for a hosted showcase), or
 *  - `npm run dev` is used while Supabase is not configured (so a fresh clone shows a filled site at once).
 * It is NEVER on when Supabase is configured, and never automatic in production builds or in tests.
 * NEXT_PUBLIC_DEMO_MODE=false switches it off completely.
 */
export function isDemoMode(): boolean {
  const flag = process.env.NEXT_PUBLIC_DEMO_MODE;
  if (flag === "false") return false;
  const configured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
  if (configured) return false;
  if (flag === "true") return true;
  return process.env.NODE_ENV === "development";
}
