import { NextRequest, NextResponse } from "next/server";
import { blockCrossSiteWrite } from "@/lib/csrf";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { getClientIp, hashIp } from "@/lib/tracking-code";
import { checkRateLimit } from "@/lib/rate-limit";
import { verifyTurnstile } from "@/lib/turnstile";

export const runtime = "nodejs";

const KINDS = ["general", "false_complaint", "takedown"] as const;
type Kind = (typeof KINDS)[number];

const MESSAGE_MIN = 10;
const MESSAGE_MAX = 1000;
const REF_MAX = 200;
const REPLY_MAX = 120;
const MAX_MESSAGES_PER_IP_PER_DAY = 5;

const UUID_REGEX = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

type ApiErrorCode =
  | "INVALID_INPUT"
  | "INVALID_KIND"
  | "INVALID_MESSAGE"
  | "COMPLAINT_REQUIRED"
  | "CAPTCHA_FAILED"
  | "CAPTCHA_UNAVAILABLE"
  | "RATE_LIMITED"
  | "SERVER_ERROR";

const NO_STORE = { "Cache-Control": "no-store" };
// Every JSON body of this API is tiny (the longest text is 1000 characters); anything bigger is abuse.
const MAX_BODY_BYTES = 16 * 1024;

type JsonBody = { ok: true; value: unknown } | { ok: false; tooLarge: boolean };

/** Reads a JSON body with a size limit that also works without a content-length header. Never throws. */
async function readJsonBody(request: NextRequest, maxBytes: number = MAX_BODY_BYTES): Promise<JsonBody> {
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(declared) && declared > maxBytes) return { ok: false, tooLarge: true };
  let text: string;
  try {
    text = await request.text();
  } catch {
    return { ok: false, tooLarge: false };
  }
  if (Buffer.byteLength(text) > maxBytes) return { ok: false, tooLarge: true };
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch {
    return { ok: false, tooLarge: false };
  }
}

function errorResponse(status: number, code: ApiErrorCode, error: string) {
  return NextResponse.json({ ok: false, error, code }, { status, headers: NO_STORE });
}

/**
 * Single-line text (reference, reply contact): every control character, including CR/LF and the
 * unicode line separators, becomes a space, so the value can never inject a line into a mail header or log.
 */
function cleanString(value: unknown, max: number): string {
  return typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, " ").trim().slice(0, max) : "";
}

/** The message may have several lines (LF only); all other control characters become spaces. */
function cleanMessage(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u2028\u2029]/g, " ")
    .trim()
    .slice(0, max);
}

/**
 * POST /api/contact - Page 14 (Contact / Abuse Report / FAQ).
 * One endpoint for three kinds of message: a general question, a
 * "this complaint is wrong/false" report, and a takedown request (e.g. from a
 * department). Body (JSON): { kind, message, complaintRef?, replyContact?, website?, turnstileToken }.
 * `website` is a honeypot: real people never see or fill it, bots do.
 * `turnstileToken` is the Cloudflare Turnstile token, checked on the server (fails closed).
 * No login, no name. Only a hash of the IP is stored, for spam control.
 */
export async function POST(request: NextRequest) {
  try {
    const crossSite = blockCrossSiteWrite(request);
    if (crossSite) return crossSite;
    const read = await readJsonBody(request);
    if (!read.ok && read.tooLarge) return errorResponse(413, "INVALID_INPUT", "Request is too large.");
    const body = (read.ok ? read.value : null) as Record<string, unknown> | null;
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return errorResponse(400, "INVALID_INPUT", "Invalid request.");
    }

    // Honeypot: pretend success so bots learn nothing, but store nothing.
    if (typeof body.website === "string" && body.website.trim() !== "") {
      return NextResponse.json({ ok: true }, { headers: NO_STORE });
    }

    const kind = cleanString(body.kind, 30);
    if (!(KINDS as readonly string[]).includes(kind)) {
      return errorResponse(400, "INVALID_KIND", "Invalid message type.");
    }

    const message = cleanMessage(body.message, MESSAGE_MAX + 1);
    if (message.length < MESSAGE_MIN || message.length > MESSAGE_MAX) {
      return errorResponse(
        400,
        "INVALID_MESSAGE",
        `Message must be between ${MESSAGE_MIN} and ${MESSAGE_MAX} characters.`
      );
    }

    const complaintRef = cleanString(body.complaintRef, REF_MAX);
    const replyContact = cleanString(body.replyContact, REPLY_MAX);

    if ((kind === "false_complaint" || kind === "takedown") && !complaintRef) {
      return errorResponse(400, "COMPLAINT_REQUIRED", "Please tell us which complaint this is about.");
    }

    const supabase = getSupabaseAdmin();
    const ip = getClientIp(request.headers);
    const ipHash = hashIp(ip);

    // Human check, before any database work. A Turnstile token works only once.
    const human = await verifyTurnstile(body.turnstileToken, ip);
    if (human === "failed") {
      return errorResponse(403, "CAPTCHA_FAILED", "Human verification failed. Please try again.");
    }
    if (human !== "ok") {
      return errorResponse(
        503,
        "CAPTCHA_UNAVAILABLE",
        "Human verification is not available right now. Please try again later."
      );
    }

    // Rate limit only AFTER validation, so a bad request never costs an allowance.
    const rateLimit = await checkRateLimit(supabase, {
      key: `contact:${ipHash}`,
      limit: MAX_MESSAGES_PER_IP_PER_DAY,
      windowMs: 24 * 60 * 60 * 1000,
    });
    if (!rateLimit.allowed) {
      return errorResponse(
        rateLimit.unavailable ? 503 : 429,
        rateLimit.unavailable ? "SERVER_ERROR" : "RATE_LIMITED",
        rateLimit.unavailable ? "Service temporarily unavailable." : "Too many messages today. Please try again tomorrow."
      );
    }

    // If a complaint link/id was given and it really exists, link it for the moderators.
    let complaintId: string | null = null;
    const uuidMatch = complaintRef.match(UUID_REGEX);
    if (uuidMatch) {
      const { data } = await supabase.from("complaints").select("id").eq("id", uuidMatch[0].toLowerCase()).maybeSingle();
      complaintId = data?.id ?? null;
    }

    const { error } = await supabase.from("contact_messages").insert({
      kind: kind as Kind,
      message,
      complaint_ref: complaintRef || null,
      complaint_id: complaintId,
      reply_contact: replyContact || null,
      ip_hash: ipHash,
    });
    if (error) {
      console.error("contact_messages insert failed:", error.message);
      return errorResponse(500, "SERVER_ERROR", "Could not send your message. Please try again.");
    }

    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch (err) {
    console.error("POST /api/contact failed:", err);
    return errorResponse(500, "SERVER_ERROR", "Something went wrong. Please try again.");
  }
}
