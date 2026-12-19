#!/usr/bin/env node
// Creates a NEW helper (solver credit) and prints its access token, plus the SQL that stores the helper and
// the token's hash. The token is shown once, here. Only its SHA-256 hash goes into the database.
// This script never touches the database itself: you run the printed SQL in the Supabase SQL editor.
//   node scripts/create-helper.mjs <type> "<name en>" "<name ur>"
//   e.g. node scripts/create-helper.mjs ngo "Green Karachi Trust" "گرین کراچی ٹرسٹ"
//   <type> is individual, ngo or party. "party" is refused unless HELPER_ALLOW_PARTY=true is set when you run it:
//   HELPER_ALLOW_PARTY=true node scripts/create-helper.mjs party "..." "..."
// A helper made with this script is verified straight away (the admin who runs it is the one who verified them).
// To switch the token off later, run in the SQL editor (use the label printed below, it is the helper's slug):
//   update public.helper_credentials set is_active = false, revoked_at = now() where label = '<label>';
// To stop a helper completely (for example after fraud):
//   update public.helper_profiles set is_active = false where slug = '<slug>';
import { createHash, randomBytes } from "node:crypto";
import { pathToFileURL } from "node:url";

export const HELPER_TYPES = ["individual", "ngo", "party"];

export function generateToken() {
  return `mek_help_${randomBytes(32).toString("hex")}`;
}

// Must stay identical to hashHelperToken() in src/lib/helper-token.ts (a unit test checks this).
export function hashToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

// Must stay the same rule as helperTypeAllowed() in src/lib/helper-token.ts.
export function typeAllowed(type, env = /** @type {Record<string, string | undefined>} */ (process.env)) {
  if (type === "individual" || type === "ngo") return true;
  if (type === "party") return env.HELPER_ALLOW_PARTY === "true";
  return false;
}

// Public URL part (/helpers/<slug>), made from the English name. The database only accepts a-z, 0-9 and '-'.
export function makeSlug(nameEn) {
  const slug = String(nameEn)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
  if (!slug) throw new Error("The English name needs at least one letter or digit (a-z, 0-9) to make the slug.");
  return slug;
}

const NAME_PATTERN = /^[\p{L}\p{M}\p{N} .,&()_'-]{1,80}$/u;

function checkName(value, which) {
  if (typeof value !== "string" || value.trim() !== value || !NAME_PATTERN.test(value)) {
    throw new Error(
      `The ${which} name may only contain letters, digits, spaces and . , & ( ) _ ' - (1 to 80 characters, no spaces at the start or end).`
    );
  }
  return value;
}

const sqlText = (value) => `'${value.replace(/'/g, "''")}'`;

// One statement: the helper and its credential are created together or not at all.
export function buildInsertSql(
  { type, nameEn, nameUr, slug, label, tokenHash },
  env = /** @type {Record<string, string | undefined>} */ (process.env)
) {
  if (!HELPER_TYPES.includes(type)) throw new Error(`The type must be one of: ${HELPER_TYPES.join(", ")}.`);
  if (!typeAllowed(type, env)) {
    throw new Error('The type "party" is not allowed. Set HELPER_ALLOW_PARTY=true only after the team decides.');
  }
  checkName(nameEn, "English");
  checkName(nameUr, "Urdu");
  if (!/^[a-z0-9-]+$/.test(slug)) throw new Error("The slug may only contain a-z, 0-9 and '-'.");
  if (!/^[A-Za-z0-9 .,&()_-]{1,80}$/.test(label)) throw new Error("Bad label.");
  if (!/^[0-9a-f]{64}$/.test(tokenHash)) throw new Error("Bad token hash.");
  return (
    `with new_helper as (\n` +
    `  insert into public.helper_profiles (slug, name_en, name_ur, helper_type, is_verified, is_active)\n` +
    `  values (${sqlText(slug)}, ${sqlText(nameEn)}, ${sqlText(nameUr)}, ${sqlText(type)}, true, true)\n` +
    `  returning id\n` +
    `)\n` +
    `insert into public.helper_credentials (helper_id, label, token_hash)\n` +
    `select id, ${sqlText(label)}, ${sqlText(tokenHash)} from new_helper;\n` +
    `-- If this says "duplicate key ... helper_profiles_slug_key" a helper with this slug already exists: nothing was saved.\n` +
    `-- To switch this token off later:\n` +
    `--   update public.helper_credentials set is_active = false, revoked_at = now() where label = '${label}';\n` +
    `-- To stop this helper completely:\n` +
    `--   update public.helper_profiles set is_active = false where slug = '${slug}';`
  );
}

function main() {
  const [type, nameEn, nameUr] = process.argv.slice(2);
  if (!type || !nameEn || !nameUr) {
    console.error('Usage: node scripts/create-helper.mjs <individual|ngo|party> "<name en>" "<name ur>"');
    process.exit(1);
  }
  const slug = makeSlug(nameEn);
  const token = generateToken();
  const sql = buildInsertSql({ type, nameEn, nameUr, slug, label: slug, tokenHash: hashToken(token) });
  console.log("\nAccess token (give it ONLY to this helper; it will not be shown again):\n");
  console.log(`  ${token}\n`);
  console.log(`Helper: ${nameEn} (${type}), public page: /helpers/${slug}\n`);
  console.log("Run this in the Supabase SQL editor:\n");
  console.log(sql);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main();
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}
