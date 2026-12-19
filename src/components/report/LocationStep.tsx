"use client";

import { useCallback, useState } from "react";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { Button, Icon, Input, cn } from "@/components/ui";
import { getLocaleFromPathname } from "@/components/layout/locale";
import { formatMessage, getMessages } from "@/messages";
import { isWithinKarachi } from "./karachi";

export interface LocationValue {
  lat: number | null;
  lng: number | null;
  accuracy: number | null;
  source: "gps" | "manual" | "map" | null;
}

export const EMPTY_LOCATION: LocationValue = {
  lat: null,
  lng: null,
  accuracy: null,
  source: null,
};

export interface LocationStepProps {
  value: LocationValue;
  onChange: (value: LocationValue) => void;
  className?: string;
}

// Leaflet touches `window`, so the map is loaded in the browser only (no SSR).
const LocationMap = dynamic(() => import("./LocationMap"), {
  ssr: false,
  loading: () => (
    <div
      aria-busy="true"
      className="skeleton h-72 w-full rounded-2xl border border-line sm:h-80"
    />
  ),
});

/**
 * Step 2 of the report form: where is the problem?
 * Real OpenStreetMap map with a draggable pin, a "find my location" (GPS)
 * button, and typed latitude/longitude as a fallback. Only spots inside
 * Karachi are accepted (same limits the server checks).
 */
export default function LocationStep({ value, onChange, className }: LocationStepProps) {
  const pathname = usePathname();
  const locale = getLocaleFromPathname(pathname);
  const t = getMessages(locale).report;
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleOutside = useCallback(() => setError(t.outsideKarachi), [t]);

  const handlePick = useCallback(
    (lat: number, lng: number) => {
      setError(null);
      onChange({ lat, lng, accuracy: null, source: "map" });
    },
    [onChange]
  );

  const handleUseGps = () => {
    if (!("geolocation" in navigator)) {
      setError(t.geoUnsupported);
      return;
    }

    setLocating(true);
    setError(null);

    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating(false);
        const { latitude, longitude, accuracy } = position.coords;
        if (!isWithinKarachi(latitude, longitude)) {
          setError(t.outsideKarachi);
          return;
        }
        onChange({ lat: latitude, lng: longitude, accuracy, source: "gps" });
      },
      () => {
        setError(t.geoFailed);
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  const handleManualChange = (field: "lat" | "lng", raw: string) => {
    const num = raw.trim() === "" ? null : Number(raw);
    setError(null);
    onChange({
      lat: field === "lat" ? num : value.lat,
      lng: field === "lng" ? num : value.lng,
      accuracy: null,
      source: "manual",
    });
  };

  const hasBoth = value.lat !== null && value.lng !== null;
  const inside = isWithinKarachi(value.lat, value.lng);
  const shownError = error ?? (hasBoth && !inside ? t.outsideKarachi : null);

  return (
    <div className={cn("flex flex-col gap-5", className)}>
      <div>
        <h2 className="text-xl font-semibold text-ink sm:text-2xl">{t.whereProblem}</h2>
        <p className="mt-1 text-sm text-ink-3">{t.locationHint}</p>
      </div>

      <Button type="button" variant="outline" onClick={handleUseGps} loading={locating} fullWidth>
        {!locating && <Icon name="target" size={18} />}
        {t.findLocation}
      </Button>

      {shownError && (
        <p
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-danger/40 bg-danger/10 p-3 text-sm text-danger"
        >
          <Icon name="alert-triangle" size={18} className="mt-1" />
          <span>{shownError}</span>
        </p>
      )}

      <div className="relative">
        <LocationMap
          lat={inside ? value.lat : null}
          lng={inside ? value.lng : null}
          ariaLabel={t.mapLabel}
          onPick={handlePick}
          onOutside={handleOutside}
        />
        {!inside && (
          <span className="pointer-events-none absolute start-3 top-3 z-10 inline-flex items-center gap-2 rounded-full border border-line bg-bg/90 px-3 py-1.5 text-xs font-medium text-ink-2">
            <Icon name="map-pin" size={14} className="text-neon" />
            {t.dropPin}
          </span>
        )}
      </div>

      {inside ? (
        <p
          role="status"
          className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-neon/30 bg-neon/10 px-3.5 py-2.5 text-sm text-ink motion-safe:animate-fade-in"
        >
          <span className="inline-flex items-center gap-2 font-medium text-neon">
            <Icon name="check-circle" size={18} />
            {t.locationSelected}
          </span>
          <span dir="ltr" className="font-mono text-xs text-ink-2">
            {value.lat?.toFixed(5)}, {value.lng?.toFixed(5)}
          </span>
          {value.source === "gps" && value.accuracy !== null && (
            <span className="text-xs text-ink-3">
              {formatMessage(t.gpsAccuracy, { meters: Math.round(value.accuracy) })}
            </span>
          )}
        </p>
      ) : (
        !hasBoth && <p className="text-center text-xs text-ink-3">{t.noLocation}</p>
      )}

      <details className="group rounded-xl border border-line bg-surface-2/60">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-4 py-3 text-sm font-medium text-ink-2 transition-colors hover:text-ink [&::-webkit-details-marker]:hidden">
          {t.manualCoords}
          <Icon name="chevron-down" size={18} className="transition-transform duration-200 group-open:rotate-180" />
        </summary>
        <div className="grid grid-cols-2 gap-3 border-t border-line/60 p-4">
          <Input
            label={t.latitude}
            type="number"
            step="any"
            inputMode="decimal"
            dir="ltr"
            value={value.lat ?? ""}
            onChange={(e) => handleManualChange("lat", e.target.value)}
            placeholder="24.8607"
          />
          <Input
            label={t.longitude}
            type="number"
            step="any"
            inputMode="decimal"
            dir="ltr"
            value={value.lng ?? ""}
            onChange={(e) => handleManualChange("lng", e.target.value)}
            placeholder="67.0011"
          />
        </div>
      </details>
    </div>
  );
}
