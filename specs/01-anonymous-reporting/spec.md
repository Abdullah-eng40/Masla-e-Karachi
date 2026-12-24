# Spec: Anonymous Reporting

## Goal
Allow any Karachi resident to submit a civic complaint in 4 quick steps with zero account, phone number, or email, while protecting the platform against spam and duplicates.

## User Flow
1. **Category** — Pick the problem category (including split/sensitive categories).
2. **Location** — Drop a pin on the Karachi map (or use GPS), auto-resolving area/town via server-side reverse geocoding, and display nearby open complaints to prevent duplicates.
3. **Photo / Video** — Attach media (compressed on the device before upload).
4. **Details & Submit** — Write a short description, pass Cloudflare Turnstile bot check, and submit.
5. **Tracking Code** — Receive a one-time tracking code (also optionally saved locally on the device).

## Requirements & Privacy
- No personal identity fields (name, email, phone) are collected or stored.
- New complaints always start in `pending_review` and are hidden from public feeds until approved.
- Tracking codes are stored only as HMAC hashes using `TRACKING_CODE_SECRET`.
- Turnstile verification (`TURNSTILE_SECRET_KEY`) is mandatory in production.
- Sensitive categories (extortion, drugs, illegal liquor) are marked `is_sensitive = true` and sealed from public media/description/exact coordinates.
- Same-origin CSRF guard and DB-backed rate limits protect submission and nearby lookup endpoints.
