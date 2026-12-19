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
