import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { safeEqual } from "@/lib/secure-compare";
import { purgeOldHits } from "@/lib/rate-limit";
import { cleanupOrphanAfterPhotos } from "@/lib/media-cleanup";

export const runtime = "nodejs";
// Never cached, never pre-rendered: every call must really run (or be refused).
export const dynamic = "force-dynamic";
// Explicit time limit (valid on every Vercel plan); the work below is also bounded so it stays far under it.
export const maxDuration = 60;

/** Every answer of this route (also 401 / 500) is for the cron caller only and must never be cached. */
const NO_STORE = { "Cache-Control": "no-store" } as const;

// Bounds for one run (a long outage can make thousands of complaints overdue at once).
const STATUS_INSERT_CHUNK = 200; // rows per insert into status_updates
const MAX_LINKS_PER_EMAIL = 50; // complaint links listed in one alert e-mail, the rest is only counted
const EMAIL_TIMEOUT_MS = 8000; // one call to Resend
const EMAIL_PHASE_BUDGET_MS = 30_000; // all alert e-mails together; authorities not reached count as skipped

const OVERDUE_AFTER_DAYS = 7; // days without a resolution before a complaint is flagged overdue

type Supabase = ReturnType<typeof getSupabaseAdmin>;

interface OverdueChange {
  complaint_id: string;
  authority_id: string | null;
  kind: "overdue" | "cleared";
}

interface AuthorityContact {
  id: string;
  name_en: string;
  name_ur?: string | null;
  short_name: string;
  contact_email: string | null;
  /** "en" or "ur": language of the alert e-mail (migration 0010). Missing = English. */
  contact_locale?: string | null;
}

const DEFAULT_ALERT_LOCALE = "en";

function unauthorized() {
  return NextResponse.json({ ok: false, error: "Unauthorized.", code: "UNAUTHORIZED" }, { status: 401, headers: NO_STORE });
}

/**
 * The cron may only run when CRON_SECRET is configured AND the request carries
 * it (Vercel Cron sends "Authorization: Bearer <CRON_SECRET>"). If the env var
 * is missing the endpoint refuses to run for everybody.
 */
function isAuthorized(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    console.error("[overdue-cron] CRON_SECRET is not set - refusing to run.");
    return false;
  }
  const header = request.headers.get("authorization") ?? "";
  if (!header.startsWith("Bearer ")) return false;
  return safeEqual(header.slice("Bearer ".length), secret);
}

/** One line of plain text: control characters (CR/LF too) and line separators become spaces. */
function oneLine(value: string): string {
  return value.replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, " ").replace(/\s+/g, " ").trim().slice(0, 200);
}

/** The e-mail text in the authority's language. */
function buildAlertEmail(locale: "en" | "ur", name: string, count: number, links: string) {
  if (locale === "ur") {
    return {
      subject: `${name}: ${count} شکایات مقررہ مدت سے تاخیر کا شکار ہیں`,
      text: `${name} کو دی گئی ${count} شکایات ${OVERDUE_AFTER_DAYS} دن کی مدت میں حل نہیں ہوئیں:\n\n${links}\n`,
    };
  }
  return {
    subject: `${count} complaint(s) for ${name} are now overdue`,
    text: `${count} complaint(s) assigned to ${name} passed the ${OVERDUE_AFTER_DAYS}-day resolution window without being resolved:\n\n${links}\n`,
  };
}

/** What Resend says went wrong, as one short line for the log. */
async function describeResendFailure(res: Response): Promise<string> {
  const body = await res.text().catch(() => "");
  try {
    const parsed = JSON.parse(body) as { message?: string; name?: string };
    if (parsed.message) return `${res.status} ${parsed.name ? `${parsed.name}: ` : ""}${parsed.message}`;
  } catch {
    // not JSON: fall through to the raw text
  }
  return `${res.status} ${body.slice(0, 200)}`.trim();
}

/** One email per authority: its own contact_email, else OVERDUE_ALERT_EMAIL. Never throws. */
async function sendOverdueEmails(
  supabase: Supabase,
  newlyOverdue: OverdueChange[]
): Promise<{ sent: number; skipped: number }> {
  const apiKey = process.env.RESEND_API_KEY;
  const fallbackTo = process.env.OVERDUE_ALERT_EMAIL || null;
  const from = process.env.EMAIL_FROM?.trim() || null;
  if (!apiKey) {
    console.log(`[overdue-cron] ${newlyOverdue.length} newly overdue - no email sent (RESEND_API_KEY not set).`);
    return { sent: 0, skipped: newlyOverdue.length };
  }
  if (!from) {
    // The sender must be an address on a domain verified in Resend, so there is no safe default.
    console.error(
      `[overdue-cron] ${newlyOverdue.length} newly overdue - no email sent: EMAIL_FROM is not set ` +
        `(use an address on a domain verified in Resend, e.g. "Masla-e-Karachi <alerts@your-domain>").`
    );
    return { sent: 0, skipped: newlyOverdue.length };
  }

  const byAuthority = new Map<string, string[]>();
  for (const row of newlyOverdue) {
    const key = row.authority_id ?? "none";
    byAuthority.set(key, [...(byAuthority.get(key) ?? []), row.complaint_id]);
  }

  const contacts = new Map<string, AuthorityContact>();
  try {
    const ids = [...byAuthority.keys()].filter((k) => k !== "none");
    if (ids.length > 0) {
      const { data, error } = await supabase.from("authorities").select("*").in("id", ids);
      if (error) console.error("[overdue-cron] could not load authority contacts:", error.message);
      for (const a of (data ?? []) as AuthorityContact[]) contacts.set(a.id, a);
    }
  } catch (err) {
    console.error("[overdue-cron] could not load authority contacts:", err);
  }

  const site = (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/$/, "");
  let sent = 0;
  let skipped = 0;
  const phaseStart = Date.now();

  for (const [authorityId, complaintIds] of byAuthority) {
    if (Date.now() - phaseStart > EMAIL_PHASE_BUDGET_MS) {
      // Out of time for this run. The complaints are already flagged, so this e-mail is not retried tomorrow.
      skipped += complaintIds.length;
      console.error(`[overdue-cron] e-mail time budget used up: authority ${authorityId} not notified.`);
      continue;
    }
    const authority = contacts.get(authorityId);
    const to = authority?.contact_email || fallbackTo;
    if (!to) {
      skipped += complaintIds.length;
      console.error(`[overdue-cron] no e-mail address for authority ${authorityId} and OVERDUE_ALERT_EMAIL is not set.`);
      continue;
    }

    const locale: "en" | "ur" = (authority?.contact_locale ?? DEFAULT_ALERT_LOCALE) === "ur" ? "ur" : "en";
    const name = oneLine((locale === "ur" ? authority?.name_ur : authority?.name_en) ?? authority?.name_en ?? "Unassigned") || "Unassigned";
    const shown = complaintIds.slice(0, MAX_LINKS_PER_EMAIL);
    const linkLines = shown.map((id) => (site ? `${site}/${locale}/complaint/${id}` : id));
    const hidden = complaintIds.length - shown.length;
    if (hidden > 0) linkLines.push(locale === "ur" ? `... اور ${hidden} مزید` : `... and ${hidden} more`);
    const { subject, text } = buildAlertEmail(locale, name, complaintIds.length, linkLines.join("\n"));
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from, to: [to], subject, text }),
        signal: AbortSignal.timeout(EMAIL_TIMEOUT_MS), // a hanging mail service must not hang the whole job
      });
      if (res.ok) sent += 1;
      else {
        skipped += complaintIds.length;
        console.error(`[overdue-cron] Resend refused the e-mail for authority ${authorityId}: ${await describeResendFailure(res)}`);
      }
    } catch (err) {
      skipped += complaintIds.length;
      console.error("[overdue-cron] failed to send alert email:", err instanceof Error ? err.message : err);
    }
  }

  return { sent, skipped };
}

/**
 * Helper claims whose time is up become "expired" (SQL function expire_helper_claims, migration 0012) and
 * the complaint gets a note in its timeline. Its own try/catch: a problem here must NEVER make the
 * overdue check fail, and the overdue check never touches the claims. Returns how many claims expired.
 */
async function expireHelperClaims(supabase: Supabase): Promise<number> {
  try {
    const { data, error } = await supabase.rpc("expire_helper_claims");
    if (error) throw error;
    const expired = (data ?? []) as { complaint_id: string }[];
    if (expired.length > 0) {
      const { error: logError } = await supabase.from("status_updates").insert(
        expired.map((c) => ({
          complaint_id: c.complaint_id,
          status: "helper_claim_expired",
          note: "A helper's claim on this complaint ran out without proof. Anyone can work on it again.",
        }))
      );
      if (logError) console.error("[overdue-cron] helper claim notes failed:", logError.message);
    }
    return expired.length;
  } catch (err) {
    console.error("[overdue-cron] expire_helper_claims failed:", err instanceof Error ? err.message : err);
    return 0;
  }
}

/**
 * GET /api/cron/overdue - nightly job: 7 days without a
 * resolution -> red "Overdue" flag + an email to the authority.
 * The counting is done by the SQL function run_overdue_check (migration 0004):
 * days count from published_at (reopened ones from the moment they were
 * reopened), was_overdue stays true forever, and is_overdue is cleared again
 * when the problem gets resolved.
 */
export async function GET(request: NextRequest) {
  if (!isAuthorized(request)) return unauthorized();

  try {
    const supabase = getSupabaseAdmin();

    const { data, error } = await supabase.rpc("run_overdue_check", { p_days: OVERDUE_AFTER_DAYS });
    if (error) throw error;

    const changes = (data ?? []) as OverdueChange[];
    const newlyOverdue = changes.filter((c) => c.kind === "overdue");
    const cleared = changes.filter((c) => c.kind === "cleared");

    // Written in chunks: after a long outage thousands of rows can arrive at once.
    for (let i = 0; i < newlyOverdue.length; i += STATUS_INSERT_CHUNK) {
      const { error: logError } = await supabase.from("status_updates").insert(
        newlyOverdue.slice(i, i + STATUS_INSERT_CHUNK).map((c) => ({
          complaint_id: c.complaint_id,
          status: "overdue",
          note: `No action within ${OVERDUE_AFTER_DAYS} days.`,
        }))
      );
      if (logError) console.error("[overdue-cron] status_updates insert failed:", logError.message);
    }

    const claimsExpired = await expireHelperClaims(supabase);

    const email = newlyOverdue.length > 0 ? await sendOverdueEmails(supabase, newlyOverdue) : { sent: 0, skipped: 0 };

    // Housekeeping. Both helpers never throw, so a failure here cannot fail the overdue check.
    const photos = await cleanupOrphanAfterPhotos(supabase);
    const purgedRateLimitRows = await purgeOldHits(supabase);

    return NextResponse.json(
      {
        ok: true,
        newlyOverdue: newlyOverdue.length,
        cleared: cleared.length,
        claimsExpired,
        emailsSent: email.sent,
        emailsSkipped: email.skipped,
        orphanPhotosDeleted: photos.deleted,
        rateLimitRowsPurged: purgedRateLimitRows,
      },
      { headers: NO_STORE }
    );
  } catch (err) {
    // Message only: the whole error object of a failed database / network call can carry request details.
    console.error("GET /api/cron/overdue failed:", err instanceof Error ? err.message : "unknown error");
    return NextResponse.json({ ok: false, error: "Cron job failed.", code: "SERVER_ERROR" }, { status: 500, headers: NO_STORE });
  }
}
