-- =============================================================================
-- Masla-e-Karachi - COMPLETE database setup in ONE file
-- Paste this whole file into Supabase > SQL Editor > New query > Run.
-- Order inside: migrations 0001 to 0016, then policies.sql (RLS + storage), then seed.sql (6 authorities + routes).
-- Safe to run more than once. It has NO demo complaints.
-- After it: create your admin with  node scripts/create-admin.mjs you@example.com admin
-- and run the SQL that script prints (separate step, it contains your password hash).
-- =============================================================================


-- ############################################################
-- FILE: supabase/migrations/0001_schema.sql
-- ############################################################

-- =============================================================================
-- Masla-e-Karachi - 0001: base schema
-- Turns the schema that used to live only as markdown in SETUP_NOTES.md into
-- a real, idempotent migration file. Safe to run more than once.
-- Run this FIRST, in the Supabase SQL editor (or `supabase db push`).
-- =============================================================================

create extension if not exists "pgcrypto";

create table if not exists public.authorities (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name_en text not null,
  name_ur text not null,
  short_name text not null,
  categories text[] not null default '{}',
  contact_email text,
  created_at timestamptz not null default now()
);

create table if not exists public.complaints (
  id uuid primary key default gen_random_uuid(),
  category text not null,
  description text not null,
  area_name text not null,
  town_name text not null,
  latitude double precision not null,
  longitude double precision not null,
  authority_id uuid references public.authorities(id),
  photo_url text,
  video_url text,
  after_photo_url text,
  status text not null default 'pending_review',
  resolved_by text,
  is_sensitive boolean not null default false,
  is_duplicate_of uuid references public.complaints(id),
  is_overdue boolean not null default false,
  overdue_at timestamptz,
  resolved_at timestamptz,
  affected_count integer not null default 0,
  tracking_code_hash text unique not null,
  ip_hash text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.status_updates (
  id uuid primary key default gen_random_uuid(),
  complaint_id uuid not null references public.complaints(id) on delete cascade,
  status text not null,
  note text,
  created_at timestamptz not null default now()
);

create table if not exists public.complaint_votes (
  id uuid primary key default gen_random_uuid(),
  complaint_id uuid not null references public.complaints(id) on delete cascade,
  voter_hash text not null,
  vote_group text not null check (vote_group in ('confirmation', 'affected')),
  vote text not null check (vote in ('yes', 'no', 'affected')),
  created_at timestamptz not null default now(),
  unique (complaint_id, voter_hash, vote_group)
);

create table if not exists public.rate_limit_hits (
  id uuid primary key default gen_random_uuid(),
  bucket_key text not null,
  created_at timestamptz not null default now()
);

-- Base indexes (kept from SETUP_NOTES.md; 0002 adds the rest).
create index if not exists complaints_status_idx on public.complaints (status);
create index if not exists complaints_authority_id_idx on public.complaints (authority_id);
create index if not exists complaints_tracking_code_hash_idx on public.complaints (tracking_code_hash);
create index if not exists status_updates_complaint_id_idx on public.status_updates (complaint_id);
create index if not exists rate_limit_hits_bucket_created_idx on public.rate_limit_hits (bucket_key, created_at);

-- NOTE: ip_hash is nullable here (SETUP_NOTES.md had it "not null"). This
-- matches shared_contracts.database.complaints_changes (H8): rate limiting
-- must rely only on rate_limit_hits going forward. The API route itself
-- (src/app/api/complaints/route.ts) still writes ip_hash for now - removing
-- that write is P07's job, not this migration's.


-- ############################################################
-- FILE: supabase/migrations/0002_hardening.sql
-- ############################################################

-- =============================================================================
-- Masla-e-Karachi - 0002: hardening
-- Adds the columns/constraints/indexes/trigger that the fix-plan (P03) calls
-- for on top of 0001. Written to be safe to run more than once.
-- Run AFTER 0001_schema.sql.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1) New columns (all nullable / defaulted, so existing inserts never break)
-- ---------------------------------------------------------------------------

-- published_at: set the moment a moderator approves a complaint. Future
-- phases (P10 ranking, P14 moderation) measure the 7-day overdue window and
-- "days to resolve" from this timestamp instead of created_at, because
-- created_at includes time spent sitting in pending_review.
alter table public.complaints add column if not exists published_at timestamptz;

-- was_overdue: once a complaint has been overdue, this stays true forever
-- (for the authority's history/ranking), even after it gets resolved and
-- is_overdue flips back to false.
alter table public.complaints add column if not exists was_overdue boolean not null default false;

-- verification_round: bumped every time a new "citizen marked this fixed"
-- claim starts a fresh round of community yes/no voting (PROJECT_GUIDE
-- Section 12). Needed so an old, already-resolved round's votes don't get
-- mixed up with a new reopen attempt.
alter table public.complaints add column if not exists verification_round integer not null default 0;

-- complaint_votes: same idea on the votes table. Column is added now so the
-- data model is ready, but the UNIQUE constraint is intentionally NOT
-- changed to include it yet (see the note at the bottom of this file) -
-- src/app/api/affected/route.ts currently upserts on
-- (complaint_id, voter_hash, vote_group) only, and changing the constraint
-- here without changing that code in the same phase would break every vote
-- (Postgres upsert requires an exact match to an existing unique
-- constraint). That code change belongs to whichever phase wires up
-- verification rounds end-to-end (see quick_index_folder_to_phase - P08/P09).
alter table public.complaint_votes add column if not exists round integer not null default 0;

-- ---------------------------------------------------------------------------
-- 2) CHECK constraints (values taken from the real TypeScript source of
--    truth: src/components/complaint/types.ts and src/app/_lib/categories.ts
--    / src/components/report/CategoryStep.tsx, not re-invented here)
-- ---------------------------------------------------------------------------

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'complaints_status_check'
  ) then
    alter table public.complaints
      add constraint complaints_status_check check (
        status in (
          'pending_review',
          'published',
          'in_progress',
          'citizen_fix_pending_verification',
          'resolved_department',
          'resolved_community',
          'reopened',
          'rejected'
        )
      );
  end if;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'complaints_category_check'
  ) then
    alter table public.complaints
      add constraint complaints_category_check check (
        category in (
          'gutter_sewerage',
          'road_pothole',
          'garbage',
          'water_supply',
          'electricity_gas_light',
          'sensitive_activity'
        )
      );
  end if;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'complaints_resolved_by_check'
  ) then
    alter table public.complaints
      add constraint complaints_resolved_by_check
      check (resolved_by is null or resolved_by in ('department', 'community', 'unknown'));
  end if;
end $$;

-- NOTE for P07/P22 (authority routing): 'electricity_gas_light' is still one
-- combined category id in the real code today. The fix-plan's task to split
-- it into electricity / gas / street light, and to add SSGC as an authority
-- for the gas slice, is a CategoryStep.tsx + authorities-seed change owned
-- by P07/P22 - this CHECK constraint will need a matching update in that
-- same phase (add the new ids here before the app can start sending them).

-- ---------------------------------------------------------------------------
-- 3) Extra indexes (shared_contracts.database.complaints_changes)
-- ---------------------------------------------------------------------------

create index if not exists complaints_status_created_at_idx
  on public.complaints (status, created_at desc);
create index if not exists complaints_category_idx on public.complaints (category);
create index if not exists complaints_town_name_idx on public.complaints (town_name);
create index if not exists complaints_is_sensitive_idx on public.complaints (is_sensitive);
-- complaints_authority_id_idx already created in 0001_schema.sql.

-- ---------------------------------------------------------------------------
-- 4) updated_at auto-update trigger
-- ---------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists complaints_set_updated_at on public.complaints;
create trigger complaints_set_updated_at
  before update on public.complaints
  for each row
  execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 5) ip_hash: 0001 already made the column nullable for new installs. This
--    line covers a database that already ran the OLD (markdown) schema with
--    ip_hash as NOT NULL.
-- ---------------------------------------------------------------------------

alter table public.complaints alter column ip_hash drop not null;


-- ############################################################
-- FILE: supabase/migrations/0003_vote_rounds.sql
-- ############################################################

-- =============================================================================
-- Masla-e-Karachi - 0003: verification rounds for community votes (P09)
-- Run AFTER 0002_hardening.sql. Safe to run more than once.
-- MUST be run together with the P09 code: /api/affected now upserts on
-- (complaint_id, voter_hash, vote_group, round).
-- =============================================================================

alter table public.complaint_votes add column if not exists round integer not null default 0;

-- 1) Drop the OLD unique rule (complaint_id, voter_hash, vote_group), whatever
--    name Postgres gave it, so the same voter can vote again in a NEW round.
do $$
declare
  c record;
begin
  for c in
    select con.conname
    from pg_constraint con
    where con.conrelid = 'public.complaint_votes'::regclass
      and con.contype = 'u'
      and (
        select array_agg(att.attname::text order by att.attname::text collate "C")
        from unnest(con.conkey) as k(attnum)
        join pg_attribute att on att.attrelid = con.conrelid and att.attnum = k.attnum
      ) = array['complaint_id', 'vote_group', 'voter_hash']::text[]
  loop
    execute format('alter table public.complaint_votes drop constraint %I', c.conname);
  end loop;
end $$;

-- 2) New unique rule: one vote per voter, per vote type, per round.
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'complaint_votes_one_per_round'
  ) then
    alter table public.complaint_votes
      add constraint complaint_votes_one_per_round
      unique (complaint_id, voter_hash, vote_group, round);
  end if;
end $$;

-- 3) Fast counting of the current round.
create index if not exists complaint_votes_count_idx
  on public.complaint_votes (complaint_id, vote_group, round, vote);


-- ############################################################
-- FILE: supabase/migrations/0004_ranking_overdue.sql
-- ############################################################

-- =============================================================================
-- Masla-e-Karachi - 0004: ranking aggregation + overdue check in SQL (P10)
-- Run AFTER 0003_vote_rounds.sql. Safe to run more than once.
-- Both functions are server-only (service_role); the browser can never call them.
--
-- "Start of the clock" for a complaint = published_at (set by the moderator),
-- falling back to created_at while moderation does not exist yet. Time spent
-- waiting in moderation therefore never counts against an authority.
-- =============================================================================

-- 1) Ranking numbers, one row per authority that has complaints in the period.
--    p_since = null means "all time".
create or replace function public.authority_ranking_stats(p_since timestamptz default null)
returns table (
  authority_id uuid,
  total_received bigint,
  total_resolved bigint,
  avg_resolution_days numeric,
  pending_count bigint,
  overdue_count bigint,
  reopened_count bigint
)
language sql
stable
set search_path = public
as $$
  with base as (
    select
      c.*,
      coalesce(c.published_at, c.created_at) as clock_start
    from public.complaints c
    where c.authority_id is not null
      and c.status not in ('rejected', 'pending_review')
      and (p_since is null or coalesce(c.published_at, c.created_at) >= p_since)
  )
  select
    b.authority_id,
    count(*)::bigint as total_received,
    -- Only fixes done BY the department count for the department (Section 12, point 4).
    count(*) filter (where b.resolved_by = 'department' and b.status = 'resolved_department')::bigint as total_resolved,
    round(
      (avg(extract(epoch from (b.resolved_at - b.clock_start)) / 86400.0)
        filter (where b.resolved_by = 'department' and b.status = 'resolved_department' and b.resolved_at is not null))::numeric,
      1
    ) as avg_resolution_days,
    count(*) filter (where b.status in ('published', 'in_progress'))::bigint as pending_count,
    -- Only problems that are STILL unresolved and overdue (reopened ones included).
    count(*) filter (
      where b.is_overdue
        and b.status in ('published', 'in_progress', 'citizen_fix_pending_verification', 'reopened')
    )::bigint as overdue_count,
    count(*) filter (where b.status = 'reopened')::bigint as reopened_count
  from base b
  group by b.authority_id;
$$;

-- 2) Daily overdue check. One atomic call so two cron runs can never double-flag.
--    - flags open complaints older than p_days (reopened ones count from the moment they were reopened)
--    - sets was_overdue = true (history stays forever)
--    - clears is_overdue on complaints that got resolved meanwhile
--    Returns what changed: kind = 'overdue' (newly flagged) or 'cleared'.
create or replace function public.run_overdue_check(p_days integer default 7)
returns table (complaint_id uuid, authority_id uuid, kind text)
language plpgsql
set search_path = public
as $$
begin
  return query
  with flagged as (
    update public.complaints c
    set is_overdue = true,
        was_overdue = true,
        overdue_at = now()
    where c.is_overdue = false
      and c.status in ('published', 'in_progress', 'reopened')
      and coalesce(
            case when c.status = 'reopened' then (
              select max(s.created_at) from public.status_updates s
              where s.complaint_id = c.id and s.status = 'reopened'
            ) end,
            c.published_at,
            c.created_at
          ) < now() - make_interval(days => p_days)
    returning c.id, c.authority_id
  ),
  cleared as (
    update public.complaints c
    set is_overdue = false
    where c.is_overdue = true
      and c.status in ('resolved_department', 'resolved_community', 'rejected')
    returning c.id, c.authority_id
  )
  select f.id, f.authority_id, 'overdue'::text from flagged f
  union all
  select k.id, k.authority_id, 'cleared'::text from cleared k;
end;
$$;

-- 3) Lock both functions down to the server (service role) only.
revoke all on function public.authority_ranking_stats(timestamptz) from public;
revoke all on function public.run_overdue_check(integer) from public;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on function public.authority_ranking_stats(timestamptz) from anon;
    revoke all on function public.run_overdue_check(integer) from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on function public.authority_ranking_stats(timestamptz) from authenticated;
    revoke all on function public.run_overdue_check(integer) from authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.authority_ranking_stats(timestamptz) to service_role;
    grant execute on function public.run_overdue_check(integer) to service_role;
  end if;
end $$;

-- 4) Rank queries filter on the clock start; help them a little.
create index if not exists complaints_authority_status_idx on public.complaints (authority_id, status);


-- ############################################################
-- FILE: supabase/migrations/0005_contact_messages.sql
-- ############################################################

-- =============================================================================
-- Masla-e-Karachi - 0005: contact messages / "this complaint is wrong" reports /
-- takedown requests (Page 14: Contact / Abuse Report / FAQ)
-- Run AFTER 0001-0004. Safe to run more than once.
-- Written by the contact form through POST /api/contact (service role only).
-- =============================================================================

create table if not exists public.contact_messages (
  id uuid primary key default gen_random_uuid(),
  kind text not null default 'general',
  message text not null,
  -- what the sender typed (complaint link or id); complaint_id is filled only when it matched a real complaint
  complaint_ref text,
  complaint_id uuid references public.complaints(id) on delete set null,
  -- OPTIONAL: only if the sender wants a reply. The site never requires it.
  reply_contact text,
  ip_hash text,
  status text not null default 'new',
  created_at timestamptz not null default now()
);

alter table public.contact_messages drop constraint if exists contact_messages_kind_check;
alter table public.contact_messages
  add constraint contact_messages_kind_check
  check (kind in ('general', 'false_complaint', 'takedown'));

alter table public.contact_messages drop constraint if exists contact_messages_status_check;
alter table public.contact_messages
  add constraint contact_messages_status_check
  check (status in ('new', 'in_review', 'closed'));

create index if not exists contact_messages_status_created_idx
  on public.contact_messages (status, created_at desc);
create index if not exists contact_messages_complaint_id_idx
  on public.contact_messages (complaint_id);

-- Same security model as the other tables: RLS on, no browser access at all.
alter table public.contact_messages enable row level security;
revoke all on public.contact_messages from anon, authenticated;
comment on table public.contact_messages is 'RLS on, no anon/authenticated policy: server (service role) access only.';


-- ############################################################
-- FILE: supabase/migrations/0006_admin_moderation.sql
-- ############################################################

-- =============================================================================
-- Masla-e-Karachi - 0006: admin login + moderation audit log
-- Run AFTER 0001-0005. Safe to run more than once.
-- Both tables are written and read only by the server (service role).
-- There is NO default admin and NO password in this file: create the first
-- admin with  node scripts/create-admin.mjs  and paste the SQL it prints.
-- =============================================================================

create table if not exists public.admin_users (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  -- scrypt$N$r$p$salt$hash (see src/lib/admin-auth.ts). Never a plain password.
  password_hash text not null,
  role text not null default 'moderator',
  is_active boolean not null default true,
  last_login_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.admin_users drop constraint if exists admin_users_role_check;
alter table public.admin_users
  add constraint admin_users_role_check check (role in ('moderator', 'admin'));

-- One account per e-mail, ignoring upper/lower case.
create unique index if not exists admin_users_email_lower_idx on public.admin_users (lower(email));

create table if not exists public.admin_audit_log (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid references public.admin_users(id) on delete set null,
  -- copied on purpose: the log must stay readable even if the admin row is deleted
  admin_email text not null,
  action text not null,
  complaint_id uuid,
  message_id uuid,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists admin_audit_log_created_idx on public.admin_audit_log (created_at desc);
create index if not exists admin_audit_log_complaint_idx on public.admin_audit_log (complaint_id);

-- Same security model as the other tables: RLS on, no browser access at all.
alter table public.admin_users enable row level security;
alter table public.admin_audit_log enable row level security;
revoke all on public.admin_users from anon, authenticated;
revoke all on public.admin_audit_log from anon, authenticated;
comment on table public.admin_users is 'RLS on, no anon/authenticated policy: server (service role) access only.';
comment on table public.admin_audit_log is 'RLS on, no anon/authenticated policy: server (service role) access only.';


-- ############################################################
-- FILE: supabase/migrations/0007_published_at_trigger.sql
-- ############################################################

-- =============================================================================
-- Masla-e-Karachi - 0007: set published_at automatically
-- Run AFTER 0006. Safe to run more than once (create or replace / drop trigger if exists).
--
-- published_at is the start of the overdue clock and of the ranking (see 0004). Until now it was
-- only set when someone remembered to write it by hand. This trigger fills it the moment a
-- complaint's status changes to 'published'. A value that is already set is never overwritten.
-- The admin approve route also sets it itself; both give the same result.
-- =============================================================================

create or replace function public.set_published_at()
returns trigger
language plpgsql
as $$
begin
  if new.status = 'published'
     and new.status is distinct from old.status
     and new.published_at is null then
    new.published_at = now();
  end if;
  return new;
end;
$$;

drop trigger if exists complaints_set_published_at on public.complaints;
create trigger complaints_set_published_at
  before update of status on public.complaints
  for each row
  execute function public.set_published_at();

-- Optional, run by hand ONCE if you already approved complaints without published_at
-- (they are currently counted from created_at). Check the list first, then un-comment:
--
--   select id, status, created_at from public.complaints
--    where published_at is null and status not in ('pending_review', 'rejected');
--
--   update public.complaints set published_at = created_at
--    where published_at is null and status not in ('pending_review', 'rejected');


-- ############################################################
-- FILE: supabase/migrations/0008_split_categories.sql
-- ############################################################

-- =============================================================================
-- 0008 - split 'electricity_gas_light' into electricity / gas / street_light
-- Safe to run more than once.
--
-- What it does:
--   1. Drops complaints_category_check (made in 0002) so the rows can change.
--   2. Converts old rows from 'electricity_gas_light' to 'electricity'. Those
--      rows were already routed to K-Electric, so authority_id does not change.
--      The old text cannot tell gas from street light; if you know a row was
--      about gas or a street light, change it by hand afterwards.
--   3. Creates the check again with the three new ids (the old id is no longer
--      accepted, the app never sends it any more).
--   4. Points K-Electric at electricity + street_light and SSGC at gas.
-- =============================================================================

alter table public.complaints drop constraint if exists complaints_category_check;

update public.complaints
   set category = 'electricity'
 where category = 'electricity_gas_light';

alter table public.complaints
  add constraint complaints_category_check check (
    category in (
      'gutter_sewerage',
      'road_pothole',
      'garbage',
      'water_supply',
      'electricity',
      'gas',
      'street_light',
      'sensitive_activity'
    )
  );

-- Same rows as supabase/seed.sql Part A for these two authorities.
insert into public.authorities (slug, name_en, name_ur, short_name, categories) values
  ('k-electric', 'K-Electric',               'کے الیکٹرک',          'KE',   array['electricity', 'street_light']),
  ('ssgc',       'Sui Southern Gas Company',  'سوئی سدرن گیس کمپنی', 'SSGC', array['gas'])
on conflict (slug) do update
  set name_en    = excluded.name_en,
      name_ur    = excluded.name_ur,
      short_name = excluded.short_name,
      categories = excluded.categories;


-- ############################################################
-- FILE: supabase/migrations/0009_authority_routes.sql
-- ############################################################

-- =============================================================================
-- Masla-e-Karachi - 0009: authority_routes
-- Run AFTER 0008. Safe to run more than once.
--
-- Who gets a complaint is decided by (town + category) instead of category only.
-- The app (src/lib/authority-routing.ts) looks in this order:
--   1. a row with the complaint's town_key and category,
--   2. a row with town_key NULL and the category (the default for that category),
--   3. the old authorities.categories list (only if there is no route at all).
-- Several rows can match; the LOWEST priority number wins, so the answer never
-- depends on the order the database happens to return rows in.
--
-- town_key is the town name in lower case, punctuation as single spaces and no
-- trailing word "town" (for example the pin's town "Gulshan-e-Iqbal Town" gives
-- 'gulshan e iqbal'). To send one town's complaints to a different office, add a row:
--
--   insert into public.authority_routes (category, town_key, authority_id, priority)
--   select 'garbage', 'korangi', id, 10 from public.authorities where slug = 'some-office-slug';
--
-- Sensitive complaints are never geocoded (their town is just 'Karachi'), so they
-- always use the default row of their category.
-- =============================================================================

create table if not exists public.authority_routes (
  id uuid primary key default gen_random_uuid(),
  category text not null,
  -- NULL = default for every town
  town_key text,
  authority_id uuid not null references public.authorities(id) on delete cascade,
  priority integer not null default 100,
  created_at timestamptz not null default now()
);

alter table public.authority_routes drop constraint if exists authority_routes_category_check;
alter table public.authority_routes
  add constraint authority_routes_category_check check (
    category in (
      'gutter_sewerage',
      'road_pothole',
      'garbage',
      'water_supply',
      'electricity',
      'gas',
      'street_light',
      'sensitive_activity'
    )
  );

alter table public.authority_routes drop constraint if exists authority_routes_town_key_check;
alter table public.authority_routes
  add constraint authority_routes_town_key_check
  check (town_key is null or (town_key <> '' and town_key = lower(btrim(town_key))));

-- One row per (category, town, priority): two routes can never tie.
create unique index if not exists authority_routes_unique_idx
  on public.authority_routes (category, coalesce(town_key, ''), priority);
create index if not exists authority_routes_category_idx on public.authority_routes (category);

-- Default routes: copy what authorities.categories says today (same data as seed.sql Part A).
-- If two authorities list the same category, the one with the smaller slug gets priority 100,
-- the next 110, and so on.
insert into public.authority_routes (category, town_key, authority_id, priority)
select t.category, null, t.authority_id,
       100 + (row_number() over (partition by t.category order by t.slug, t.authority_id) - 1)::integer * 10
from (
  select c as category, a.id as authority_id, a.slug
  from public.authorities a, unnest(a.categories) as c
  where c in ('gutter_sewerage', 'road_pothole', 'garbage', 'water_supply',
              'electricity', 'gas', 'street_light', 'sensitive_activity')
) t
on conflict do nothing;

-- Same security model as the other tables: RLS on, no browser access at all.
alter table public.authority_routes enable row level security;
revoke all on public.authority_routes from anon, authenticated;
comment on table public.authority_routes is 'RLS on, no anon/authenticated policy: server (service role) access only.';


-- ############################################################
-- FILE: supabase/migrations/0010_officer_access.sql
-- ############################################################

-- =============================================================================
-- Masla-e-Karachi - 0010: per-authority officer access + audit
-- Run AFTER 0009. Safe to run more than once. Run BEFORE 0011 if you have not run it yet.
--
-- Before: ONE shared OFFICIAL_ACCESS_TOKEN opened every authority's complaints.
-- Now: every authority gets its own access token(s). Only the SHA-256 hash of a token
-- is stored (never the token itself). An officer can only see and update complaints of
-- the authority the token belongs to, and every officer action is written to the existing
-- admin_audit_log - no second audit table.
-- Create a token with:  node scripts/create-officer.mjs <authority-slug> "<label>"
-- =============================================================================

create table if not exists public.officer_credentials (
  id uuid primary key default gen_random_uuid(),
  authority_id uuid not null references public.authorities(id) on delete cascade,
  -- who holds it, e.g. "KMC zone office 3". Shown in the audit log.
  label text not null,
  -- sha256 hex of the token. The token itself is shown once by the script and never stored.
  token_hash text not null unique,
  is_active boolean not null default true,
  last_used_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists officer_credentials_authority_idx on public.officer_credentials (authority_id);

-- Same security model as the other server-only tables: RLS on, no browser access at all.
alter table public.officer_credentials enable row level security;
revoke all on public.officer_credentials from anon, authenticated;
comment on table public.officer_credentials is 'RLS on, no anon/authenticated policy: server (service role) access only.';

-- Audit log: the same table the admin screen uses, now also records officer actions.
alter table public.admin_audit_log add column if not exists actor_type text not null default 'admin';
alter table public.admin_audit_log add column if not exists officer_id uuid references public.officer_credentials(id) on delete set null;
alter table public.admin_audit_log add column if not exists authority_id uuid;

alter table public.admin_audit_log drop constraint if exists admin_audit_log_actor_type_check;
alter table public.admin_audit_log
  add constraint admin_audit_log_actor_type_check check (actor_type in ('admin', 'officer'));

create index if not exists admin_audit_log_officer_idx on public.admin_audit_log (officer_id);

-- Masla 19: language of the overdue alert e-mail for each authority (en or ur).
alter table public.authorities add column if not exists contact_locale text not null default 'en';
alter table public.authorities drop constraint if exists authorities_contact_locale_check;
alter table public.authorities
  add constraint authorities_contact_locale_check check (contact_locale in ('en', 'ur'));


-- ############################################################
-- FILE: supabase/migrations/0011_duplicate_detection.sql
-- ############################################################

-- =============================================================================
-- Masla-e-Karachi - 0011: duplicate detection
-- Run AFTER 0010 (or after 0009 if 0010 is not used yet). Safe to run more than once.
--
-- 1) find_nearby_complaints(): the report form asks "is this the same problem?" and shows
--    the closest open, public complaints of the SAME category. Sensitive and pending/rejected
--    complaints are never returned. Server-only (service_role).
-- 2) authority_ranking_stats(): same as in 0004, plus an explicit "is_duplicate_of is null"
--    so a merged duplicate can never count against an authority, whatever its status.
-- =============================================================================

-- 1) Nearby complaints (box filter first, exact distance second).
create or replace function public.find_nearby_complaints(
  p_category text,
  p_lat double precision,
  p_lng double precision,
  p_radius_m integer default 150,
  p_days integer default 60,
  p_limit integer default 3
)
returns table (
  id uuid,
  description text,
  area_name text,
  town_name text,
  photo_url text,
  status text,
  affected_count integer,
  created_at timestamptz,
  distance_m integer
)
language sql
stable
set search_path = public
as $$
  with params as (
    select
      least(greatest(coalesce(p_radius_m, 150), 10), 1000)::double precision as radius_m,
      least(greatest(coalesce(p_days, 60), 1), 365) as days,
      least(greatest(coalesce(p_limit, 3), 1), 10) as lim
  ),
  candidates as (
    select
      c.id, c.description, c.area_name, c.town_name, c.photo_url, c.status, c.affected_count, c.created_at,
      -- Haversine distance in metres (earth radius 6371000 m).
      2 * 6371000 * asin(sqrt(least(1.0,
        power(sin(radians(c.latitude - p_lat) / 2), 2)
        + cos(radians(p_lat)) * cos(radians(c.latitude)) * power(sin(radians(c.longitude - p_lng) / 2), 2)
      ))) as dist
    from public.complaints c, params p
    where c.category = p_category
      and c.is_sensitive = false
      and c.is_duplicate_of is null
      and c.status in ('published', 'in_progress', 'citizen_fix_pending_verification', 'reopened')
      and coalesce(c.published_at, c.created_at) >= now() - make_interval(days => p.days)
      -- 1 degree of latitude is about 111,320 m; longitude shrinks with cos(latitude).
      and c.latitude between p_lat - p.radius_m / 111320.0 and p_lat + p.radius_m / 111320.0
      and c.longitude between p_lng - p.radius_m / (111320.0 * greatest(cos(radians(p_lat)), 0.01))
                          and p_lng + p.radius_m / (111320.0 * greatest(cos(radians(p_lat)), 0.01))
  )
  select
    k.id, k.description, k.area_name, k.town_name, k.photo_url, k.status, k.affected_count, k.created_at,
    round(k.dist)::integer as distance_m
  from candidates k, params p
  where k.dist <= p.radius_m
  order by k.dist asc, k.created_at asc
  limit (select lim from params);
$$;

-- Helps the box filter. Partial: only rows that can ever be suggested.
create index if not exists complaints_nearby_idx
  on public.complaints (category, latitude, longitude)
  where is_sensitive = false and is_duplicate_of is null;

revoke all on function public.find_nearby_complaints(text, double precision, double precision, integer, integer, integer) from public;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on function public.find_nearby_complaints(text, double precision, double precision, integer, integer, integer) from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on function public.find_nearby_complaints(text, double precision, double precision, integer, integer, integer) from authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.find_nearby_complaints(text, double precision, double precision, integer, integer, integer) to service_role;
  end if;
end $$;

-- 2) Ranking: same body as 0004, one extra condition (is_duplicate_of is null).
create or replace function public.authority_ranking_stats(p_since timestamptz default null)
returns table (
  authority_id uuid,
  total_received bigint,
  total_resolved bigint,
  avg_resolution_days numeric,
  pending_count bigint,
  overdue_count bigint,
  reopened_count bigint
)
language sql
stable
set search_path = public
as $$
  with base as (
    select
      c.*,
      coalesce(c.published_at, c.created_at) as clock_start
    from public.complaints c
    where c.authority_id is not null
      and c.is_duplicate_of is null
      and c.status not in ('rejected', 'pending_review')
      and (p_since is null or coalesce(c.published_at, c.created_at) >= p_since)
  )
  select
    b.authority_id,
    count(*)::bigint as total_received,
    count(*) filter (where b.resolved_by = 'department' and b.status = 'resolved_department')::bigint as total_resolved,
    round(
      (avg(extract(epoch from (b.resolved_at - b.clock_start)) / 86400.0)
        filter (where b.resolved_by = 'department' and b.status = 'resolved_department' and b.resolved_at is not null))::numeric,
      1
    ) as avg_resolution_days,
    count(*) filter (where b.status in ('published', 'in_progress'))::bigint as pending_count,
    count(*) filter (
      where b.is_overdue
        and b.status in ('published', 'in_progress', 'citizen_fix_pending_verification', 'reopened')
    )::bigint as overdue_count,
    count(*) filter (where b.status = 'reopened')::bigint as reopened_count
  from base b
  group by b.authority_id;
$$;

revoke all on function public.authority_ranking_stats(timestamptz) from public;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on function public.authority_ranking_stats(timestamptz) from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on function public.authority_ranking_stats(timestamptz) from authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.authority_ranking_stats(timestamptz) to service_role;
  end if;
end $$;


-- ############################################################
-- FILE: supabase/migrations/0012_helpers.sql
-- ############################################################

-- =============================================================================
-- Masla-e-Karachi - 0012: helpers (solver credit)
-- Run AFTER 0011. Safe to run more than once.
--
-- A "helper" is a verified person / NGO (or a party, only if HELPER_ALLOW_PARTY=true) who claims a
-- complaint, fixes it and gets public credit once the community vote confirms the fix.
--
--   helper_profiles     who the helper is (only the verified name and type are ever public)
--   helper_credentials  access tokens (only the SHA-256 hash is stored, like officer_credentials)
--   helper_claims       "I will work on this complaint" records (one ACTIVE claim per complaint)
--   complaints.solved_by_helper_id   who gets the credit (shown publicly only when the
--                                    complaint is resolved_community)
--
-- NOT touched on purpose: complaints_status_check and complaints_resolved_by_check.
-- There is no new complaint status; credit lives in its own column.
--
-- The ranking SCORE is NOT in SQL. helper_ranking_stats() only returns the raw counts;
-- the formula (solved - 5 x rejected) lives in src/lib/helper-ranking.ts.
--
-- Create a helper + token with:  node scripts/create-helper.mjs <type> "<name en>" "<name ur>"
-- (the script is added in a later masla; it prints the SQL to run).
-- =============================================================================

-- 1) helper_profiles ---------------------------------------------------------------
create table if not exists public.helper_profiles (
  id uuid primary key default gen_random_uuid(),
  -- public URL part: /helpers/<slug>
  slug text not null unique,
  name_en text not null,
  name_ur text not null,
  helper_type text not null,
  -- only an admin makes a helper verified; unverified helpers cannot claim or be ranked
  is_verified boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.helper_profiles drop constraint if exists helper_profiles_slug_check;
alter table public.helper_profiles
  add constraint helper_profiles_slug_check check (slug ~ '^[a-z0-9-]+$');

-- The database always allows all 3 types. Whether "party" may be created is decided by the
-- HELPER_ALLOW_PARTY setting in code, so turning it on later needs no migration.
alter table public.helper_profiles drop constraint if exists helper_profiles_helper_type_check;
alter table public.helper_profiles
  add constraint helper_profiles_helper_type_check check (helper_type in ('individual', 'ngo', 'party'));

alter table public.helper_profiles drop constraint if exists helper_profiles_names_check;
alter table public.helper_profiles
  add constraint helper_profiles_names_check check (btrim(name_en) <> '' and btrim(name_ur) <> '');

-- 2) helper_credentials (same idea as officer_credentials) --------------------------
create table if not exists public.helper_credentials (
  id uuid primary key default gen_random_uuid(),
  helper_id uuid not null references public.helper_profiles(id) on delete cascade,
  -- who holds it, e.g. "Edhi volunteer phone". Never shown publicly.
  label text not null,
  -- sha256 hex of the token. The token itself is shown once by the script and never stored.
  token_hash text not null unique,
  is_active boolean not null default true,
  last_used_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists helper_credentials_helper_idx on public.helper_credentials (helper_id);

-- 3) helper_claims -------------------------------------------------------------------
-- status: active (working on it) / completed (community confirmed) / rejected (community said no)
--         / expired (no proof in time) / withdrawn (helper or moderator cancelled)
--         / superseded (the department resolved it first - counts as neither solved nor rejected)
create table if not exists public.helper_claims (
  id uuid primary key default gen_random_uuid(),
  -- a deleted complaint (for example demo data) takes its claims with it
  complaint_id uuid not null references public.complaints(id) on delete cascade,
  helper_id uuid not null references public.helper_profiles(id) on delete cascade,
  status text not null default 'active',
  claimed_at timestamptz not null default now(),
  expires_at timestamptz not null,
  closed_at timestamptz
);

alter table public.helper_claims drop constraint if exists helper_claims_status_check;
alter table public.helper_claims
  add constraint helper_claims_status_check check (
    status in ('active', 'completed', 'rejected', 'expired', 'withdrawn', 'superseded')
  );

alter table public.helper_claims drop constraint if exists helper_claims_expiry_check;
alter table public.helper_claims
  add constraint helper_claims_expiry_check check (expires_at > claimed_at);

-- Only ONE active claim per complaint. A second insert fails with a unique violation (the API turns it into 409).
create unique index if not exists helper_claims_one_active_idx
  on public.helper_claims (complaint_id) where status = 'active';
create index if not exists helper_claims_complaint_idx on public.helper_claims (complaint_id);
create index if not exists helper_claims_helper_idx on public.helper_claims (helper_id, status);
-- Helps expire_helper_claims(): only active rows are ever looked at.
create index if not exists helper_claims_expiry_idx on public.helper_claims (expires_at) where status = 'active';

-- 4) complaints.solved_by_helper_id ---------------------------------------------------
-- If the helper profile is ever deleted the complaint stays and the credit just disappears.
alter table public.complaints
  add column if not exists solved_by_helper_id uuid references public.helper_profiles(id) on delete set null;

create index if not exists complaints_solved_by_helper_idx
  on public.complaints (solved_by_helper_id) where solved_by_helper_id is not null;

-- 5) Same security model as the other server-only tables: RLS on, no browser access at all.
alter table public.helper_profiles enable row level security;
alter table public.helper_credentials enable row level security;
alter table public.helper_claims enable row level security;

revoke all on public.helper_profiles from anon, authenticated;
revoke all on public.helper_credentials from anon, authenticated;
revoke all on public.helper_claims from anon, authenticated;

comment on table public.helper_profiles is 'RLS on, no anon/authenticated policy: server (service role) access only.';
comment on table public.helper_credentials is 'RLS on, no anon/authenticated policy: server (service role) access only.';
comment on table public.helper_claims is 'RLS on, no anon/authenticated policy: server (service role) access only.';

-- 6) helper_ranking_stats(): raw counts per helper, NO score here.
--    * only verified AND active helpers
--    * sensitive complaints and merged duplicates never count (privacy promise)
--    * solved_count / rejected_count: claims closed (completed / rejected) on or after p_since
--      (all time when p_since is null)
--    * active_count: claims that are active right now (not limited by p_since)
create or replace function public.helper_ranking_stats(p_since timestamptz default null)
returns table (
  helper_id uuid,
  solved_count bigint,
  rejected_count bigint,
  active_count bigint
)
language sql
stable
set search_path = public
as $$
  select
    p.id as helper_id,
    count(*) filter (
      where c.status = 'completed' and (p_since is null or c.closed_at >= p_since)
    )::bigint as solved_count,
    count(*) filter (
      where c.status = 'rejected' and (p_since is null or c.closed_at >= p_since)
    )::bigint as rejected_count,
    count(*) filter (where c.status = 'active')::bigint as active_count
  from public.helper_profiles p
  left join (
    select hc.helper_id, hc.status, hc.closed_at
    from public.helper_claims hc
    join public.complaints k on k.id = hc.complaint_id
    where k.is_sensitive = false
      and k.is_duplicate_of is null
  ) c on c.helper_id = p.id
  where p.is_verified = true
    and p.is_active = true
  group by p.id;
$$;

-- 7) expire_helper_claims(): active claims whose time is up become 'expired'.
--    Returns the claims it just expired, so the daily cron can write a note on each complaint
--    (the number of rows is the "claims expired" count).
create or replace function public.expire_helper_claims()
returns table (
  claim_id uuid,
  complaint_id uuid,
  helper_id uuid
)
language sql
volatile
set search_path = public
as $$
  with expired as (
    update public.helper_claims hc
       set status = 'expired',
           closed_at = now()
     where hc.status = 'active'
       and hc.expires_at <= now()
    returning hc.id, hc.complaint_id, hc.helper_id
  )
  select e.id as claim_id, e.complaint_id, e.helper_id from expired e;
$$;

-- Server-only (service_role), same revoke/grant pattern as 0004 and 0011.
revoke all on function public.helper_ranking_stats(timestamptz) from public;
revoke all on function public.expire_helper_claims() from public;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on function public.helper_ranking_stats(timestamptz) from anon;
    revoke all on function public.expire_helper_claims() from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on function public.helper_ranking_stats(timestamptz) from authenticated;
    revoke all on function public.expire_helper_claims() from authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.helper_ranking_stats(timestamptz) to service_role;
    grant execute on function public.expire_helper_claims() to service_role;
  end if;
end $$;


-- ############################################################
-- FILE: supabase/migrations/0013_photo_checks.sql
-- ############################################################

-- =============================================================================
-- Masla-e-Karachi - 0013: photo checks (hints for moderators)
-- Run AFTER 0012. Safe to run more than once.
--
-- Three hints about the photo of a complaint (or of a "fixed" claim). They only help the
-- moderators spot a doubtful photo; nothing is ever rejected automatically.
--
--   photo_hash       8x8 "average hash" of the photo as 16 hex characters. The same photo uploaded
--                    again gives the same hash, so a re-used photo can be found.
--   photo_gps_match  true  = the photo's GPS position was close to the complaint pin
--                    false = it was far away
--                    null  = the photo had no GPS (or it was not checked)
--                    ONLY this yes / no is stored. The real GPS position is never saved anywhere.
--   photo_ai_flag    true  = the file itself said it was made by AI (C2PA / IPTC mark).
--                    false does NOT prove the photo is real.
--
-- Who can read them: only the server (service role). complaints already has no browser access
-- (see policies.sql); the revoke below repeats that so a later grant cannot expose these columns.
-- =============================================================================

alter table public.complaints add column if not exists photo_hash text;
alter table public.complaints add column if not exists photo_gps_match boolean;
alter table public.complaints add column if not exists photo_ai_flag boolean not null default false;

-- 16 lowercase hex characters, or no hash at all.
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'complaints_photo_hash_format_check') then
    alter table public.complaints
      add constraint complaints_photo_hash_format_check
      check (photo_hash is null or photo_hash ~ '^[0-9a-f]{16}$');
  end if;
end $$;

-- "Was this photo used before?" looks complaints up by hash.
create index if not exists complaints_photo_hash_idx on public.complaints (photo_hash) where photo_hash is not null;

-- Server-only, like the rest of complaints.
revoke all on public.complaints from anon, authenticated;

comment on column public.complaints.photo_hash is 'Moderator hint: 8x8 average hash (16 hex). Server only.';
comment on column public.complaints.photo_gps_match is 'Moderator hint: photo GPS close to the pin (true), far (false), unknown (null). The real GPS is never stored. Server only.';
comment on column public.complaints.photo_ai_flag is 'Moderator hint: the file said it was made by AI. false does not prove the photo is real. Server only.';


-- ############################################################
-- FILE: supabase/migrations/0014_admin_sessions.sql
-- ############################################################

-- =============================================================================
-- Masla-e-Karachi - 0014: admin sessions (real logout)
-- Run AFTER 0013. Safe to run more than once.
--
-- sessions_valid_after: an admin cookie that was issued BEFORE this moment is refused.
-- Logout sets it to now(), so a stolen cookie stops working right away (before this, a cookie
-- lived until its 8 hour expiry). The default 'epoch' means "no cookie was ever cancelled".
--
-- Run this on Supabase BEFORE deploying the code that reads the column.
-- Who can read it: only the server (service role), like the rest of admin_users.
-- =============================================================================

alter table public.admin_users
  add column if not exists sessions_valid_after timestamptz not null default 'epoch';

-- Server-only, like the rest of admin_users.
revoke all on public.admin_users from anon, authenticated;

comment on column public.admin_users.sessions_valid_after is 'Admin cookies issued before this time are refused (set by logout). Server only.';


-- ############################################################
-- FILE: supabase/migrations/0015_officer_token_expiry.sql
-- ############################################################

-- =============================================================================
-- Masla-e-Karachi - 0015: optional expiry for officer access tokens
-- Run AFTER 0010. Safe to run more than once.
-- RUN THIS BEFORE you deploy the code that reads expires_at (the officer login selects this column).
--
-- expires_at null  = the token never expires (all tokens created before this migration keep working).
-- expires_at set   = the token is refused (same 401 as a wrong token) once that moment has passed.
-- node scripts/create-officer.mjs <authority-slug> "<label>" [days]  sets it (default 90 days, 0 = never).
--
-- Rotation without downtime: create the NEW token first, hand it to the officer, and only then revoke the old one:
--   update public.officer_credentials set is_active = false, revoked_at = now() where label = '<old label>';
-- =============================================================================

alter table public.officer_credentials add column if not exists expires_at timestamptz;

comment on column public.officer_credentials.expires_at is 'null = never expires. After this time the token is refused like a revoked one.';


-- ############################################################
-- FILE: supabase/migrations/0016_photo_hash_search.sql
-- ############################################################

-- 0016: find complaints whose photo looks the same, inside the database.
--
-- Why: after a "this is fixed" photo is saved, the server checks whether the same picture was used by another
-- complaint. Until now it downloaded the photo fingerprints of the newest 2000 complaints and compared them in
-- Node. That gets slow as the site grows and silently ignores older complaints. This function does the same
-- comparison in the database over ALL complaints and returns only the matching ids.
--
-- photo_hash is 16 hex characters (a 64-bit fingerprint, see 0013). The distance is the number of bits that
-- differ: 0 = the same picture. The server asks for p_max_distance = 2 (SAME_PHOTO_MAX_DISTANCE in the route).
--
-- Server only (service_role). Safe to run many times. If this migration is not run yet, the server falls back
-- to the old scan, so a fix is never blocked.

create or replace function public.find_similar_photo_hashes(
  p_hash text,
  p_max_distance integer,
  p_exclude uuid default null
)
returns table (id uuid)
language sql
stable
set search_path = public, pg_temp
as $$
  select c.id
  from public.complaints c
  where p_hash ~ '^[0-9a-f]{16}$'
    and p_max_distance between 0 and 64
    and c.photo_hash is not null
    and c.photo_hash ~ '^[0-9a-f]{16}$'
    and (p_exclude is null or c.id <> p_exclude)
    and bit_count(('x' || c.photo_hash)::bit(64) # ('x' || p_hash)::bit(64)) <= p_max_distance
  limit 20;
$$;

revoke all on function public.find_similar_photo_hashes(text, integer, uuid) from public;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on function public.find_similar_photo_hashes(text, integer, uuid) from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on function public.find_similar_photo_hashes(text, integer, uuid) from authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.find_similar_photo_hashes(text, integer, uuid) to service_role;
  end if;
end $$;


-- ############################################################
-- FILE: supabase/policies.sql
-- ############################################################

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


-- ############################################################
-- FILE: supabase/seed.sql
-- ############################################################

-- =============================================================================
-- Masla-e-Karachi - seed data (PRODUCTION SAFE)
-- Run LAST: after the migrations 0001-0011 and policies.sql, in the order given
-- in supabase/README.md. Safe to run many times.
-- NOTE: policies.sql and seed.sql are NOT in supabase/migrations/, so
-- `supabase db push` does not run them. Run them by hand (SQL Editor).
--
-- This file contains ONLY the required data (authorities + default routes).
-- It has NO demo complaints, so it is safe on the live site.
-- Demo complaints live in supabase/seed-demo.sql (development only, never production).
--
-- `categories` must match the category ids in
-- src/components/report/CategoryStep.tsx and src/app/_lib/categories.ts.
--
-- Categories (masla 28): electricity, gas and street_light are separate ids.
-- K-Electric owns electricity + street_light, SSGC owns gas. Old complaints
-- with 'electricity_gas_light' are converted by migration 0008_split_categories.sql.
--
-- Routing (masla 29): the app picks the authority from public.authority_routes
-- (town + category), see migration 0009. This file fills the default routes
-- (no town) from the `categories` lists below.
-- =============================================================================

-- ---------------------------------------------------------------- PART A ----
insert into public.authorities (slug, name_en, name_ur, short_name, categories) values
  ('kwsc',       'Karachi Water and Sewerage Corporation', 'کراچی واٹر اینڈ سیوریج کارپوریشن', 'KWSC',  array['gutter_sewerage', 'water_supply']),
  ('kmc',        'Karachi Metropolitan Corporation',       'کراچی میٹروپولیٹن کارپوریشن',       'KMC',   array['road_pothole']),
  ('sswmb',      'Sindh Solid Waste Management Board',     'سندھ سالڈ ویسٹ مینجمنٹ بورڈ',       'SSWMB', array['garbage']),
  ('k-electric', 'K-Electric',                             'کے الیکٹرک',                        'KE',    array['electricity', 'street_light']),
  ('ssgc',       'Sui Southern Gas Company',                'سوئی سدرن گیس کمپنی',              'SSGC',  array['gas']),
  ('police',     'Karachi Police',                         'کراچی پولیس',                       'Police',array['sensitive_activity'])
on conflict (slug) do update
  set name_en    = excluded.name_en,
      name_ur    = excluded.name_ur,
      short_name = excluded.short_name,
      categories = excluded.categories;

-- Default routes (no town): one per authority + category. Rows that already exist are kept.
-- If two authorities list the same category, the smaller slug gets priority 100, the next 110, ...
insert into public.authority_routes (category, town_key, authority_id, priority)
select t.category, null, t.authority_id,
       100 + (row_number() over (partition by t.category order by t.slug, t.authority_id) - 1)::integer * 10
from (
  select c as category, a.id as authority_id, a.slug
  from public.authorities a, unnest(a.categories) as c
) t
on conflict do nothing;
