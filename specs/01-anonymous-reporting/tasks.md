# Tasks: Anonymous Reporting

- [x] Build 4-step report wizard (`CategoryStep`, `LocationStep`, `PhotoStep`, `DetailsStep`).
- [x] Add Leaflet pin map constrained to Karachi bounds (`LocationMap.tsx`, `karachi.ts`).
- [x] Add server-side reverse geocoding (`src/lib/geocode.ts`).
- [x] Implement nearby/duplicate complaint lookup (`GET /api/complaints/nearby`, `NearbyComplaints.tsx`, migration `0011_duplicate_detection.sql`).
- [x] Implement client-side image compression (`compress-image.ts`).
- [x] Integrate Cloudflare Turnstile verification (`useTurnstile.tsx`, `src/lib/turnstile.ts`).
- [x] Implement `POST /api/complaints` with validation, rate limiting, CSRF guard, and authority routing.
- [x] Generate and hash anonymous tracking codes (`src/lib/tracking-code.ts`, `TrackingCodeDisplay.tsx`).
- [x] Add local device tracking code saving (`savedCodes.ts`).
- [x] Seal sensitive complaint categories (`is_sensitive`).
- [x] Add unit tests covering report API, nearby API, Turnstile, and tracking codes.
