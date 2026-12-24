# Plan: Tracking & My Complaints

## Pages & Components
- `src/app/[locale]/track/page.tsx`, `TrackForm.tsx`, `TrackIdlePanel.tsx`
- `src/app/[locale]/my-complaints/page.tsx`, `MyComplaintsList.tsx`
- `src/components/report/savedCodes.ts` (device-local storage helper)

## API Routes & Server Libs
- `POST /api/track` (`src/app/api/track/route.ts`)
- `POST /api/my-complaints` (`src/app/api/my-complaints/route.ts`)
- `src/lib/tracking-code.ts`

## Verification
- `tests/unit/track-idle-panel.test.ts`
- `tests/unit/my-complaints-api.test.ts`
- `tests/unit/device-save.test.ts`
- `tests/unit/tracking-code.test.ts`
