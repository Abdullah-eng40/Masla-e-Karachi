# Spec: Admin Moderation Panel

## Goal
Keep the public platform accurate, safe, and free of abuse by requiring human moderation before any complaint becomes public, sealing sensitive media behind audited short-lived signed URLs, and giving moderators a message inbox and full audit trail.

## Security & Rules
- Admin routes require `ADMIN_SESSION_SECRET` (at least 32 chars); otherwise `/api/admin/*` returns `503`.
- Sessions are backed by signed HTTP-only cookies and `admin_sessions` (`0014_admin_sessions.sql`).
- Admin accounts are created out-of-band with `node scripts/create-admin.mjs <email> <role>` (outputs SQL with password hash).
- Moderators can **approve**, **reject**, or **merge as duplicate** complaints.
- Queue shows non-blocking photo-check warnings (`photo_gps_match`, `photo_ai_flag`, duplicate hash).
- Sensitive complaint media is viewed only via **60-second signed URLs** (`GET /api/admin/complaints/[id]/media`), and every view is logged in `admin_audit_log`.
- Contact form messages, citizen "photo looks wrong" flags, new-helper fix notices, and reused-after-photo alerts appear in the moderator inbox.
