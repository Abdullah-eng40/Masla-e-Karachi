# Plan: Admin Moderation Panel

## Pages & Components
- `src/app/[locale]/admin/page.tsx`
- `src/app/[locale]/admin/AdminPanel.tsx`
- Shared UI: `src/components/dashboard/*`

## API Routes
- `POST /api/admin/login` (`src/app/api/admin/login/route.ts`)
- `POST /api/admin/logout` (`src/app/api/admin/logout/route.ts`)
- `GET /api/admin/session` (`src/app/api/admin/session/route.ts`)
- `GET /api/admin/complaints` (`src/app/api/admin/complaints/route.ts`)
- `POST/PATCH /api/admin/complaints/[id]/moderate` (`src/app/api/admin/complaints/[id]/moderate/route.ts`)
- `GET /api/admin/complaints/[id]/media` (`src/app/api/admin/complaints/[id]/media/route.ts`) — 60s signed URL + audit log
- `GET /api/admin/messages` (`src/app/api/admin/messages/route.ts`)
- `PATCH/DELETE /api/admin/messages/[id]` (`src/app/api/admin/messages/[id]/route.ts`)
- `GET /api/admin/audit` (`src/app/api/admin/audit/route.ts`)

## Libs, Scripts & Database
- `src/lib/admin-auth.ts`
- `scripts/create-admin.mjs`
- `supabase/migrations/0005_contact_messages.sql`
- `supabase/migrations/0006_admin_moderation.sql` (`admin_users`, `admin_audit_log`)
- `supabase/migrations/0014_admin_sessions.sql`

## Verification
- `tests/unit/admin-api.test.ts`
- `tests/unit/admin-api-security.test.ts`
- `tests/unit/admin-phase4.test.ts`
