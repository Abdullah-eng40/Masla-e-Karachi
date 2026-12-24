# Plan: Officer Dashboard

## Pages & Components
- `src/app/[locale]/official/page.tsx`
- `src/app/[locale]/official/OfficialDashboard.tsx`
- Shared dashboard components: `src/components/dashboard/*` (`StatCard`, `Tabs`, `Pager`, `DropZone`, `SecretInput`, `SecureCard`, `Toast`, `ErrorPanel`, `OfflineBanner`)

## API Routes, Libs & Scripts
- `GET/PATCH /api/official/complaints` (`src/app/api/official/complaints/route.ts`)
- `src/lib/official-token.ts` — token hashing, lookup, expiry, and revocation checks.
- `src/lib/secure-compare.ts` — constant-time comparison.
- `scripts/create-officer.mjs` — CLI script printing SQL insert with hashed token.

## Database
- `supabase/migrations/0010_officer_access.sql` (`officer_credentials`)
- `supabase/migrations/0015_officer_token_expiry.sql`

## Verification
- `tests/unit/officer-access.test.ts`
- `tests/unit/official-wiring.test.ts`
- `tests/unit/sec2-officer-helper-upload.test.ts`
