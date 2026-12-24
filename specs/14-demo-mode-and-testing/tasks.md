# Tasks: Demo Mode, Asset Generators & Testing

- [x] Build read-only in-memory Supabase demo client (`src/lib/demo/demo-mode.ts`, `demo-db.ts`).
- [x] Generate 48 fake complaints and `supabase/seed-demo.sql` (`scripts/demo-rows.mjs`, `generate-demo-seed.mjs`).
- [x] Create category image, favicon, intro video, and README SVG generator scripts.
- [x] Build shared fake Supabase helper (`tests/helpers/fake-supabase.ts`).
- [x] Write Vitest unit and security test suite across all features (`tests/unit/`).
- [x] Write Playwright E2E smoke test (`tests/e2e/smoke.spec.ts`).
- [x] Wire unified `npm run check` script (`typecheck && lint && test && build`).
