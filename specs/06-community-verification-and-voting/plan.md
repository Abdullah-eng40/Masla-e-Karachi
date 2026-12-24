# Plan: Community Verification & Voting

## Components
- `src/components/complaint/VoteButtons.tsx`
- `src/components/complaint/MarkAsFixedButton.tsx`
- `src/components/complaint/own-votes.ts`

## API Routes & Server Libs
- `PATCH /api/complaints/[id]` (`src/app/api/complaints/[id]/route.ts`) — handles `citizen_mark_fixed`, voting, and reopening transitions.
- `src/lib/voting.ts` — threshold parsing, waiting-period enforcement, status transition logic.
- `src/lib/voter.ts` — voter identity hash generation.

## Database
- `supabase/migrations/0003_vote_rounds.sql`

## Verification
- `tests/unit/voting.test.ts`
- `tests/unit/vote-api.test.ts`
- `tests/unit/vote-phase7.test.ts`
