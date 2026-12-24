# Spec: Officer Dashboard

## Goal
Provide each Karachi authority with a scoped, private dashboard where officers can view only their own complaints, reply, move statuses forward, and upload resolution proof photos.

## Security & Rules
- Each officer receives a unique token generated via `node scripts/create-officer.mjs <authority-slug> "<label>"`.
- Only the token's hash is stored in `officer_credentials` (with revocation and expiry support via `0015_officer_token_expiry.sql`).
- Officers can only see and act on complaints assigned to their own `authority_id`.
- Every officer action is recorded in `admin_audit_log`.
- Legacy shared `OFFICIAL_ACCESS_TOKEN` is dev-only and ignored in production.
- Constant-time token verification prevents timing attacks.
