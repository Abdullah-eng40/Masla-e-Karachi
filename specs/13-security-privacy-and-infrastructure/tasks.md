# Tasks: Security, Privacy & Infrastructure

- [x] Configure CSP, security headers, HSTS, and static asset caching in `next.config.ts`.
- [x] Implement same-origin CSRF guard (`src/lib/csrf.ts`).
- [x] Implement DB-backed rate limiter and trusted IP resolution (`src/lib/rate-limit.ts`).
- [x] Implement constant-time secret comparison (`src/lib/secure-compare.ts`).
- [x] Enforce server-only `service_role` Supabase client and revoke `anon`/`authenticated` access in SQL.
- [x] Package complete idempotent database setup in `supabase/SETUP_ALL_IN_ONE.sql`.
- [x] Build `GET /api/health` and `POST /api/contact`.
- [x] Build `sitemap.ts`, `robots.ts`, `JsonLd.tsx`, and legal/info pages (`/about`, `/privacy`, `/terms`, `/contact`).
- [x] Add error boundaries (`global-error.tsx`, `error.tsx`, `not-found.tsx`, `ServiceUnavailable.tsx`).
- [x] Add comprehensive security, header, CSRF, rate-limit, SEO, and contact unit tests.
