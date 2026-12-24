# Tasks: Public Feed & Complaint Detail

- [x] Build public feed page with category, status, search filters, sort tabs, and pagination.
- [x] Build home page with live stats and ticker (`LiveTicker.tsx`).
- [x] Build complaint detail page with `StatusTimeline`, `StatusBadge`, and `BeforeAfterPhotos`.
- [x] Implement "I am affected too" counter (`AffectedButton.tsx`, `POST /api/affected`).
- [x] Implement "This photo looks wrong" report flow to moderator inbox (`ReportPhotoButton.tsx`).
- [x] Add share links (`ShareButtons.tsx`, `share-links.ts`) and dynamic OpenGraph image (`opengraph-image.tsx`).
- [x] Enforce public DTO mapping to strip sensitive/internal fields (`src/lib/complaint-mapper.ts`).
- [x] Add loading skeletons and SEO metadata for feed and detail pages.
- [x] Add unit tests for sorting, sharing, sensitive field hiding, pagination, and SEO.
