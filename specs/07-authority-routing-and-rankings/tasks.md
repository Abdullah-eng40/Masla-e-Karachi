# Tasks: Authority Routing & Rankings

- [x] Seed 6 Karachi authorities and category routing rules (`supabase/seed.sql`, `0009_authority_routes.sql`).
- [x] Implement server-side authority routing (`src/lib/authority-routing.ts`).
- [x] Add `authority_ranking_stats` RPC (restricted to `service_role`) excluding duplicates.
- [x] Implement single-source-of-truth ranking formula (`src/lib/ranking.ts`).
- [x] Build `GET /api/rankings` with time-window filters.
- [x] Build `/rankings`, `/authorities`, and `/authorities/[slug]` pages with loading skeletons.
- [x] Add `published_at` trigger (`0007_published_at_trigger.sql`) for accurate average resolution time.
- [x] Add unit tests for ranking math, routing, seeding, and trigger logic.
