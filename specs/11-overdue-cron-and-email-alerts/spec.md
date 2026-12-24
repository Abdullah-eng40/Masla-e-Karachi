# Spec: Overdue Cron & Email Alerts

## Goal
Automatically hold authorities accountable after 7 days of silence and perform daily maintenance cleanly without manual intervention.

## Responsibilities (Daily at `03:00 UTC`)
1. Flag published complaints with 7+ days of inactivity as `overdue` (`run_overdue_check`).
2. Send overdue alert emails via Resend (`RESEND_API_KEY`, `EMAIL_FROM`, falling back to `OVERDUE_ALERT_EMAIL` when an authority has no `contact_email`). Logs safely and skips email if `EMAIL_FROM` or `RESEND_API_KEY` is missing.
3. Expire helper claims past `HELPER_CLAIM_DAYS` (`expire_helper_claims`).
4. Delete unused/orphaned after-photos.
5. Purge expired rate-limit records.

## Security
- Protected by `CRON_SECRET` Bearer token. Refuses to run without `CRON_SECRET` configured.
