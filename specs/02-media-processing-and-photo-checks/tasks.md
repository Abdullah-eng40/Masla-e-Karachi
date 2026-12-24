# Tasks: Media Processing & Photo Checks

- [x] Implement server-side upload endpoint (`POST /api/upload`) with size/MIME validation and rate limits.
- [x] Strip EXIF, GPS, device model, and timestamps via `sharp` re-encoding (`src/lib/image.ts`).
- [x] Route sensitive-category uploads to private bucket `complaint-media-private`.
- [x] Validate storage paths against traversal/injection (`src/lib/media-path.ts`).
- [x] Add migration `0013_photo_checks.sql` for `photo_hash`, `photo_gps_match`, and `photo_ai_flag`.
- [x] Add migration `0016_photo_hash_search.sql` for fast duplicate photo detection.
- [x] Implement moderator alert when an after-photo matches an existing complaint fingerprint.
- [x] Implement orphaned/rejected media cleanup (`src/lib/media-cleanup.ts`).
- [x] Add unit tests for image privacy, photo checks, upload guards, and API integration.
