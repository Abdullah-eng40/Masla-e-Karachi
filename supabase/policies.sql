-- =============================================================================
-- Masla-e-Karachi - Row Level Security + Storage policies
-- Run AFTER all migrations (0001 to 0016, see supabase/README.md). It also works on a database that
-- has only some of them: every later table is handled with `if exists`.
-- Safe to run many times.
--
-- Security model:
--   * The website talks to Supabase ONLY from server code (src/app/api/** and
--     src/app/_lib/data.ts) with the SERVICE ROLE key, which bypasses RLS.
--   * Nobody using the public anon key / a browser should touch the data
--     tables directly - complaints holds tracking_code_hash and ip_hash, which
--     must never leak, and sensitive complaints hide their exact location.
--   * So: RLS ON everywhere, and the only thing anon may read is `authorities`
--     (public reference data), and only its public COLUMNS: `contact_email` (the address the
--     overdue alerts are sent to) is never readable with the anon key.
-- =============================================================================

-- 1) Turn RLS on for every table ----------------------------------------------
alter table public.authorities      enable row level security;
alter table public.complaints       enable row level security;
alter table public.status_updates   enable row level security;
alter table public.complaint_votes  enable row level security;
alter table public.rate_limit_hits  enable row level security;
-- Helpers (migration 0012). `if exists` so this file still runs on a database that has not got 0012 yet.
alter table if exists public.helper_profiles    enable row level security;
alter table if exists public.helper_credentials enable row level security;
alter table if exists public.helper_claims      enable row level security;

-- The tables of later migrations already enable RLS themselves; repeated here so one run of this file is enough proof.
alter table if exists public.contact_messages    enable row level security;
alter table if exists public.admin_users         enable row level security;
alter table if exists public.admin_audit_log     enable row level security;
alter table if exists public.authority_routes    enable row level security;
alter table if exists public.officer_credentials enable row level security;

-- 2) Belt and braces: remove table privileges from browser roles ---------------
revoke all on public.complaints      from anon, authenticated;
revoke all on public.status_updates  from anon, authenticated;
revoke all on public.complaint_votes from anon, authenticated;
revoke all on public.rate_limit_hits from anon, authenticated;
revoke all on public.authorities     from anon, authenticated;
-- authorities: column-level grant. Everything is public EXCEPT contact_email (an authority's alert address)
-- and the internal contact_locale. A request for `select=*` or for contact_email with the anon key is refused.
grant select (id, slug, name_en, name_ur, short_name, categories, created_at)
  on public.authorities to anon, authenticated;
do $$
begin
  if to_regclass('public.contact_messages') is not null then
    revoke all on public.contact_messages    from anon, authenticated;
  end if;
  if to_regclass('public.admin_users') is not null then
    revoke all on public.admin_users         from anon, authenticated;
  end if;
  if to_regclass('public.admin_audit_log') is not null then
    revoke all on public.admin_audit_log     from anon, authenticated;
  end if;
  if to_regclass('public.authority_routes') is not null then
    revoke all on public.authority_routes    from anon, authenticated;
  end if;
  if to_regclass('public.officer_credentials') is not null then
    revoke all on public.officer_credentials from anon, authenticated;
  end if;
  if to_regclass('public.helper_profiles') is not null then
    revoke all on public.helper_profiles    from anon, authenticated;
    revoke all on public.helper_credentials from anon, authenticated;
    revoke all on public.helper_claims      from anon, authenticated;
  end if;
end $$;

-- 3) Policies ------------------------------------------------------------------
-- authorities: the ROWS are readable by everyone (names, categories); the COLUMNS are limited by the grant above.
-- Writes: service role only.
drop policy if exists "authorities_public_read" on public.authorities;
create policy "authorities_public_read"
  on public.authorities for select
  to anon, authenticated
  using (true);

-- The other four tables get NO policy for anon/authenticated. With RLS enabled
-- and no policy, every browser request is denied. The service role bypasses RLS,
-- so the API routes keep working. (Explicit and documented on purpose.)
comment on table public.complaints      is 'RLS on, no anon/authenticated policy: server (service role) access only.';
comment on table public.status_updates  is 'RLS on, no anon/authenticated policy: server (service role) access only.';
comment on table public.complaint_votes is 'RLS on, no anon/authenticated policy: server (service role) access only.';
comment on table public.rate_limit_hits is 'RLS on, no anon/authenticated policy: server (service role) access only.';
-- helper_profiles, helper_credentials and helper_claims (migration 0012) are server-only the same way:
-- RLS on, no policy, no browser privileges (0012 sets this itself; the lines above repeat it for safety).

-- 4) Storage bucket for NON-sensitive photos / videos ---------------------------
-- Public bucket so photo URLs open directly in the browser (next/image needs that).
-- 4 MB limit (same as MAX_MEDIA_BYTES in lib/image.ts) and JPEG only: the server turns every
-- photo into a new JPEG and refuses videos, so nothing else is ever stored. A tight bucket limits the
-- damage if a bug or a stolen key ever tries to upload something else. This only restricts NEW
-- uploads; old video files already in the bucket stay readable. Safe to run again (upsert).
-- IMPORTANT: this bucket is for is_sensitive = false complaints only. Sensitive
-- media goes in complaint-media-private below (PROJECT_GUIDE Section 3/7: a
-- sensitive report's photo must never be reachable by a public URL). Wiring the
-- upload code to pick the right bucket per complaint is P07's job - this phase
-- only creates the bucket and its policies so that code has somewhere to write to.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'complaint-media',
  'complaint-media',
  true,
  4194304,
  array['image/jpeg']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Public bucket = a file opens through its public URL (/storage/v1/object/public/complaint-media/...) WITHOUT
-- any policy, and that is all next/image and the browser need. The site never reads storage with the anon key.
-- An older version of this file created a SELECT policy here. That policy also let anyone LIST every file
-- in the bucket (including photos of reports that are still pending or were rejected). It is removed:
-- listing now needs the service role (the server only). Run this file again to remove the old policy.
-- If a real-Supabase test shows that photos stop opening (it should not), the old policy can be restored with
-- the rollback statement in supabase/README.md.
drop policy if exists "complaint_media_public_read" on storage.objects;

-- Nobody except the server (service role) can upload, change, delete or list.
-- (No insert/update/delete/select policy for anon/authenticated = denied.)

-- 4b) Storage bucket for SENSITIVE photos / videos ------------------------------
-- PRIVATE bucket: no public policy at all. The admin panel (a later phase)
-- must use supabase.storage.from('complaint-media-private').createSignedUrl(...)
-- with the service-role client to let a moderator view sensitive media -
-- there is deliberately no select/insert/update/delete policy for
-- anon/authenticated here, so an unauthenticated request always gets denied.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'complaint-media-private',
  'complaint-media-private',
  false,
  4194304,
  array['image/jpeg']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- No select/insert/update/delete policy is created for bucket_id =
-- 'complaint-media-private' on storage.objects - that is what makes it
-- private (RLS on storage.objects is already enabled by Supabase by default).

-- 5) Housekeeping helper: purge old rate-limit rows (optional, call from a cron) --
create or replace function public.purge_old_rate_limit_hits()
returns void
language sql
security invoker
set search_path = public
as $$
  delete from public.rate_limit_hits where created_at < now() - interval '2 days';
$$;
revoke all on function public.purge_old_rate_limit_hits() from public, anon, authenticated;
