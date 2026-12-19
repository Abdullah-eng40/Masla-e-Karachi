"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { KARACHI_BOUNDS, KARACHI_CENTER, isWithinKarachi } from "./karachi";

export interface LocationMapProps {
  lat: number | null;
  lng: number | null;
  ariaLabel: string;
  /** Called when the person taps the map or finishes dragging the pin inside Karachi. */
  onPick: (lat: number, lng: number) => void;
  /** Called when a tap/drag lands outside Karachi (the pin snaps back). */
  onOutside: () => void;
}

// SVG pin (neon, dark centre) styled by .mek-pin in globals.css. Avoids Leaflet's default marker PNGs, which break under bundlers.
const PIN_ICON = L.divIcon({
  className: "mek-pin",
  html:
    '<svg width="36" height="44" viewBox="0 0 36 44" fill="none" aria-hidden="true" focusable="false">' +
    '<path d="M18 43C18 43 33 28 33 16A15 15 0 0 0 3 16C3 28 18 43 18 43Z" fill="#C3FF01" stroke="#0C1010" stroke-width="2" stroke-linejoin="round"/>' +
    '<circle cx="18" cy="16" r="5.5" fill="#0C1010"/>' +
    "</svg>",
  iconSize: [36, 44],
  iconAnchor: [18, 44],
});

/**
 * Leaflet map (installed from npm, OpenStreetMap tiles) with a draggable pin.
 * Loaded only in the browser via dynamic import in LocationStep.
 */
export default function LocationMap({ lat, lng, ariaLabel, onPick, onOutside }: LocationMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const lastValidRef = useRef<L.LatLng | null>(null);
  const fromMapRef = useRef(false); // true when the last change came from tapping/dragging the map
  const onPickRef = useRef(onPick);
  const onOutsideRef = useRef(onOutside);

  useEffect(() => {
    onPickRef.current = onPick;
    onOutsideRef.current = onOutside;
  });

  // Create the map once.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const map = L.map(el, {
      center: KARACHI_CENTER,
      zoom: 11,
      minZoom: 9,
      maxBounds: L.latLngBounds(
        [KARACHI_BOUNDS.minLat, KARACHI_BOUNDS.minLng],
        [KARACHI_BOUNDS.maxLat, KARACHI_BOUNDS.maxLng]
      ),
      maxBoundsViscosity: 1,
    });

    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map);

    map.on("click", (event: L.LeafletMouseEvent) => {
      const { lat: clickLat, lng: clickLng } = event.latlng;
      if (!isWithinKarachi(clickLat, clickLng)) {
        onOutsideRef.current();
        return;
      }
      fromMapRef.current = true;
      onPickRef.current(clickLat, clickLng);
    });

    mapRef.current = map;
    const timer = window.setTimeout(() => map.invalidateSize(), 0);

    return () => {
      window.clearTimeout(timer);
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, []);

  // Keep the pin in sync with the chosen location.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (lat === null || lng === null) {
      markerRef.current?.remove();
      markerRef.current = null;
      lastValidRef.current = null;
      return;
    }

    const position = L.latLng(lat, lng);
    let marker = markerRef.current;
    if (!marker) {
      const created = L.marker(position, { draggable: true, icon: PIN_ICON, keyboard: true }).addTo(map);
      created.on("dragend", () => {
        const dropped = created.getLatLng();
        if (!isWithinKarachi(dropped.lat, dropped.lng)) {
          if (lastValidRef.current) created.setLatLng(lastValidRef.current);
          onOutsideRef.current();
          return;
        }
        fromMapRef.current = true;
        onPickRef.current(dropped.lat, dropped.lng);
      });
      markerRef.current = created;
      marker = created;
    } else {
      marker.setLatLng(position);
    }
    lastValidRef.current = position;

    // GPS / typed coordinates: jump there. Taps and drags already are where the person looked.
    if (fromMapRef.current) {
      fromMapRef.current = false;
    } else {
      map.setView(position, 16);
    }
  }, [lat, lng]);

  return (
    <div
      ref={containerRef}
      dir="ltr" // Leaflet controls are built for LTR; the text around the map still follows the page direction
      role="application"
      aria-label={ariaLabel}
      className="isolate z-0 h-72 w-full overflow-hidden rounded-2xl border border-line bg-bg-deep sm:h-80"
    />
  );
}
