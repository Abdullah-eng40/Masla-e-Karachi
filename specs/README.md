# Masla-e-Karachi — Feature Specifications

Every feature of the built project is documented here in its own folder with:

- `spec.md` — Goals, user flows, rules, and security/privacy requirements.
- `plan.md` — Architecture, key files, API routes, and database objects.
- `tasks.md` — Implementation checklist (all tasks completed).

| # | Feature Folder | Summary |
|---|---|---|
| 01 | [01-anonymous-reporting](01-anonymous-reporting/spec.md) | 4-step anonymous reporting, Turnstile, nearby checks, routing, tracking code |
| 02 | [02-media-processing-and-photo-checks](02-media-processing-and-photo-checks/spec.md) | Compression, EXIF/GPS stripping, pHash, GPS match, AI-flag hints, private bucket |
| 03 | [03-public-feed-and-complaint-detail](03-public-feed-and-complaint-detail/spec.md) | Public feed, filtering/sorting, complaint detail, affected button, sharing, OG images |
| 04 | [04-live-map-and-areas](04-live-map-and-areas/spec.md) | Leaflet + OpenStreetMap live map, hero map, area scoreboard & detail pages |
| 05 | [05-tracking-and-my-complaints](05-tracking-and-my-complaints/spec.md) | Tracking-code lookup and device-saved complaints list |
| 06 | [06-community-verification-and-voting](06-community-verification-and-voting/spec.md) | Citizen fix claims, community yes/no voting, vote rounds, reopening |
| 07 | [07-authority-routing-and-rankings](07-authority-routing-and-rankings/spec.md) | 6 authorities, category routing rules, results-based ranking formula |
| 08 | [08-officer-dashboard](08-officer-dashboard/spec.md) | Per-authority hashed tokens, token expiry, officer status updates & proof uploads |
| 09 | [09-admin-moderation-panel](09-admin-moderation-panel/spec.md) | Admin login/sessions, moderation queue, signed sensitive media, inbox, audit log |
| 10 | [10-helpers-and-success-stories](10-helpers-and-success-stories/spec.md) | Verified helpers, claims, solver credit, helper ranking, success stories |
| 11 | [11-overdue-cron-and-email-alerts](11-overdue-cron-and-email-alerts/spec.md) | Daily cron job, overdue flagging, Resend email alerts, cleanup tasks |
| 12 | [12-i18n-themes-and-pwa](12-i18n-themes-and-pwa/spec.md) | English/Urdu RTL, local fonts, themes, intro splash, PWA, notifications |
| 13 | [13-security-privacy-and-infrastructure](13-security-privacy-and-infrastructure/spec.md) | CSP/headers, CSRF, rate limiting, RLS, health, SEO, info pages |
| 14 | [14-demo-mode-and-testing](14-demo-mode-and-testing/spec.md) | Read-only demo mode, 48 fake complaints, generators, Vitest & Playwright suites |
| 15 | [15-gemini-ai-integration](15-gemini-ai-integration/spec.md) | Server-side Google Gemini SDK helper and `/api/ai` route |
