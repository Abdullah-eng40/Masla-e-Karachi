# Plan: Media Processing & Photo Checks

## API Routes & Server Libs
- `POST /api/upload` (`src/app/api/upload/route.ts`) — validates file type/size, enforces CSRF & rate limits, processes image via `sharp`, uploads to public or private bucket, returns storage path and check hints.
- `src/lib/image.ts` — EXIF/GPS stripping, re-encoding, perceptual hashing (`photo_hash`), GPS proximity check (`photo_gps_match`), AI marker check (`photo_ai_flag`).
- `src/lib/media-path.ts` — strict storage path validation.
- `src/lib/media-cleanup.ts` — removes unused/rejected after-photos.
- `src/lib/supabase/server.ts` — exports `MEDIA_BUCKET` (`complaint-media`) and `PRIVATE_MEDIA_BUCKET` (`complaint-media-private`).

## Database
- `supabase/policies.sql` — bucket visibility and access rules.
- `supabase/migrations/0013_photo_checks.sql` — `photo_hash`, `photo_gps_match`, `photo_ai_flag` columns.
- `supabase/migrations/0016_photo_hash_search.sql` — indexed photo hash lookup.

## Verification
- `tests/unit/image-privacy.test.ts`
- `tests/unit/image-checks.test.ts`
- `tests/unit/photo-check-api.test.ts`
- `tests/unit/sec2-officer-helper-upload.test.ts`
- `tests/unit/report-upload-phase5.test.ts`
