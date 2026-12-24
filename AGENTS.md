<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# AGENTS.md — Masla-e-Karachi

Guidance for coding agents working in this repository.

## Project Overview

**Masla-e-Karachi** is a bilingual (English + Urdu RTL), anonymous, privacy-first civic issue reporting and accountability platform for Karachi, built with **Next.js 16 (App Router, Turbopack)**, **React 19**, **TypeScript**, **Tailwind CSS 4**, and **Supabase (Postgres + Storage + RLS)**.

Citizens report problems in 4 steps without creating an account. Moderators approve, reject, or merge reports. Authorities and verified helpers resolve issues, neighbours vote to confirm fixes, and authorities are ranked strictly on results.

All feature specifications, architectural plans, and completed task checklists live in [`specs/`](specs/README.md).

## Commands

| Command | Purpose |
|---|---|
| `npm run dev` | Start dev server (uses read-only demo mode automatically when Supabase keys are unset) |
| `npm run build` | Production Next.js build |
| `npm run start` | Run built production server |
| `npm run lint` | Run ESLint |
| `npm run typecheck` | Run `tsc --noEmit` |
| `npm test` | Run Vitest unit tests (`tests/unit/`) |
| `npm run test:watch` | Vitest watch mode |
| `npm run test:e2e` | Run Playwright E2E smoke tests (`tests/e2e/`) |
| `npm run check` | Full verification: `typecheck && lint && test && build` |

## Directory Structure

```text
src/
  proxy.ts                  Next.js 16 request proxy (locale redirect & NEXT_LOCALE cookie)
  app/
    [locale]/               Localized pages (en / ur): home, report, feed, map, track, my-complaints,
                            complaint/[id], areas/[slug], authorities, authorities/[slug], rankings,
                            helpers, helpers/[slug], success-stories, admin, official, notifications,
                            settings, app, about, privacy, terms, contact
    api/                    Server-only Route Handlers (complaints, upload, affected, track, my-complaints,
                            rankings, contact, health, ai, cron/overdue, admin/*, official/*, helper/*)
    _components/            Shared page-layout components (PageHero, Pagination, FilterChips, etc.)
    _lib/                   Server data loaders, category definitions, formatting, SEO, site URL
    fonts/                  Self-hosted WOFF2 fonts (Bricolage Grotesque, Geist, Geist Mono, Noto Nastaliq Urdu)
    globals.css             Tailwind 4 theme tokens and design styles
    manifest.ts             Web app manifest for PWA
    robots.ts / sitemap.ts  Dynamic SEO endpoints
  components/
    ui/                     Primitives (Button, Badge, Card, Input, Modal, SafeImage, icons)
    layout/                 Navbar, Footer, MobileBottomNav, ThemeToggle, LanguageSwitcher, PWA install
    report/                 4-step anonymous report wizard, Leaflet pin map, compression, Turnstile
    complaint/              ComplaintCard, ComplaintDetail, VoteButtons, AffectedButton, ShareButtons, etc.
    dashboard/              Admin/Officer shared UI (StatCard, Tabs, Pager, DropZone, Toast, etc.)
    helpers/                HelperBadge
    home/                   HeroMap, LiveTicker
    intro/                  IntroSplash and inline pre-paint config
    motion/                 CountUp, Marquee, Reveal, Skeleton
    notifications/          NotificationWatcher, NotificationBell, NewAlertToast
    seo/                    JsonLd structured data renderer
  lib/
    supabase/               Server-only Supabase client (service_role) and errors
    demo/                   Read-only in-memory Supabase stand-in for demo mode
    admin-auth.ts           Admin session cookies & RBAC checks
    authority-routing.ts    Maps complaint category/location to responsible authority
    complaint-mapper.ts     DB row to public/safe DTO mappers
    csrf.ts                 Same-origin CSRF guard for mutating API routes
    gemini.ts               Server-only Google Gemini client (@google/genai)
    geocode.ts              Server-side reverse geocoding
    helper-*.ts             Helper tokens, claims, public DTOs, ranking formula
    image.ts                Sharp re-encoding, EXIF stripping, pHash, GPS & AI-flag checks
    media-cleanup.ts        Orphaned/rejected after-photo removal
    media-path.ts           Safe storage path validation
    nearby.ts               Duplicate/nearby complaint helper
    official-token.ts       Officer token hashing & lookup
    ranking.ts              Single source of truth for authority ranking formula
    rate-limit.ts           DB-backed rate limiter & trusted client IP detection
    secure-compare.ts       Constant-time secret comparison
    tracking-code.ts        Anonymous tracking code generation & HMAC hashing
    turnstile.ts            Cloudflare Turnstile verification
    voter.ts / voting.ts    Voter identity hashing & vote threshold logic
  messages/
    en.json / ur.json       Synchronized bilingual copy (English + Urdu RTL)
supabase/
  migrations/0001..0016     Idempotent Postgres migrations
  policies.sql              RLS policies & storage bucket rules
  seed.sql                  6 authorities & authority_routes
  seed-demo.sql             48 fake complaints for demo databases ONLY (never prod)
  SETUP_ALL_IN_ONE.sql      Complete production DB setup in one script
scripts/                    CLI helpers (create-admin, create-officer, create-helper, asset/seed generators)
tests/
  unit/                     Vitest unit & security regression tests
  e2e/                      Playwright smoke tests
  helpers/                  Fake Supabase test helper
specs/                      Feature specs (spec.md, plan.md, tasks.md) for all built features
docs/                       Presentation PDF, promo video, screenshots, DEPLOYMENT.md, FEATURES.md
```

## Key Architecture & Conventions

- **Next.js 16 Routing:** Locale routing is enforced by `src/proxy.ts` (not `middleware.ts`). Every page route lives under `src/app/[locale]/` where `locale` is `en` or `ur`.
- **Root Layout:** `src/app/[locale]/layout.tsx` is the root layout (there is no `src/app/layout.tsx`). It sets `<html lang={locale} dir={locale === "ur" ? "rtl" : "ltr"}>`.
- **No Browser Supabase Access:** The browser never talks directly to Supabase. All DB and Storage access happens server-side in `src/lib/supabase/server.ts` using `SUPABASE_SERVICE_ROLE_KEY`. `anon` and `authenticated` roles have access revoked on sensitive tables and RPCs.
- **No External Map/Font CDNs:** Fonts are self-hosted in `src/app/fonts/`. Leaflet is bundled from npm and loads tiles from OpenStreetMap only.
- **Security Headers & CSP:** Managed in `next.config.ts`. If adding a new external host (script, image, API), update the CSP there explicitly.
- **Bilingual Parity:** Whenever adding or changing UI copy, update both `src/messages/en.json` and `src/messages/ur.json` with identical keys (verified by `tests/unit/i18n*.test.ts`).
- **Single Source of Truth for Formulas:**
  - Authority ranking: `src/lib/ranking.ts` (`resolved% - 2*avgDays - 3*overdue - 5*reopened`)
  - Helper ranking: `src/lib/helper-ranking.ts` (`solved - 5*rejected`)
- **Demo Mode:** When `NEXT_PUBLIC_SUPABASE_URL` or `SUPABASE_SERVICE_ROLE_KEY` is unset (in dev or with `NEXT_PUBLIC_DEMO_MODE=true`), `src/lib/demo/` serves 48 fake read-only records. All writes are refused.
- **Sensitive Reports:** Categories flagged as sensitive store media in the private `complaint-media-private` bucket; exact pins, descriptions, and media are never exposed publicly. Moderators view media only via 60-second signed URLs, and every view is audit-logged.
- **Environment Variables:** Documented in `.env.example`. Only `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `NEXT_PUBLIC_SITE_URL`, and `NEXT_PUBLIC_DEMO_MODE` may be prefixed with `NEXT_PUBLIC_`. Secrets (`SUPABASE_SERVICE_ROLE_KEY`, `TRACKING_CODE_SECRET`, `ADMIN_SESSION_SECRET`, `CRON_SECRET`, `TURNSTILE_SECRET_KEY`, `VOTER_HASH_SECRET`, `RESEND_API_KEY`, `GEMINI_API_KEY`) must stay strictly server-only.
- **Pre-launch Safety:** Never commit `.env` or `.env.local`. Never run `supabase/seed-demo.sql` on a production database. Keep `HELPER_ALLOW_PARTY=false` unless explicitly changed by the team.

## Working Guidelines for Agents

1. Read relevant Next.js docs in `node_modules/next/dist/docs/` before modifying Next.js-specific APIs or conventions.
2. Check existing `specs/<feature>/` docs before changing a feature so invariants (privacy, security, ranking math, i18n keys) are preserved.
3. Preserve CSRF checks (`src/lib/csrf.ts`), rate limits (`src/lib/rate-limit.ts`), and audit logging on API route changes.
4. Keep changes minimal, scoped, and tested. Run `npm run typecheck`, `npm test`, and relevant checks after edits.
5. Never expose or log raw secrets, tracking codes, officer tokens, helper tokens, raw IPs, or raw photo EXIF/GPS data.
