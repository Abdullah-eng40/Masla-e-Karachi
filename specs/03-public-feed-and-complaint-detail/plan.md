# Plan: Public Feed & Complaint Detail

## Pages & Components
- `src/app/[locale]/feed/page.tsx`, `SortTabs.tsx`, `loading.tsx`
- `src/app/[locale]/complaint/[id]/page.tsx`, `loading.tsx`, `opengraph-image.tsx`
- `src/app/[locale]/page.tsx` (home showcase, stats, live ticker)
- `src/components/complaint/`: `ComplaintCard.tsx`, `ComplaintDetail.tsx`, `StatusBadge.tsx`, `StatusTimeline.tsx`, `BeforeAfterPhotos.tsx`, `AffectedButton.tsx`, `ReportPhotoButton.tsx`, `ShareButtons.tsx`, `share-links.ts`, `types.ts`
- `src/components/home/LiveTicker.tsx`

## API Routes & Data Layer
- `GET /api/complaints` (`src/app/api/complaints/route.ts`)
- `GET /api/complaints/[id]` (`src/app/api/complaints/[id]/route.ts`)
- `POST /api/affected` (`src/app/api/affected/route.ts`)
- `src/app/_lib/data.ts`, `categories.ts`, `format.ts`
- `src/lib/complaint-mapper.ts` (ensures safe public DTOs)

## Verification
- `tests/unit/feed-sort.test.ts`
- `tests/unit/complaint-seo.test.ts`
- `tests/unit/share-links.test.ts`
- `tests/unit/sensitive-data.test.ts`
- `tests/unit/headings-pagination-404.test.ts`
