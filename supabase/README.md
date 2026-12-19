# Supabase setup - EASIEST WAY: one file

Open `SETUP_ALL_IN_ONE.sql` (same folder), copy everything, paste into Supabase > SQL Editor > New query > Run.
It contains migrations 0001-0016, policies.sql and seed.sql in the right order and is safe to run twice (tested on PostgreSQL 16).
Then: put `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in `.env.local`, restart `npm run dev`,
create the admin (`node scripts/create-admin.mjs you@example.com admin`, run the SQL it prints) and open `/en/admin`.
Check: open `/api/health` - it must say `"database":"ok"`.

**Why every page is slow / "We cannot load this right now":** the site waits up to ~8 seconds per query when Supabase is
not answering (wrong URL/key, paused project, tables missing). Fix the keys / run the SQL and it becomes fast.

**Testing on a phone with `npm run dev`:** open `http://<your-pc-ip>:3000`. `next.config.ts` allows home-network IPs
(`allowedDevOrigins`), otherwise the page shows but the menu does nothing. Phone and PC must be on the same Wi-Fi.

---

# Supabase setup - run order

Run these in the Supabase dashboard's SQL Editor, **in this exact order**.
Every file is written to be safe to run more than once (idempotent), so if something fails
partway through, fix it and re-run the same file.

1. `migrations/0001_schema.sql` - creates the tables (authorities, complaints, status_updates,
   complaint_votes, rate_limit_hits) if they do not exist, plus the base indexes.
2. `migrations/0002_hardening.sql` - `published_at`, `was_overdue`, `verification_round`, `complaint_votes.round`,
   CHECK constraints on status / category / resolved_by, extra indexes, `updated_at` trigger, `ip_hash` nullable.
3. `migrations/0003_vote_rounds.sql` - votes are unique per (complaint, voter, vote group, **round**).
   Needs the current `/api/affected` code (it upserts on that exact key).
4. `migrations/0004_ranking_overdue.sql` - SQL functions `authority_ranking_stats` and `run_overdue_check`
   (service role only). Used by `/api/rankings` and the daily cron.
5. `migrations/0005_contact_messages.sql` - `contact_messages` (contact form, "this complaint is wrong" reports,
   takedown requests). RLS is enabled inside the file.
6. `migrations/0006_admin_moderation.sql` - `admin_users` (login, scrypt password hashes) and `admin_audit_log`.
   RLS is enabled inside the file. Create the first admin with `node scripts/create-admin.mjs you@example.com`
   and run the SQL it prints. Also set `ADMIN_SESSION_SECRET` (see `.env.example`).
7. `migrations/0007_published_at_trigger.sql` - fills `published_at` automatically when a complaint is published.
8. `migrations/0008_split_categories.sql` - electricity / gas / street_light instead of one combined category;
   converts old rows and updates the K-Electric and SSGC authorities.
9. `migrations/0009_authority_routes.sql` - `authority_routes` (town + category -> authority) with the default
   routes copied from `authorities.categories`. RLS is enabled inside the file.
10. `migrations/0010_officer_access.sql` - `officer_credentials` (one access token per authority, only its hash is
    stored), audit columns for officer actions, and `authorities.contact_locale` (language of alert e-mails).
    Create a token with `node scripts/create-officer.mjs <authority-slug> "<label>"` and run the SQL it prints.
11. `migrations/0011_duplicate_detection.sql` - nearby-complaint search for the report form, and a ranking that
    ignores merged duplicates.
12. `migrations/0012_helpers.sql` - helpers (solver credit): `helper_profiles`, `helper_credentials` (only the token hash is
    stored), `helper_claims` (one active claim per complaint), the column `complaints.solved_by_helper_id`, and the
    server-only SQL functions `helper_ranking_stats` and `expire_helper_claims`. RLS is enabled inside the file.
    No new complaint status is added. The helper ranking score is NOT in SQL (it lives in `src/lib/helper-ranking.ts`).
    Create a helper with `node scripts/create-helper.mjs <individual|ngo|party> "<name en>" "<name ur>"` and run the
    SQL it prints (the token is shown once; only its hash is stored). Claims end by themselves through the daily cron
    (`expire_helper_claims`), after `HELPER_CLAIM_DAYS` days.
13. `migrations/0013_photo_checks.sql` - three hints about uploaded photos for the moderators: `complaints.photo_hash`
    (8x8 fingerprint), `photo_gps_match` (photo GPS close to the pin: yes / no / unknown) and `photo_ai_flag`
    (the file says it was made by AI). The real GPS position is never stored. Not readable by anon / authenticated.
14. `migrations/0014_admin_sessions.sql` - `admin_users.sessions_valid_after` (default `epoch`). Logout sets it to now(), so an
    admin cookie issued before that moment is refused. **Run it BEFORE deploying the code**: the admin login selects this column,
    and without it admin login fails.
15. `migrations/0015_officer_token_expiry.sql` - `officer_credentials.expires_at` (null = never expires, old tokens keep working).
    **Run it BEFORE deploying the code**: the officer login selects this column. Create a token with an expiry using
    `node scripts/create-officer.mjs <authority-slug> "<label>" [days]` (default 90 days, 0 = never).
16. `migrations/0016_photo_hash_search.sql` - function `find_similar_photo_hashes(p_hash, p_max_distance, p_exclude)`: finds
    complaints whose photo fingerprint differs in at most N of 64 bits, in the database, over ALL complaints (the old check
    compared only the newest 2000 in Node). Server only (service_role). **Optional and safe to skip**: without it the server
    falls back to the old check, so a fix is never blocked. Needs PostgreSQL 14 or newer (`bit_count`; Supabase has it).
17. `policies.sql` - RLS on every table and both storage buckets: `complaint-media` (public) and
    `complaint-media-private` (private, sensitive media). Run it **after all migrations**; it is safe to run many times.
    - anon / authenticated may read **only the public columns of `authorities`** (`id, slug, name_en, name_ur,
      short_name, categories, created_at`). `contact_email` (the alert address) and `contact_locale` are NOT readable
      with the anon key. So `authorities?select=*` with the anon key is now refused; ask for the public columns instead.
    - The old policy `complaint_media_public_read` is **dropped**. A public bucket opens its files through the public URL
      without any policy; that policy only added the right to LIST every file, including photos of pending or rejected
      reports. The site never reads storage with the anon key.
    - Both buckets accept **only `image/jpeg` up to 4 MB** (4194304 bytes). The site always saves a new compressed JPEG and
      refuses videos, so nothing else is ever stored. Old video files already stored stay readable (the rule only
      restricts new uploads). If you already ran an older `policies.sql`, **run it again**.
    - Rollback of the listing change (only if photos stop opening in a real-Supabase test, which is not expected):
      ```sql
      create policy "complaint_media_public_read" on storage.objects
        for select to anon, authenticated using (bucket_id = 'complaint-media');
      ```
18. `seed.sql` (authorities + default routes) - **required**, also in production. It contains no demo data.
19. **Recommended index** (not a migration; paste it once in the SQL Editor, safe to repeat). Area pages filter on
    `area_name` (`area_name.eq.X or town_name.eq.X`), and only `town_name` had an index:
    ```sql
    create index if not exists complaints_area_name_idx on public.complaints (area_name);
    ```
    Every other column the site filters or sorts on (`status`, `created_at`, `authority_id`, `category`, `town_name`,
    `tracking_code_hash`, token hashes) is already indexed. Searching with `ilike '%text%'` cannot use a normal index;
    that is fine while the table is small. If it becomes slow, a `pg_trgm` index is the next step (not needed for launch).
    If you want it versioned like the others, ask for a `0017_area_name_index.sql` file with the same statement.

`seed-demo.sql` (48 fake complaints, 4 fake helpers, fake votes, fake timeline) is a separate file for a **development / test**
Supabase project only. **DEMO ONLY - NEVER RUN ON PRODUCTION.** Run `SETUP_ALL_IN_ONE.sql` first (it already contains `seed.sql`), then `seed-demo.sql`.

## RLS check with the anon key (do this before launch)

Copy the `anon` public key from Project Settings > API. Run from a terminal, not the browser:

```bash
for t in complaints status_updates complaint_votes rate_limit_hits contact_messages admin_users admin_audit_log officer_credentials helper_profiles helper_credentials helper_claims; do
  echo "== $t"
  curl -s "https://YOUR_PROJECT.supabase.co/rest/v1/$t?select=*" \
    -H "apikey: YOUR_ANON_KEY" -H "Authorization: Bearer YOUR_ANON_KEY"
  echo
done
```

Expected for every table above: `[]` or a permission error, **never** rows. `authorities` is public, but only its
public columns:

```bash
# should return rows (names, slugs):
curl -s "https://YOUR_PROJECT.supabase.co/rest/v1/authorities?select=slug,name_en,short_name" \
  -H "apikey: YOUR_ANON_KEY" -H "Authorization: Bearer YOUR_ANON_KEY"
# must be a permission error, never an address (contact_email is private):
curl -s "https://YOUR_PROJECT.supabase.co/rest/v1/authorities?select=contact_email" \
  -H "apikey: YOUR_ANON_KEY" -H "Authorization: Bearer YOUR_ANON_KEY"
```

Also check that the photo hints of migration 0013 cannot be read with the anon key. Expected: `[]` or a permission
error, never a `photo_hash` value:

```bash
curl -s "https://YOUR_PROJECT.supabase.co/rest/v1/complaints?select=photo_hash,photo_gps_match,photo_ai_flag" \
  -H "apikey: YOUR_ANON_KEY" -H "Authorization: Bearer YOUR_ANON_KEY"
```

Also confirm the private bucket is really private. Open a sensitive file's URL
`https://YOUR_PROJECT.supabase.co/storage/v1/object/public/complaint-media-private/<path>` - it must NOT open
(a 400/404 error is the correct result).

And confirm nobody can LIST the public bucket with the anon key. Expected: `[]` or a permission error, never file names:

```bash
curl -s -X POST "https://YOUR_PROJECT.supabase.co/storage/v1/object/list/complaint-media" \
  -H "apikey: YOUR_ANON_KEY" -H "Authorization: Bearer YOUR_ANON_KEY" \
  -H "Content-Type: application/json" -d '{"prefix":"","limit":5}'
```

`docs/REAL_SUPABASE_TEST_CHECKLIST.md`, section 17, has the same proofs as SQL you can paste into the SQL Editor.

## Delete the demo data (if `seed-demo.sql` was ever run on the live project)

Demo rows are tagged with `seed-` in `tracking_code_hash`. Run in the SQL Editor:

```sql
delete from public.complaints where tracking_code_hash like 'seed-%';
```

Then check, the result must be `0`:

```sql
select count(*) from public.complaints where tracking_code_hash like 'seed-%';
```

`status_updates` and `complaint_votes` of those complaints are deleted automatically (`on delete cascade`).

## Backups, recovery and the free plan

Check the current rules on the Supabase pricing page; they change.

- **Free plan:** the project is **paused after about a week without activity** (the likely cause of the
  "timed out after 5000ms" errors). Restore it from the dashboard ("Restore project", 1-2 minutes). There are no
  backups you can rely on. **For the live site use a paid plan.** Until then an uptime monitor on `/api/health`
  keeps the project awake and alerts you when the database stops answering.
- **Paid plans:** daily backups (kept for a few days); point-in-time recovery is a paid add-on. Restore from
  Dashboard > Database > Backups.
- **Photos are not in the database backup.** Files in Storage (`complaint-media`, `complaint-media-private`) need their
  own copy. Simple way: from time to time download the two buckets (Dashboard > Storage, or the Supabase CLI) to a
  private folder. Keep sensitive photos (private bucket) only in a place you control.
- **Restore test (do it once before launch):** restore a backup into a **new, separate** project, run
  `docs/REAL_SUPABASE_TEST_CHECKLIST.md` section 17 there, then delete that project. A backup that was never restored
  is only a hope.
- **Region:** pick the region closest to Karachi (usually Mumbai, otherwise Singapore). It cannot be changed later;
  a different region means a new project and a data move. A far region makes every query slower, which is what the
  5-second timeout then notices.
- **Limits to watch:** database size, storage size and bandwidth of your plan. Photos are the part that grows, and
  nothing deletes reports or photos automatically yet (only rate-limit rows and unused helper after-photos are cleaned up).

## Notes

- `complaints.ip_hash` stays in the table only for old data. New reports never write it; the IP hash lives
  only in `rate_limit_hits`.
- A new status or category id needs a new migration that extends `complaints_status_check` /
  `complaints_category_check` first.
- Categories are `electricity`, `gas` and `street_light` (migration 0008). K-Electric gets electricity and
  street light, the seeded `ssgc` authority gets gas. Old rows with `electricity_gas_light` were converted to
  `electricity` by that migration; the DB no longer accepts the old id.
- Which authority gets a complaint comes from `authority_routes` (see the comment at the top of
  `0009_authority_routes.sql` for how to add a town-specific route). `authorities.categories` is only the
  last fallback and the source of the default routes.
- Deployment steps (env vars, Resend, Turnstile): `docs/DEPLOYMENT.md`.
