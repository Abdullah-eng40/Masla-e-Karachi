# Plan: Overdue Cron & Email Alerts

## Config & Route
- `vercel.json` — schedules `/api/cron/overdue` at `0 3 * * *`.
- `src/app/api/cron/overdue/route.ts` — Bearer `CRON_SECRET` check, triggers RPCs, Resend alert emails, media cleanup, and rate-limit purge.

## Database & Libs
- `supabase/migrations/0004_ranking_overdue.sql` (`run_overdue_check` RPC, `service_role` only)
- `supabase/migrations/0012_helpers.sql` (`expire_helper_claims` RPC, `service_role` only)
- `src/lib/media-cleanup.ts`
- `src/lib/secure-compare.ts`

## Verification
- `tests/unit/captcha-cleanup-cron.test.ts`
