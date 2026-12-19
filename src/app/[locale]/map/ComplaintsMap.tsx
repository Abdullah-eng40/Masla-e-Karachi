"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import type { LayerGroup, Map as LeafletMap, Marker } from "leaflet";
import "leaflet/dist/leaflet.css";
import StatusBadge from "@/components/complaint/StatusBadge";
import { STATUS_META, type ComplaintStatus } from "@/components/complaint/types";
import { Button, CategoryIcon, Icon, cn } from "@/components/ui";
import { formatMessage, getMessages } from "@/messages";
import { formatNumber } from "../../_lib/format";
import { SERVER_CATEGORIES } from "../../_lib/categories";
import type { MapPoint } from "../../_lib/data";

/**
 * Live map. Leaflet comes from the npm package (bundled with the site, no CDN script), tiles come from
 * free OpenStreetMap (darkened with CSS, see globals.css). Pins are inline-SVG divIcons, so Leaflet's
 * default marker PNGs (which break under bundlers) are never used. Leaflet touches `window` when it is
 * imported and this file is also rendered on the server, so the library is imported inside an effect.
 *
 * Pin language (same as the Home hero):
 *   pending      white outline, white dot
 *   in progress  neon outline, neon dot, soft halo
 *   resolved     solid neon with a check
 *   reopened     red outline with an exclamation mark
 * Colour is never the only signal: the shapes differ, and every pin has a text label in its popup and in the list.
 */

const KARACHI_CENTER: [number, number] = [24.8607, 67.0011];
const PAGE_SIZE = 20;

const GROUPS = ["pending", "inProgress", "resolved", "reopened"] as const;
type Group = (typeof GROUPS)[number];

function groupOf(status: string): Group {
  switch (status) {
    case "in_progress":
      return "inProgress";
    case "resolved_department":
    case "resolved_community":
      return "resolved";
    case "reopened":
      return "reopened";
    default:
      return "pending";
  }
}

const NEON = "#C3FF01";
const DARK = "#0C1010";
const WHITE = "#FFFFFF";
const DANGER = "#FF5C5C";

function pinSvg(group: Group, size = 28): string {
  const open = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="-14 -14 28 28" aria-hidden="true" focusable="false">`;
  const bodies: Record<Group, string> = {
    pending: `<circle r="9" fill="${DARK}" stroke="${WHITE}" stroke-width="2"/><circle r="3" fill="${WHITE}"/>`,
    inProgress: `<circle r="13" fill="${NEON}" fill-opacity="0.18"/><circle r="9" fill="${DARK}" stroke="${NEON}" stroke-width="2"/><circle r="3" fill="${NEON}"/>`,
    resolved: `<circle r="11" fill="${NEON}"/><path d="M-4.5 0.5l3 3 6-6.5" fill="none" stroke="${DARK}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`,
    reopened: `<circle r="9" fill="${DARK}" stroke="${DANGER}" stroke-width="2"/><path d="M0 -4.5V1" stroke="${DANGER}" stroke-width="2" stroke-linecap="round"/><circle cy="4.5" r="1.3" fill="${DANGER}"/>`,
  };
  return `${open}${bodies[group]}</svg>`;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
}

/** A pin drawn from the same SVG string the map uses, so legend and map can never drift apart. */
function PinGlyph({ group, size = 20 }: { group: Group; size?: number }) {
  return <span className="inline-flex shrink-0" aria-hidden="true" dangerouslySetInnerHTML={{ __html: pinSvg(group, size) }} />;
}

export interface ComplaintsMapProps {
  points: MapPoint[];
  locale: "en" | "ur";
}

type LeafletModule = typeof import("leaflet");

export default function ComplaintsMap({ points, locale }: ComplaintsMapProps) {
  const isUrdu = locale === "ur";
  const messages = getMessages(locale);
  const t = messages.map;

  const containerRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const leafletRef = useRef<LeafletModule | null>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const layerRef = useRef<LayerGroup | null>(null);
  const markersRef = useRef<Map<string, Marker>>(new Map());

  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [groupFilter, setGroupFilter] = useState<Group | "all">("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [shown, setShown] = useState(PAGE_SIZE);

  const categoryLabels = useMemo(
    () => Object.fromEntries(SERVER_CATEGORIES.map((c) => [c.id, isUrdu ? c.labelUr : c.labelEn])) as Record<string, string>,
    [isUrdu]
  );
  const groupLabels: Record<Group, string> = {
    pending: t.groupPending,
    inProgress: t.groupInProgress,
    resolved: t.groupResolved,
    reopened: t.groupReopened,
  };

  // Points that pass the category filter: the status chips show counts for these.
  const inCategory = useMemo(
    () => (categoryFilter === "all" ? points : points.filter((p) => p.category === categoryFilter)),
    [points, categoryFilter]
  );
  const groupCounts = useMemo(() => {
    const counts: Record<Group, number> = { pending: 0, inProgress: 0, resolved: 0, reopened: 0 };
    for (const p of inCategory) counts[groupOf(p.status)] += 1;
    return counts;
  }, [inCategory]);
  const filtered = useMemo(
    () => (groupFilter === "all" ? inCategory : inCategory.filter((p) => groupOf(p.status) === groupFilter)),
    [inCategory, groupFilter]
  );
  const activeId = selectedId && filtered.some((p) => p.id === selectedId) ? selectedId : null;
  const hasFilters = groupFilter !== "all" || categoryFilter !== "all";

  function resetFilters() {
    setGroupFilter("all");
    setCategoryFilter("all");
    setShown(PAGE_SIZE);
  }

  // 1) Create the map once (and again after "Reload map").
  useEffect(() => {
    let cancelled = false;
    let map: LeafletMap | null = null;
    const markers = markersRef.current;

    import("leaflet")
      .then((leaflet) => {
        const L = (leaflet.default ?? leaflet) as LeafletModule;
        if (cancelled || !containerRef.current) return;
        map = L.map(containerRef.current, { scrollWheelZoom: true }).setView(KARACHI_CENTER, 11);
        L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
          maxZoom: 19,
          attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        }).addTo(map);
        layerRef.current = L.layerGroup().addTo(map);
        leafletRef.current = L;
        mapRef.current = map;
        setReady(true);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });

    return () => {
      cancelled = true;
      markers.clear();
      layerRef.current = null;
      leafletRef.current = null;
      mapRef.current = null;
      if (map) map.remove();
    };
  }, [attempt]);

  // 2) Draw the pins for the current filters and fit the view to them.
  useEffect(() => {
    const L = leafletRef.current;
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!ready || !L || !map || !layer) return;

    layer.clearLayers();
    markersRef.current.clear();

    const icons = Object.fromEntries(
      GROUPS.map((g) => [g, L.divIcon({ className: "mek-marker", html: pinSvg(g), iconSize: [28, 28], iconAnchor: [14, 14], popupAnchor: [0, -14] })])
    ) as Record<Group, ReturnType<typeof L.divIcon>>;

    const dir = isUrdu ? "rtl" : "ltr";
    const bounds: [number, number][] = [];

    for (const point of filtered) {
      if (!Number.isFinite(point.latitude) || !Number.isFinite(point.longitude)) continue;
      const group = groupOf(point.status);
      const meta = STATUS_META[point.status as ComplaintStatus];
      const statusLabel = meta ? (isUrdu ? meta.labelUr : meta.labelEn) : point.status;
      const category = categoryLabels[point.category] ?? point.category;

      const marker = L.marker([point.latitude, point.longitude], {
        icon: icons[group],
        title: `${category} - ${point.areaName}`,
        alt: category,
        riseOnHover: true,
      });
      marker.bindPopup(
        `<div class="mek-popup" dir="${dir}">
           <p class="mek-popup-title">${escapeHtml(category)}</p>
           <p class="mek-popup-area">${escapeHtml(point.areaName)}</p>
           <p class="mek-popup-meta"><span class="mek-popup-status mek-popup-status--${group}">${escapeHtml(statusLabel)}</span><span dir="ltr">${escapeHtml(point.authorityShortName)}</span></p>
           <a class="mek-popup-link" href="/${locale}/complaint/${encodeURIComponent(point.id)}">${escapeHtml(t.openDetails)}
             <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12h16M14 6l6 6-6 6"/></svg>
           </a>
         </div>`,
        { autoPanPadding: [24, 24] }
      );
      marker.on("popupopen", () => setSelectedId(point.id));
      marker.on("popupclose", () => setSelectedId((current) => (current === point.id ? null : current)));
      marker.addTo(layer);
      markersRef.current.set(point.id, marker);
      bounds.push([point.latitude, point.longitude]);
    }

    if (bounds.length > 1) map.fitBounds(bounds, { padding: [40, 40], maxZoom: 15 });
    else if (bounds.length === 1) map.setView(bounds[0], 14);
    else map.setView(KARACHI_CENTER, 11);
  }, [ready, filtered, locale, isUrdu, categoryLabels, t.openDetails]);

  // 3) Highlight the selected pin. Choosing a complaint in the list flies to it and opens its popup.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    markersRef.current.forEach((marker, id) => marker.getElement()?.classList.toggle("is-active", id === activeId));
    if (!activeId) return;
    const marker = markersRef.current.get(activeId);
    if (marker && !marker.isPopupOpen()) {
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      map.flyTo(marker.getLatLng(), Math.max(map.getZoom(), 15), { animate: !reduce, duration: 0.6 });
      marker.openPopup();
    }
  }, [ready, activeId, filtered]);

  // 4) When a pin is chosen on the map, bring its row into view inside the list (never scrolls the page).
  useEffect(() => {
    const list = listRef.current;
    if (!activeId || !list) return;
    const row = list.querySelector<HTMLElement>(`[data-id="${CSS.escape(activeId)}"]`);
    if (row) list.scrollTo({ top: Math.max(0, row.offsetTop - 72), behavior: "smooth" });
  }, [activeId]);

  const visible = filtered.slice(0, shown);

  const chip = (active: boolean) =>
    cn(
      "inline-flex min-h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-full border px-4 text-sm font-medium transition-[background-color,border-color,color,box-shadow] duration-200",
      active
        ? "border-ink bg-ink text-bg"
        : "border-line bg-surface-2 text-ink-2 hover:border-neon/60 hover:text-neon"
    );
  const rowClass = "no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-0.5 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0";
  const rowLabel = "tracking-overline text-xs font-medium text-ink-3 sm:w-20 sm:shrink-0";
  const mapHeight = "h-[58vh] min-h-[420px] lg:h-[72vh] lg:min-h-[520px]";

  return (
    <div className="flex flex-col gap-4">
      {/* ------------------------------------------------------------ Filters */}
      <div className="card-surface flex flex-col gap-4 p-4 sm:p-5">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
          <span className={rowLabel}>{messages.feed.filterStatus}</span>
          <div className={rowClass}>
            <button type="button" aria-pressed={groupFilter === "all"} onClick={() => { setGroupFilter("all"); setShown(PAGE_SIZE); }} className={chip(groupFilter === "all")}>
              {messages.feed.filterAll}
              <span className="font-mono text-xs tabular opacity-80">{formatNumber(inCategory.length, locale)}</span>
            </button>
            {GROUPS.map((group) => (
              <button
                key={group}
                type="button"
                aria-pressed={groupFilter === group}
                onClick={() => { setGroupFilter(group); setShown(PAGE_SIZE); }}
                className={chip(groupFilter === group)}
              >
                <PinGlyph group={group} size={18} />
                {groupLabels[group]}
                <span className="font-mono text-xs tabular opacity-80">{formatNumber(groupCounts[group], locale)}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
          <span className={rowLabel}>{messages.feed.filterCategory}</span>
          <div className={rowClass}>
            <button type="button" aria-pressed={categoryFilter === "all"} onClick={() => { setCategoryFilter("all"); setShown(PAGE_SIZE); }} className={chip(categoryFilter === "all")}>
              {messages.feed.filterAll}
            </button>
            {SERVER_CATEGORIES.filter((c) => c.id !== "sensitive_activity").map((c) => (
              <button key={c.id} type="button" aria-pressed={categoryFilter === c.id} onClick={() => { setCategoryFilter(c.id); setShown(PAGE_SIZE); }} className={chip(categoryFilter === c.id)}>
                <CategoryIcon id={c.id} size={16} />
                {isUrdu ? c.labelUr : c.labelEn}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem] xl:grid-cols-[minmax(0,1fr)_24rem]">
        {/* ---------------------------------------------------------------- Map */}
        <div className={cn("relative overflow-hidden rounded-2xl border border-line bg-bg-deep", mapHeight)}>
          <div ref={containerRef} dir="ltr" role="region" aria-label={t.mapLabel} className="h-full w-full" />

          {!ready && !failed && (
            <div className="skeleton absolute inset-0 z-10 flex items-center justify-center" role="status">
              <span className="rounded-full border border-line bg-bg-deep/90 px-4 py-2 text-sm text-ink-2">{t.mapLoading}</span>
            </div>
          )}

          {failed && (
            <div role="alert" className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-4 bg-bg-deep px-6 text-center">
              <span className="flex h-14 w-14 items-center justify-center rounded-full border border-danger/40 bg-danger/10 text-danger" aria-hidden="true">
                <Icon name="wifi-off" size={26} />
              </span>
              <p className="max-w-sm text-sm text-ink-2 sm:text-base">{t.loadError}</p>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setFailed(false);
                  setReady(false);
                  setAttempt((n) => n + 1);
                }}
              >
                <Icon name="refresh" size={18} />
                {t.retry}
              </Button>
            </div>
          )}

          {ready && points.length === 0 && (
            <div className="absolute inset-x-4 top-4 z-10 mx-auto flex max-w-md flex-col items-center gap-3 rounded-2xl border border-line bg-bg-deep/95 p-5 text-center">
              <p className="text-sm text-ink-2">{t.emptyMap}</p>
              <Link href={`/${locale}/report`} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-lime px-5 text-sm font-semibold text-on-lime transition-shadow">
                <Icon name="plus" size={16} />
                {messages.feed.reportCta}
              </Link>
            </div>
          )}

          {ready && points.length > 0 && filtered.length === 0 && (
            <div className="absolute inset-x-4 top-4 z-10 mx-auto flex max-w-md flex-wrap items-center justify-center gap-3 rounded-2xl border border-line bg-bg-deep/95 px-5 py-3 text-center">
              <p className="text-sm text-ink-2">{t.noMatch}</p>
              <button type="button" onClick={resetFilters} className="link-underline text-sm font-semibold text-neon">
                {t.resetFilters}
              </button>
            </div>
          )}
        </div>

        {/* --------------------------------------------------------------- List */}
        <aside className={cn("card-surface flex min-h-0 max-h-[32rem] flex-col overflow-hidden lg:max-h-none lg:min-h-[520px] lg:h-[72vh]")} aria-label={t.listTitle}>
          <div className="flex items-start justify-between gap-3 border-b border-line/60 p-4">
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-ink">{t.listTitle}</h2>
              <p className="mt-1 text-xs text-ink-3 tabular" aria-live="polite">
                {formatMessage(t.showing, { shown: formatNumber(Math.min(shown, filtered.length), locale), total: formatNumber(filtered.length, locale) })}
              </p>
            </div>
            {hasFilters && (
              <button type="button" onClick={resetFilters} className="link-underline shrink-0 text-xs font-semibold text-neon">
                {t.resetFilters}
              </button>
            )}
          </div>

          {filtered.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-surface-3 text-ink" aria-hidden="true">
                <Icon name="map-pin" size={22} />
              </span>
              <p className="text-sm text-ink-2">{points.length === 0 ? t.emptyMap : t.noMatch}</p>
            </div>
          ) : (
            <ul ref={listRef} className="relative flex-1 overflow-y-auto">
              {visible.map((point) => {
                const active = point.id === activeId;
                const group = groupOf(point.status);
                return (
                  <li key={point.id} data-id={point.id}>
                    <div className={cn("flex items-stretch border-b border-line/50 transition-colors duration-200", active ? "bg-neon/10" : "hover:bg-surface-2/60")}>
                      <button
                        type="button"
                        onClick={() => setSelectedId(point.id)}
                        aria-pressed={active}
                        className={cn("flex min-w-0 flex-1 items-start gap-3 border-s-2 p-4 text-start", active ? "border-neon" : "border-transparent")}
                      >
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface-3 text-ink" aria-hidden="true">
                          <CategoryIcon id={point.category} size={20} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold text-ink">{categoryLabels[point.category] ?? point.category}</span>
                          <span className="mt-0.5 block truncate text-sm text-ink-2">{point.areaName}</span>
                          <span className="mt-2 flex flex-wrap items-center gap-2">
                            {point.status in STATUS_META ? (
                              <StatusBadge status={point.status as ComplaintStatus} />
                            ) : (
                              <span className="text-xs text-ink-3">{groupLabels[group]}</span>
                            )}
                            <span className="font-mono text-xs text-ink-3" dir="ltr">{point.authorityShortName}</span>
                          </span>
                        </span>
                      </button>
                      <Link
                        href={`/${locale}/complaint/${encodeURIComponent(point.id)}`}
                        aria-label={`${t.openDetails}: ${categoryLabels[point.category] ?? point.category}, ${point.areaName}`}
                        className="flex w-12 shrink-0 items-center justify-center text-ink-3 transition-colors duration-200 hover:text-neon"
                      >
                        <Icon name="arrow-right" size={18} mirror />
                      </Link>
                    </div>
                  </li>
                );
              })}
              {filtered.length > shown && (
                <li className="p-4">
                  <Button type="button" variant="outline" fullWidth onClick={() => setShown((n) => n + PAGE_SIZE)}>
                    {t.showMore}
                  </Button>
                </li>
              )}
            </ul>
          )}
        </aside>
      </div>
    </div>
  );
}
