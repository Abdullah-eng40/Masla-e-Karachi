# Tasks: Community Verification & Voting

- [x] Add vote rounds schema (`0003_vote_rounds.sql`).
- [x] Implement voter identity hashing (`src/lib/voter.ts`) using `VOTER_HASH_SECRET` / `TRACKING_CODE_SECRET`.
- [x] Implement vote thresholds and citizen-fix waiting window (`src/lib/voting.ts`).
- [x] Build `MarkAsFixedButton.tsx` with after-photo upload and Turnstile guard (exempt for valid helpers).
- [x] Build `VoteButtons.tsx` and local vote state (`own-votes.ts`).
- [x] Handle `resolved_community`, rejection rollback + after-photo deletion, and `reopened` transitions in `PATCH /api/complaints/[id]`.
- [x] Add unit tests for voting rules, vote API, and phase-7 hardening.
