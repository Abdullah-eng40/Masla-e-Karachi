# Spec: Public Feed & Complaint Detail

## Goal
Give citizens a fast, searchable, transparent feed of approved Karachi complaints and a rich detail page with status timelines, before/after photos, social sharing, and community actions.

## User Flows
- **Feed (`/feed`)** — Filter by category, status, area, and search query; sort by newest, most affected, or overdue; paginate cleanly.
- **Complaint Detail (`/complaint/[id]`)** — Shows status badge, full timeline, responsible authority, helper credit (if community-resolved), before/after photos, "I am affected too" counter, share links, and "This photo looks wrong" reporting.
- **Sensitive Reports** — Never expose public photo, description, or exact pin.
- **Social Previews** — Dynamic OpenGraph card per complaint for sharing on WhatsApp/X/Facebook.
