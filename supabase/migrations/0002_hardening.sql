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
