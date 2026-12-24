# Plan: Live Map & Area Pages

## Pages & Components
- `src/app/[locale]/map/page.tsx`, `ComplaintsMap.tsx`, `loading.tsx`
- `src/app/[locale]/areas/[slug]/page.tsx`, `AreaMiniMap.tsx`, `loading.tsx`
- `src/components/home/HeroMap.tsx`
- `src/components/report/karachi.ts` (bounds & area definitions)

## Data & Security
- `src/app/_lib/data.ts` (`getMapPoints`, area aggregations)
- `next.config.ts` CSP allows only `tile.openstreetmap.org` and `*.tile.openstreetmap.org` for map tiles.

## Verification
- `tests/unit/map-no-cdn.test.ts`
- `tests/unit/hero-map.test.ts`
- `tests/unit/area-scoreboard.test.ts`
