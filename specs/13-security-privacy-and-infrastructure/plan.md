# Plan: Security, Privacy & Infrastructure

## Security & Platform Config
- `next.config.ts` — CSP, security headers, caching headers, image remote patterns, `allowedDevOrigins`.
- `src/lib/csrf.ts`
- `src/lib/rate-limit.ts`
- `src/lib/secure-compare.ts`
- `src/lib/supabase/server.ts`, `errors.ts`
- `supabase/policies.sql`, `supabase/SETUP_ALL_IN_ONE.sql`, `supabase/migrations/0002_hardening.sql`

## API Routes & Pages
- `GET /api/health` (`src/app/api/health/route.ts`)
- `POST /api/contact` (`src/app/api/contact/route.ts`)
- `src/app/sitemap.ts`, `src/app/robots.ts`, `src/components/seo/JsonLd.tsx`, `src/app/_lib/seo.ts`, `src/app/_lib/site.ts`
- `src/app/[locale]/about/page.tsx`, `privacy/page.tsx`, `terms/page.tsx`, `contact/page.tsx`, `ContactForm.tsx`
- `src/app/global-error.tsx`, `src/app/[locale]/error.tsx`, `not-found.tsx`, `[...rest]/page.tsx`

## Verification
- `tests/unit/headers-proxy-phase6.test.ts`
- `tests/unit/csrf-guard.test.ts`
- `tests/unit/rate-limit.test.ts`
- `tests/unit/client-ip.test.ts`
- `tests/unit/api-route-guards.test.ts`
- `tests/unit/api-error-format.test.ts`
- `tests/unit/sec3-public-routes.test.ts`
- `tests/unit/sec4-infra.test.ts`
- `tests/unit/sensitive-data.test.ts`
- `tests/unit/supabase-not-configured.test.ts`
- `tests/unit/data-unavailable.test.ts`
- `tests/unit/env-example.test.ts`
- `tests/unit/contact-page.test.ts`
- `tests/unit/info-pages-seo.test.ts`
- `tests/unit/landing-pages-seo.test.ts`
- `tests/unit/jsonld.test.ts`
- `tests/unit/seo.test.ts`
- `tests/unit/sitemap-robots.test.ts`
