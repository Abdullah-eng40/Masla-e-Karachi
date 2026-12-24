# Tasks: Helpers & Success Stories

- [x] Add `helper_profiles`, `helper_credentials`, `helper_claims`, `helper_ranking_stats`, and `expire_helper_claims` (`0012_helpers.sql`).
- [x] Build `scripts/create-helper.mjs` enforcing `HELPER_ALLOW_PARTY=false` by default.
- [x] Implement SHA-256 helper token auth (`src/lib/helper-token.ts`).
- [x] Implement claim/withdraw APIs (`POST /api/helper/claims`, `POST /api/helper/claims/[id]/withdraw`) enforcing active limits and non-sensitive restriction.
- [x] Integrate helper fix submission with community voting and department-override credit rules.
- [x] Implement helper ranking formula (`solved - 5 × rejected` in `src/lib/helper-ranking.ts`).
- [x] Build `/helpers`, `/helpers/[slug]`, and `/success-stories` pages plus `HelperBadge` and `ClaimWorkButton`.
- [x] Add "new helper" badge and moderator inbox alerts for first fixes.
- [x] Add unit tests covering helper claims, credit flow, privacy, ranking, tokens, and SEO.
