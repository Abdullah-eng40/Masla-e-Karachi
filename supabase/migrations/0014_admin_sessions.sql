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
