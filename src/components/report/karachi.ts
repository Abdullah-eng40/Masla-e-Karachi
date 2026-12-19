// Shared Karachi limits for the report form.
// The server (src/app/api/complaints/route.ts) imports this same file, so there is one source of truth.
export const KARACHI_BOUNDS = { minLat: 24.6, maxLat: 25.2, minLng: 66.6, maxLng: 67.5 };

// Where the map opens when there is no pin yet (central Karachi).
export const KARACHI_CENTER: [number, number] = [24.8607, 67.0011];

export function isWithinKarachi(lat: number | null, lng: number | null): boolean {
  if (lat === null || lng === null) return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  return (
    lat >= KARACHI_BOUNDS.minLat &&
    lat <= KARACHI_BOUNDS.maxLat &&
    lng >= KARACHI_BOUNDS.minLng &&
    lng <= KARACHI_BOUNDS.maxLng
  );
}
