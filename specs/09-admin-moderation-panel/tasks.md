# Tasks: Admin Moderation Panel

- [x] Add `admin_users` and `admin_audit_log` tables (`0006_admin_moderation.sql`) and `contact_messages` (`0005_contact_messages.sql`).
- [x] Add DB-backed admin sessions (`0014_admin_sessions.sql`).
- [x] Build `scripts/create-admin.mjs` to generate admin SQL inserts with password hashes.
- [x] Implement session signing and verification (`src/lib/admin-auth.ts`) failing closed with `503` if `ADMIN_SESSION_SECRET` is unset.
- [x] Build auth routes: `login`, `logout`, and `session`.
- [x] Build moderation API (`complaints`, `moderate`) supporting approve, reject, and duplicate merge.
- [x] Build 60-second signed URL endpoint for sensitive media with audit logging.
- [x] Build inbox (`messages`, `messages/[id]`) and audit log (`audit`) endpoints.
- [x] Build `/admin` UI (`AdminPanel.tsx`) displaying photo-check warnings, moderation queue, inbox, and audit log.
- [x] Add unit and security regression tests for admin APIs.
