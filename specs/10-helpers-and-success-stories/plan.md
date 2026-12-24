# Plan: Helpers & Success Stories

## Pages & Components
- `src/app/[locale]/helpers/page.tsx`, `loading.tsx`
- `src/app/[locale]/helpers/[slug]/page.tsx`, `loading.tsx`
- `src/app/[locale]/success-stories/page.tsx`, `loading.tsx`
- `src/components/helpers/HelperBadge.tsx`
- `src/components/complaint/ClaimWorkButton.tsx`

## API Routes, Libs & Scripts
- `POST /api/helper/claims` (`src/app/api/helper/claims/route.ts`)
- `POST /api/helper/claims/[id]/withdraw` (`src/app/api/helper/claims/[id]/withdraw/route.ts`)
- `GET /api/helpers/ranking` (`src/app/api/helpers/ranking/route.ts`)
- `GET /api/helpers/[slug]` (`src/app/api/helpers/[slug]/route.ts`)
- `src/lib/helper-token.ts`, `helper-claims.ts`, `helper-public.ts`, `helper-ranking.ts`
- `scripts/create-helper.mjs`

## Database
- `supabase/migrations/0012_helpers.sql` (`helper_profiles`, `helper_credentials`, `helper_claims`, `helper_ranking_stats`, `expire_helper_claims`)

## Verification
- `tests/unit/helper-claims-api.test.ts`
- `tests/unit/helper-credit-flow.test.ts`
- `tests/unit/helper-privacy.test.ts`
- `tests/unit/helper-ranking.test.ts`
- `tests/unit/helper-token.test.ts`
- `tests/unit/helper-report-app-seo.test.ts`
