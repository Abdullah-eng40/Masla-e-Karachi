# Plan: Demo Mode, Asset Generators & Testing

## Demo Mode
- `src/lib/demo/demo-mode.ts`
- `src/lib/demo/demo-db.ts`
- `supabase/seed-demo.sql`
- `scripts/demo-rows.mjs`
- `scripts/generate-demo-seed.mjs`

## Asset Generators
- `scripts/generate-category-images.mjs`
- `scripts/generate-favicons.mjs`
- `scripts/generate-readme-assets.py`
- `scripts/optimize-intro-video.sh`

## Tests
- `tests/helpers/fake-supabase.ts`
- `tests/unit/*.test.ts` (70+ unit and security test files)
- `tests/e2e/smoke.spec.ts`

## Verification
- `tests/unit/demo-db.test.ts`
- `tests/unit/categories-sync.test.ts`
- `tests/unit/helpers-small.test.ts`
- `npm run check`
