# Spec: Tracking & My Complaints

## Goal
Let anonymous citizens check the status of their submitted complaints—including unpublished `pending_review` or rejected reports—using only their tracking code, and keep a local list on their own device without server accounts.

## Requirements
- `/track` accepts a tracking code, hashes it server-side with `TRACKING_CODE_SECRET`, and returns the matching complaint status, timeline, and moderator/officer notes.
- `/my-complaints` reads tracking codes saved in local browser storage and batch-fetches their current status from `/api/my-complaints`.
- Raw tracking codes are never stored in the database or logged.
- Rate limits protect both tracking endpoints from brute-force enumeration.
