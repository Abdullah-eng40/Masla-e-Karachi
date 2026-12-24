# Plan: Authority Routing & Rankings

## Pages
- `src/app/[locale]/rankings/page.tsx`, `loading.tsx`
- `src/app/[locale]/authorities/page.tsx`, `loading.tsx`
- `src/app/[locale]/authorities/[slug]/page.tsx`, `loading.tsx`

## API Routes & Server Libs
- `GET /api/rankings` (`src/app/api/rankings/route.ts`)
- `src/lib/ranking.ts` — ranking formula.
- `src/lib/authority-routing.ts` — maps category/town to authority.

## Database
- `supabase/migrations/0001_schema.sql` (`authorities`)
- `supabase/migrations/0004_ranking_overdue.sql` (`authority_ranking_stats` RPC)
- `supabase/migrations/0007_published_at_trigger.sql`
- `supabase/migrations/0009_authority_routes.sql` (`authority_routes`)
- `supabase/migrations/0011_duplicate_detection.sql` (excludes duplicates in `authority_ranking_stats`)
- `supabase/seed.sql` (6 authorities + routes)

## Verification
- `tests/unit/ranking.test.ts`
- `tests/unit/authority-routing.test.ts`
- `tests/unit/seed-split.test.ts`
- `tests/unit/published-at-trigger.test.ts`
