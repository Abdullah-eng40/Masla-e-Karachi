/**
 * Helper claim settings. Small pure functions, no database.
 *
 * A "claim" says: "this helper is working on this complaint". It does not change the complaint status.
 * - HELPER_CLAIM_DAYS: how many days a helper has to show proof (whole number, minimum 3, default 14).
 * - HELPER_MAX_ACTIVE_CLAIMS: how many claims one helper may have active at once (whole number, minimum 1, default 5).
 * A value that is empty, not a whole number or below the minimum falls back to the default
 * (same rule as the VOTE_* settings in src/lib/voting.ts).
 * The settings are read when called (not when the file loads), so a change in the environment is picked up.
 */

export const DEFAULT_HELPER_CLAIM_DAYS = 14;
export const MIN_HELPER_CLAIM_DAYS = 3;
export const DEFAULT_HELPER_MAX_ACTIVE_CLAIMS = 5;

const DAY_MS = 24 * 60 * 60 * 1000;

function readWholeNumber(name: string, minimum: number, fallback: number): number {
  const raw = (process.env[name] ?? "").trim();
  // Only plain whole numbers count: "7.5", "5 days" and "1e3" are mistakes, so they use the default.
  if (!/^\d+$/.test(raw)) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isSafeInteger(parsed) && parsed >= minimum ? parsed : fallback;
}

/** Days a helper has to show proof after claiming a complaint. */
export function helperClaimDays(): number {
  return readWholeNumber("HELPER_CLAIM_DAYS", MIN_HELPER_CLAIM_DAYS, DEFAULT_HELPER_CLAIM_DAYS);
}

/** Most active claims one helper may hold at the same time. */
export function helperMaxActiveClaims(): number {
  return readWholeNumber("HELPER_MAX_ACTIVE_CLAIMS", 1, DEFAULT_HELPER_MAX_ACTIVE_CLAIMS);
}

/** When a claim made at `from` runs out. */
export function claimExpiryDate(from: Date = new Date(), days: number = helperClaimDays()): Date {
  return new Date(from.getTime() + days * DAY_MS);
}
