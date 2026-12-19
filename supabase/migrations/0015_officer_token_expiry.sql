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
