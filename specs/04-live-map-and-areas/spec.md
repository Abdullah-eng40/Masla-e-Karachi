# Spec: Live Map & Area Pages

## Goal
Visualize Karachi complaints geographically on a free, self-hosted Leaflet map with OpenStreetMap tiles (zero paid map APIs or external CDNs) and provide per-area scoreboards and breakdowns.

## Requirements
- `/map` shows approved non-sensitive complaint markers with category/status filtering and links to complaint details.
- Home page displays an interactive/compact `HeroMap`.
- `/areas/[slug]` shows an area scoreboard (reported, resolved, overdue, average days) and an `AreaMiniMap` plus local complaints.
- Sensitive complaints never reveal exact pins on public maps.
- Map assets are bundled from the `leaflet` npm package (no CDN scripts/CSS).
