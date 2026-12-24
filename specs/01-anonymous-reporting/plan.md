# Plan: Anonymous Reporting

## UI Components
- Page: `src/app/[locale]/report/page.tsx`
- Wizard: `src/components/report/ReportForm.tsx`
  - `CategoryStep.tsx`
  - `LocationStep.tsx` + `LocationMap.tsx` + `karachi.ts` + `NearbyComplaints.tsx`
  - `PhotoStep.tsx` + `compress-image.ts`
  - `DetailsStep.tsx`
  - `TrackingCodeDisplay.tsx` + `savedCodes.ts`
- Turnstile hook: `src/components/complaint/useTurnstile.tsx`

## API Routes & Server Libs
- `POST /api/complaints` (`src/app/api/complaints/route.ts`) — validates input, checks Turnstile, enforces CSRF & rate limit, auto-routes authority, persists complaint, returns tracking code.
- `GET /api/complaints/nearby` (`src/app/api/complaints/nearby/route.ts`) — calls `find_nearby_complaints` RPC.
- `src/lib/tracking-code.ts` — tracking code generation and HMAC hashing.
- `src/lib/turnstile.ts` — Cloudflare Turnstile verification.
- `src/lib/geocode.ts` — server-side Nominatim reverse geocoding.
- `src/lib/authority-routing.ts` — assigns responsible authority ID.
- `src/lib/nearby.ts` — duplicate/nearby matching logic.

## Database
- `supabase/migrations/0001_schema.sql` (`complaints`, `authorities`)
- `supabase/migrations/0008_split_categories.sql`
- `supabase/migrations/0009_authority_routes.sql`
- `supabase/migrations/0011_duplicate_detection.sql` (`find_nearby_complaints` RPC)

## Verification
- `tests/unit/report-api.test.ts`
- `tests/unit/report-upload-phase5.test.ts`
- `tests/unit/nearby-api.test.ts`
- `tests/unit/turnstile.test.ts`
- `tests/unit/tracking-code.test.ts`
- `tests/unit/tracking-code-notice.test.ts`
