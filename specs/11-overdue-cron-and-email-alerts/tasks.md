# Tasks: Overdue Cron & Email Alerts

- [x] Configure daily Vercel cron schedule in `vercel.json` (`0 3 * * *`).
- [x] Protect `/api/cron/overdue` with constant-time `CRON_SECRET` Bearer validation.
- [x] Run `run_overdue_check` RPC to mark silent complaints as `overdue`.
- [x] Integrate Resend email alerts using `RESEND_API_KEY`, `EMAIL_FROM`, and `OVERDUE_ALERT_EMAIL` fallback.
- [x] Run `expire_helper_claims` RPC to close overdue helper claims.
- [x] Trigger unused after-photo cleanup (`src/lib/media-cleanup.ts`) and rate-limit row purge.
- [x] Add unit tests in `tests/unit/captcha-cleanup-cron.test.ts`.
