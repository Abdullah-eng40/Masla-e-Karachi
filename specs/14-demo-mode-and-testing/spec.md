# Spec: Demo Mode, Asset Generators & Testing

## Goal
Allow anyone to run and explore the complete UI in 60 seconds without a database using realistic fake data, while backing the entire codebase with fast automated unit and E2E tests.

## Requirements
- **Demo Mode**: When Supabase env vars are missing (in dev or with `NEXT_PUBLIC_DEMO_MODE=true`), an in-memory read-only stand-in serves **48 fake complaints**, authorities, helpers, rankings, and success stories through the real query layer. Writes are refused. Disabled automatically when Supabase keys are set.
- **Asset & Seed Generators**: Scripts to regenerate demo seed SQL/photos, drawn category images, favicons, optimized intro video, and README SVGs.
- **Testing**:
  - Vitest unit test suite (`tests/unit/`) using a shared fake Supabase helper (`tests/helpers/fake-supabase.ts`).
  - Playwright E2E smoke test suite (`tests/e2e/smoke.spec.ts`).
  - Single verification command: `npm run check` (`typecheck && lint && test && build`).
