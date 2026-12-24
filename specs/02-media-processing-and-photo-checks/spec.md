# Spec: Media Processing & Photo Checks

## Goal
Protect citizen anonymity by stripping all device/location metadata from uploaded photos on the server, isolating sensitive media in a private bucket, and providing non-blocking authenticity hints to moderators.

## Requirements & Privacy
- Every uploaded image is re-encoded on the server using `sharp` so EXIF, phone model, timestamp, and GPS metadata are permanently removed.
- Non-sensitive media is stored in the public bucket `complaint-media`.
- Sensitive-category media is stored in the private bucket `complaint-media-private` (never publicly accessible).
- Photo checks generate three **hint-only** fields (uploads are never auto-rejected by them):
  - `photo_hash` — perceptual fingerprint for duplicate/reused photo detection (raw hash never leaves the server).
  - `photo_gps_match` — `yes` / `no` / `unknown` comparing EXIF GPS against the submitted pin (raw GPS is never stored).
  - `photo_ai_flag` — detects file metadata markers indicating AI-generated imagery.
- Reused after-photos generate a moderator inbox alert.
- Unused/orphaned and rejected after-photos are cleaned up automatically.
