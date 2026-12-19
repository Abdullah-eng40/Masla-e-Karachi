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
