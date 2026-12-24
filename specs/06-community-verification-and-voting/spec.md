# Spec: Community Verification & Voting

## Goal
Ensure "fixed" means verified by the neighbours who live there—not just claimed by an authority or a stranger.

## Rules & Thresholds
- **Department fix (`resolved_department`)**: Neighbours can vote if it is still broken; enough `NO` votes (`VOTE_NO_THRESHOLD`, default 5, min 3) reopen the complaint (`reopened`).
- **Citizen/Helper fix (`citizen_fix_pending`)**: Requires after-photo proof.
  - Confirmed as `resolved_community` after `VOTE_CITIZEN_FIX_YES_THRESHOLD` (default 10, min 5) `YES` votes **and** after waiting `VOTE_CITIZEN_FIX_MIN_MINUTES` (default 60 min in prod, 0 in dev).
  - Rejected back to `published` after `VOTE_NO_THRESHOLD` `NO` votes (deletes after-photo and clears helper credit).
- **Normal fix claim votes**: `VOTE_YES_THRESHOLD` / `VOTE_NO_THRESHOLD` (default 5, min 3).
- **Vote rounds**: Every new claim increments the vote round (`0003_vote_rounds.sql`) so previous votes cannot bleed into a new round.
- **Voter anonymity**: Voter identities are hashed using `VOTER_HASH_SECRET` (or derived from `TRACKING_CODE_SECRET`) and stored as hashes only.
- One vote per voter per round.
