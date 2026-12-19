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
