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
