# Spec: Security, Privacy & Infrastructure

## Goal
Apply defense-in-depth across HTTP headers, API routes, database policies, SEO, health checks, and public legal/info pages.

## Requirements
- **Security Headers & CSP (`next.config.ts`)**: Strict CSP (`connect-src 'self' https://challenges.cloudflare.com`, `object-src 'none'`, `frame-ancestors 'none'`, `base-uri 'self'`, `form-action 'self'`), HSTS (prod), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, `X-Permitted-Cross-Domain-Policies`.
- **CSRF Guard (`src/lib/csrf.ts`)**: Same-origin verification on mutating API routes.
- **Rate Limiting (`src/lib/rate-limit.ts`)**: DB-backed rate limits with trusted IP extraction (`TRUSTED_IP_HEADER` outside Vercel; refuses untrusted `x-forwarded-for`).
- **Database Hardening (`supabase/policies.sql`, `0002_hardening.sql`)**: `anon` and `authenticated` revoked on sensitive tables and RPCs; server uses `service_role` only.
- **Health Endpoint**: `GET /api/health` reports database connectivity.
- **Contact Form**: `POST /api/contact` sends inquiries to the moderator inbox (`contact_messages`).
- **SEO & Info Pages**: `sitemap.ts`, `robots.ts`, `JsonLd.tsx`, `/about`, `/privacy`, `/terms`, `/contact`, and custom `error.tsx` / `global-error.tsx` / `not-found.tsx`.
