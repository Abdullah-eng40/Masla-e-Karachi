#!/usr/bin/env node
// Prints a NEW access token for one authority, and the SQL that stores its hash.
// The token is shown once, here. Only its SHA-256 hash goes into the database.
//   node scripts/create-officer.mjs <authority-slug> "<label>" [days]
//   e.g. node scripts/create-officer.mjs kmc "KMC zone office 3"        (expires in 90 days)
//        node scripts/create-officer.mjs kmc "KMC zone office 3" 180    (expires in 180 days)
//        node scripts/create-officer.mjs kmc "KMC zone office 3" 0      (never expires)
// days = whole number 0-365 (default 90, 0 = never). Needs migration 0015 (expires_at column).
// To switch a token off later, run in the SQL editor:
//   update public.officer_credentials set is_active = false, revoked_at = now() where label = '<label>';
// Rotation without downtime: create the NEW token first, hand it over, and only then revoke the old one.
import { createHash, randomBytes } from "node:crypto";
import { pathToFileURL } from "node:url";

export function generateToken() {
  return `mek_off_${randomBytes(32).toString("hex")}`;
}

// Must stay identical to hashOfficerToken() in src/lib/official-token.ts (a unit test checks this).
export function hashToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

export const DEFAULT_EXPIRY_DAYS = 90;

/** "90" -> 90. Anything that is not a whole number from 0 to 365 throws. undefined -> the default. */
export function parseDays(value) {
  if (value === undefined) return DEFAULT_EXPIRY_DAYS;
  const text = String(value).trim();
  if (!/^\d{1,3}$/.test(text) || Number(text) > 365) throw new Error("days must be a whole number from 0 to 365 (0 = never expires).");
  return Number(text);
}

// days is optional so old 3-argument callers keep working: leaving it out means "no expiry" (the old SQL).
export function buildInsertSql(slug, label, tokenHash, days) {
  if (!/^[a-z0-9-]+$/.test(slug)) throw new Error("The authority slug may only contain a-z, 0-9 and '-'.");
  if (!/^[A-Za-z0-9 .,&()_-]{1,80}$/.test(label)) {
    throw new Error("The label may only contain letters, digits, spaces and . , & ( ) _ - (max 80 characters).");
  }
  if (!/^[0-9a-f]{64}$/.test(tokenHash)) throw new Error("Bad token hash.");
  if (days !== undefined && (!Number.isInteger(days) || days < 0 || days > 365)) {
    throw new Error("days must be a whole number from 0 to 365 (0 = never expires).");
  }
  const withExpiry = days !== undefined && days > 0;
  return (
    `insert into public.officer_credentials (authority_id, label, token_hash${withExpiry ? ", expires_at" : ""})\n` +
    `select id, '${label}', '${tokenHash}'${withExpiry ? `, now() + interval '${days} days'` : ""} from public.authorities where slug = '${slug}';\n` +
    `-- If this says "INSERT 0 0" the authority slug does not exist.`
  );
}

function main() {
  const [slug, label, daysArg] = process.argv.slice(2);
  if (!slug || !label) {
    console.error('Usage: node scripts/create-officer.mjs <authority-slug> "<label>" [days]   (days: 0-365, default 90, 0 = never)');
    process.exit(1);
  }
  const days = parseDays(daysArg);
  const token = generateToken();
  const sql = buildInsertSql(slug, label, hashToken(token), days);
  console.log("\nAccess token (give it ONLY to this officer; it will not be shown again):\n");
  console.log(`  ${token}\n`);
  if (days > 0) {
    const date = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    console.log(`Expires: in ${days} days (about ${date}). After that the token is refused like a wrong one.\n`);
  } else {
    console.log("Expires: never (days = 0).\n");
  }
  console.log("Run this in the Supabase SQL editor (migration 0015 must have been run):\n");
  console.log(sql);
  console.log("\nRotating a token without downtime: 1) create the new token (this script), 2) hand it to the officer,");
  console.log("3) only then revoke the old one:");
  console.log("   update public.officer_credentials set is_active = false, revoked_at = now() where label = '<old label>';");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main();
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}
