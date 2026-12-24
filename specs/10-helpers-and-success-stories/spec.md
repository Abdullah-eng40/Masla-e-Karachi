# Spec: Helpers & Success Stories

## Goal
Recognize verified individuals and NGOs who step in to fix Karachi civic issues, while keeping credit fair, fraud-resistant, non-political, and verified by neighbours.

## Rules
- Helpers are created by admins via `node scripts/create-helper.mjs <type> "<name_en>" "<name_ur>"` (no self-registration).
- `party` helper type is blocked unless `HELPER_ALLOW_PARTY=true` (platform remains non-political by default).
- Each helper gets a one-time token (`mek_help_...`); only its SHA-256 hash is stored in `helper_credentials`.
- Helper authenticates via `x-helper-token` header:
  - Claim complaint: `POST /api/helper/claims` (one active claim per complaint; max `HELPER_MAX_ACTIVE_CLAIMS`, default 5; sensitive complaints cannot be claimed).
  - Withdraw claim: `POST /api/helper/claims/[id]/withdraw`.
  - Submit fix proof: `PATCH /api/complaints/[id]` with `citizen_mark_fixed` (no captcha required for valid helper token).
- Claim expires automatically after `HELPER_CLAIM_DAYS` (default 14, min 3) via daily cron (`expire_helper_claims`).
- While a helper's claim is active, anonymous "fixed" claims return `409`.
- Credit (`complaints.solved_by_helper_id`) appears publicly only when community voting confirms `resolved_community`. If the department resolves it first, the department keeps credit.
- Ranking formula (`src/lib/helper-ranking.ts`): `solved - 5 × rejected`.
- Helpers with fewer than 3 settled fixes carry a "new" badge and alert moderators on their first fixes.
