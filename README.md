<div align="center">

<img src="docs/assets/banner.svg" alt="Masla-e-Karachi: Report the problem. Hold them accountable." width="100%">

<br>

![Next.js](https://img.shields.io/badge/Next.js_16-000000?style=for-the-badge&logo=nextdotjs&logoColor=white)
![React](https://img.shields.io/badge/React_19-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Tailwind](https://img.shields.io/badge/Tailwind_4-0F172A?style=for-the-badge&logo=tailwindcss&logoColor=38BDF8)
![Supabase](https://img.shields.io/badge/Supabase-0C1010?style=for-the-badge&logo=supabase&logoColor=3ECF8E)
![PWA](https://img.shields.io/badge/PWA-C3FF01?style=for-the-badge&logo=pwa&logoColor=0C1010)
![License](https://img.shields.io/badge/License-MIT-C3FF01?style=for-the-badge&labelColor=0C1010)

**[â–¶ Promo video](#-watch-it-in-72-seconds) Â· [ðŸ“‘ Presentation (PDF)](docs/Masla-e-Karachi_Presentation.pdf) Â· [âš¡ Try it in 60 s](#-try-it-in-60-seconds-no-database) Â· [ðŸ§­ How it works](#-how-it-works) Â· [ðŸ›  Setup](#-quick-start-with-your-own-database) Â· [ðŸ“š Docs](#-documentation)**

</div>

<img src="docs/assets/divider.svg" width="100%" alt="">

> **Showcase project.** Published so you can read the code and learn from it. All sample data is **fake**.
> It is not a live service and no real complaints are in this repository.

## ðŸŽ¬ Watch it in 72 seconds

<table>
<tr>
<td width="300" align="center">
<a href="docs/media/Masla-e-Karachi_Promo_9x16.mp4"><img src="docs/media/promo-storyboard.gif" width="280" alt="Promo video storyboard (click to play the full video)"></a>
<br><sub>â–¶ <a href="docs/media/Masla-e-Karachi_Promo_9x16.mp4"><b>Play the full video</b></a> (1080Ã—1920, Urdu voice-over captions)</sub>
</td>
<td valign="top">

**The story in one minute**

1. Every day Karachi sees problems, and nobody answers. Citizens hit four walls: fear, "whose job is it?", silence, no accountability.
2. **Masla-e-Karachi** removes all four: anonymous, public, routed to the right authority, ranked by results.
3. Report in four taps, no login. The photo is wiped clean of GPS and phone data.
4. A moderator checks it, then it goes public. After **7 days of silence** it is marked **OVERDUE**.
5. "Fixed" is decided by the **neighbours**, with before / after photos.
6. Authorities are **ranked on results, not on likes**.

ðŸ“‘ Prefer slides? Open the **[19-page project presentation (PDF)](docs/Masla-e-Karachi_Presentation.pdf)**: problem, solution, privacy, moderation, rankings, roadmap.

</td>
</tr>
</table>

## âš¡ Try it in 60 seconds, no database

```bash
git clone https://github.com/BuildsByAliyan/masla-e-karachi.git
cd masla-e-karachi
npm install
npm run dev          # open http://localhost:3000
```

Without Supabase keys the site starts in **demo mode**: a read-only copy with **48 fake complaints** (gas outage, broken
road, garbage heap and more), live map, rankings, helpers and success stories. A thin bar on top says the data is fake.
Reporting and the admin panel need a real Supabase project (see [Quick start](#-quick-start-with-your-own-database)).

## ðŸ§­ How it works

<img src="docs/assets/flow.svg" width="100%" alt="Report, moderate, authority, community verification, resolved">

```mermaid
stateDiagram-v2
    direction LR
    [*] --> pending_review: citizen reports
    pending_review --> published: moderator approves
    pending_review --> rejected: moderator rejects
    published --> in_progress: authority starts work
    published --> overdue: 7 days of silence
    in_progress --> resolved_department: authority fixes + after photo
    published --> citizen_fix_pending: citizen or helper claims a fix
    citizen_fix_pending --> resolved_community: enough YES votes
    citizen_fix_pending --> published: enough NO votes
    resolved_department --> reopened: neighbours say still broken
    reopened --> in_progress
    resolved_community --> [*]
    resolved_department --> [*]
```

## âœ¨ Features

<img src="docs/assets/features.svg" width="100%" alt="Feature overview">

<img src="docs/assets/stats.svg" width="100%" alt="Project numbers">

<details>
<summary><b>More detail on each feature</b></summary>

- **Anonymous reports in 4 steps:** category â†’ map pin â†’ photo â†’ short text. No account, no phone, no e-mail. The photo is re-encoded on the server (EXIF/GPS removed) and the tracking code is stored only as a hash.
- **Sensitive reports are sealed:** extortion, drugs, illegal liquor. No public photo, description or exact pin; moderators open the media through a 60-second signed link and every view is logged.
- **Public feed, map and area pages:** filters, sort by newest / most affected / overdue, "I am affected too", share buttons, area scoreboard.
- **Authority dashboard:** every authority gets its own token (only a hash is stored); an officer sees only their own complaints, replies, changes status and uploads proof.
- **Helpers:** verified individuals or NGOs claim a complaint, fix it and earn credit once the community confirms. Ranking = `solved âˆ’ 5 Ã— rejected`.
- **Photo checks for moderators:** reused-photo fingerprint, far-away GPS, AI-made image mark (hints only, a human always decides).
- **Urdu (RTL) + English** with the same 1,000+ text keys, three themes (dark, night, light), installable **PWA** with an offline page.

</details>

## ðŸ† Ranked on results, not on likes

```text
score = resolved%  âˆ’  2 Ã— average days  âˆ’  3 Ã— overdue  âˆ’  5 Ã— reopened

example: 75% resolved Â· 2 days average Â· 1 overdue Â· 0 reopened
         75 âˆ’ 2Ã—2 âˆ’ 3Ã—1 âˆ’ 5Ã—0 = 68.0
```

Only fixes done by the department count for the department, merged duplicates are ignored, and the ranking can be filtered by week, month, year or all time.
The formula lives in one file: [`src/lib/ranking.ts`](src/lib/ranking.ts).

## ðŸ–¼ Screenshots

<table>
<tr>
<td><img src="docs/screenshots/feed-dark.png" alt="Feed"></td>
<td><img src="docs/screenshots/complaint-dark.png" alt="Complaint page"></td>
</tr>
<tr>
<td align="center"><sub>Public feed with filters</sub></td>
<td align="center"><sub>Complaint with status timeline and responsible authority</sub></td>
</tr>
<tr>
<td><img src="docs/screenshots/rankings-dark.png" alt="Rankings"></td>
<td><img src="docs/screenshots/map-dark.png" alt="Map"></td>
</tr>
<tr>
<td align="center"><sub>Accountability rankings</sub></td>
<td align="center"><sub>Live map (tiles load from OpenStreetMap when online)</sub></td>
</tr>
<tr>
<td><img src="docs/screenshots/home-light.png" alt="Light theme"></td>
<td><img src="docs/screenshots/report-dark.png" alt="Report flow"></td>
</tr>
<tr>
<td align="center"><sub>Light theme</sub></td>
<td align="center"><sub>Four-step report flow</sub></td>
</tr>
</table>

<p align="center"><img src="docs/screenshots/feed-mobile-ur.png" width="260" alt="Phone, Urdu right-to-left"> &nbsp; <img src="docs/screenshots/feed-mobile.png" width="260" alt="Phone, English"></p>
<p align="center"><sub>Mobile first: Urdu (right-to-left) and English</sub></p>

## ðŸ— Architecture

```mermaid
flowchart LR
    A[Citizen phone<br/>Next.js PWA] -->|photo compressed on device| B[API routes<br/>Vercel]
    B -->|rate limits + Turnstile| B
    B -->|service role, server only| C[(Supabase<br/>Postgres + RLS)]
    B --> D[Storage<br/>public + private buckets]
    E[Daily cron] -->|overdue check, alerts| B
    F[Moderator<br/>admin panel] --> B
    G[Authority officer<br/>token dashboard] --> B
    B -->|e-mail alerts| H[Resend]
```

**Stack:** Next.js 16 (App Router, Turbopack) Â· React 19 Â· TypeScript Â· Tailwind CSS 4 Â· Supabase (Postgres, Storage, Row-Level Security) Â·
sharp Â· Leaflet + OpenStreetMap (no paid map API) Â· Cloudflare Turnstile Â· Vitest + Playwright Â· GitHub Actions.

## ðŸ”’ Privacy and security by design

| | |
|---|---|
| **No identity collected** | No account, name, phone or e-mail is requested. The site has nothing to reveal. |
| **Photo metadata erased** | Phone model, GPS and time (EXIF) are deleted on the server. Only the pin the citizen placed remains. |
| **Hashes, not secrets** | Tracking codes, officer tokens, helper tokens and IPs are stored only as hashes. |
| **Human in the loop** | Nothing goes public unchecked; every moderator and officer action is audit-logged. |
| **Defence in depth** | Strict CSP and security headers, rate limits on every public route, Turnstile, row-level security, same-origin guards on writes. |

Found a vulnerability? Please read [SECURITY.md](SECURITY.md) first.

## ðŸ›  Quick start with your own database

1. **Supabase:** create a free project. In the SQL Editor run [`supabase/SETUP_ALL_IN_ONE.sql`](supabase/SETUP_ALL_IN_ONE.sql)
   (schema, security policies, authorities), then optionally [`supabase/seed-demo.sql`](supabase/seed-demo.sql) for the same 48 fake complaints.
2. **Environment:** `cp .env.example .env.local` and set `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`,
   `TRACKING_CODE_SECRET` (`openssl rand -hex 32`) and `ADMIN_SESSION_SECRET` (32+ characters).
   The service-role key is a **secret**: server only, never in a `NEXT_PUBLIC_` variable, never committed.
   Setting the Supabase keys switches demo mode off by itself.
3. **Admin (optional):** `node scripts/create-admin.mjs you@example.com admin`, paste the printed SQL into the SQL Editor, open `/en/admin`.
4. **Check:** open `http://localhost:3000/api/health`. It should say `"database":"ok"`.

<details>
<summary><b>How demo mode works</b></summary>

`NEXT_PUBLIC_DEMO_MODE=true` (or plain `npm run dev` without Supabase keys) serves the fake rows from memory through a tiny read-only
stand-in for the Supabase client (`src/lib/demo/`), so the real pages and real queries run unchanged. It is never active when Supabase keys
exist, never automatic in production builds, and every write is refused. The same rows are used to build `supabase/seed-demo.sql`
(`node scripts/generate-demo-seed.mjs`). Never run that seed on a real production database.

</details>

## ðŸ“œ Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Development server (demo mode when no Supabase keys) |
| `npm run build` / `npm start` | Production build / run it |
| `npm run lint` Â· `npm run typecheck` | ESLint Â· TypeScript |
| `npm test` | Unit tests (Vitest, 1050+) |
| `npm run check` | typecheck + lint + tests + build |
| `node scripts/generate-demo-seed.mjs` | Rebuild the fake demo data and its pictures |
| `node scripts/generate-category-images.mjs` | Rebuild the drawn placeholder pictures |
| `python3 scripts/generate-readme-assets.py` | Rebuild the animated SVGs of this README |

## ðŸ—‚ Project structure

```text
src/
  app/
    [locale]/        pages (en / ur): home, report, feed, map, track, rankings, helpers, admin, official, ...
    api/             route handlers: complaints, upload, affected, track, rankings, admin/*, helper/*, cron/overdue, health
    _components/     small page-only components      _lib/   page data layer (queries, categories)
  components/        UI: ui, layout, report, complaint, map, pwa, intro
  lib/               backend helpers: supabase client, rate limit, image processing, voting, ranking, auth, csrf guard, demo/
  messages/          en.json, ur.json (always the same keys)
supabase/            migrations, policies, seed, seed-demo, SETUP_ALL_IN_ONE.sql
scripts/             admin / officer / helper creation, demo data, image and README generators
tests/               unit tests and e2e specs
docs/                presentation PDF, promo video, screenshots, guides, README assets
public/              logos, icons, drawn category pictures, demo photos, PWA files
```

## ðŸ—º Roadmap

| Phase 1 Â· Foundation | Phase 2 Â· Accountability | Phase 3 Â· Scale |
|---|---|---|
| âœ… Report, feed, map, detail, tracking | âœ… Officer dashboard and overdue alerts | âœ… Helpers and success stories |
| âœ… Moderation and admin panel | âœ… Authority rankings and area pages | âœ… Notifications, installable app |
| âœ… Anonymity and privacy layer | âœ… Urdu RTL, sharing, community verification | â³ City-wide rollout across Karachi |

**Before a real public launch:** test against a real Supabase project, live Turnstile and e-mail checks, personal officer accounts, MFA for admins.
**Deliberately held back:** political-party rankings (only with enough data and legal advice); the platform stays non-political.

> âš ï¸ Not an emergency service. **Life in danger? Call 15 first.**

## ðŸ“š Documentation

| | |
|---|---|
| ðŸ“‘ [Project presentation (PDF)](docs/Masla-e-Karachi_Presentation.pdf) | 19 slides: problem, solution, privacy, moderation, rankings, tech, roadmap |
| ðŸŽ¬ [Promo video (MP4)](docs/media/Masla-e-Karachi_Promo_9x16.mp4) | 72 s, vertical 9:16 |
| ðŸ§© [Features in detail](docs/FEATURES.md) | moderation, officers, helpers, photo checks |
| ðŸš€ [Deployment](docs/DEPLOYMENT.md) | Vercel, cron, e-mail alerts, IP headers |
| ðŸ—„ [Database setup](supabase/README.md) | one-file setup and troubleshooting |
| ðŸ¤ [Contributing](CONTRIBUTING.md) Â· ðŸ” [Security](SECURITY.md) Â· ðŸ“œ [License (MIT)](LICENSE) | |

## ðŸ™‹ Roman Urdu

Yeh showcase project hai, sab data fake hai. `npm install` aur `npm run dev` chalao, Supabase ke bina bhi demo mode mein
48 fake complaints dikhengi. Apna database lagane ke liye `supabase/SETUP_ALL_IN_ONE.sql` chalao aur `.env.example` ko `.env.local` mein copy karo.

<img src="docs/assets/footer.svg" width="100%" alt="Masla batao, hisaab lo.">

