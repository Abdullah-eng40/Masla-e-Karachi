# Tasks: Officer Dashboard

- [x] Create `officer_credentials` table (`0010_officer_access.sql`) with access revoked from `anon`/`authenticated`.
- [x] Add token expiry support (`0015_officer_token_expiry.sql`).
- [x] Build `scripts/create-officer.mjs` to generate per-authority hashed tokens.
- [x] Implement officer token verification (`src/lib/official-token.ts`) ignoring legacy shared token in production.
- [x] Build `GET/PATCH /api/official/complaints` scoped strictly to the officer's authority with audit logging.
- [x] Build `/official` dashboard UI (`OfficialDashboard.tsx`) using shared `components/dashboard/` primitives.
- [x] Support after-photo proof upload and status updates (`in_progress`, `resolved_department`).
- [x] Add unit tests for officer access, wiring, and upload guards.
