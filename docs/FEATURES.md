# Features in detail

Operational notes for moderators, officers and helpers. Back to the [README](../README.md).

## Moderation (admin panel)

New reports start as `pending_review` and are NOT public. Moderators approve, reject or merge them as duplicates
at `/en/admin` (or `/ur/admin`).

1. Set `ADMIN_SESSION_SECRET` (at least 32 characters) in `.env.local`.
2. Run `node scripts/create-admin.mjs you@example.com admin`, then paste the SQL it prints into the Supabase SQL editor.
3. Sign in at `/en/admin`. Every decision is written to `admin_audit_log`.

Media of sensitive complaints is in the private bucket `complaint-media-private`. Moderators open it through the
admin panel (a 60-second signed link, each view is logged).

## Officers

Each authority gets its own access token (only a hash is stored). An officer sees and updates only that authority's
complaints at `/en/official`, and every action is written to `admin_audit_log`.

1. Run `supabase/migrations/0010_officer_access.sql`.
2. Run `node scripts/create-officer.mjs kmc "KMC zone 3"` and paste the SQL it prints. Give the token only to that officer.
3. `OFFICIAL_ACCESS_TOKEN` is a dev-only shared token and is ignored in production.

Personal officer accounts (e-mail and password) and token expiry are not built yet.

## Helpers (solver credit)

A helper is a verified person or NGO who fixes a complaint and gets public credit. Helpers do not register
themselves: an admin creates them. There is **no new complaint status**; the credit lives in
`complaints.solved_by_helper_id` and is shown only when the complaint is `resolved_community`.

1. Run `supabase/migrations/0012_helpers.sql` (tables `helper_profiles`, `helper_credentials`, `helper_claims`).
2. Run `node scripts/create-helper.mjs ngo "Green Karachi Trust" "گرین کراچی ٹرسٹ"` and paste the SQL it prints.
   Give the printed token (`mek_help_...`) only to that helper. It is shown once; only its SHA-256 hash is stored.
   A helper made with the script is verified straight away.
3. The helper sends the token in the `x-helper-token` header. Claim: `POST /api/helper/claims` with `{ complaintId }`.
   Withdraw: `POST /api/helper/claims/[id]/withdraw`. Fix: `PATCH /api/complaints/[id]` with
   `{ action: "citizen_mark_fixed", afterPhotoPath }` (a helper needs no captcha; a wrong token is 401).
4. Rules: one active claim per complaint; sensitive complaints can never be claimed or credited; claiming does not
   change the complaint status; a claim ends by itself after `HELPER_CLAIM_DAYS` (the daily cron runs
   `expire_helper_claims`); while a helper's claim runs, an anonymous "fixed" claim is refused (409).
5. Credit: the fix goes to the normal vote. 10 yes votes (`VOTE_CITIZEN_FIX_YES_THRESHOLD`) make it
   `resolved_community` and the helper's name appears. 5 no votes (`VOTE_NO_THRESHOLD`) set it back to `published`,
   remove the name and delete the after photo. If the department resolves it meanwhile, the department gets the credit.
6. Public pages: `/helpers` (ranking), `/helpers/<slug>` (profile), `/success-stories`. The ranking score is
   `solved - 5 x rejected` and lives only in `src/lib/helper-ranking.ts`. The authority ranking is unchanged.
7. A helper with fewer than 3 settled fixes gets a small "new" mark, and each of their first fixes puts a line in the
   moderators' inbox (admin panel, messages). To stop a helper after fraud, run in the SQL editor:
   `update public.helper_profiles set is_active = false where slug = '<slug>';`

| Variable | Default | Meaning |
|---|---|---|
| `HELPER_CLAIM_DAYS` | 14 (minimum 3) | days a helper has to show proof after claiming |
| `HELPER_MAX_ACTIVE_CLAIMS` | 5 | claims one helper may have active at the same time |
| `HELPER_ALLOW_PARTY` | false | the script refuses `party` helpers unless this is `true` (the site is non-political) |

## Photo checks

Migration `0013_photo_checks.sql` adds three hints for moderators: a photo fingerprint (`photo_hash`), whether the
photo's GPS was close to the pin (`photo_gps_match`: yes / no / unknown) and whether the file says it was made by
AI (`photo_ai_flag`). They are only hints: a photo is never refused because of them, the real GPS is never stored,
and the raw fingerprint never leaves the server. The admin queue shows them as warnings on the report. Moderators
also get a line in their inbox when an after photo looks like another complaint's photo. Citizens can press
"This photo looks wrong" on a complaint; that report goes to the moderators' inbox.
