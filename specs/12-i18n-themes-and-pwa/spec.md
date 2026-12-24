# Spec: i18n, Themes, Intro Splash, PWA & Notifications

## Goal
Deliver a fast, mobile-first, bilingual (English + Urdu RTL) experience with accessible themes, self-hosted fonts, installable PWA support with offline fallback, and local in-app complaint notifications.

## Requirements
- **Localization (`en` / `ur` RTL)**:
  - All page routes live under `/en/...` or `/ur/...`, enforced by `src/proxy.ts` (`NEXT_LOCALE` cookie + `Accept-Language` detection).
  - `src/messages/en.json` and `src/messages/ur.json` maintain identical key sets (1,000+ keys).
  - Root layout sets `<html lang dir="rtl|ltr">` server-side.
- **Self-Hosted Fonts**: Bricolage Grotesque, Geist, Geist Mono, and Noto Nastaliq Urdu loaded locally from `src/app/fonts/`.
- **Themes**: Dark, Night, and Light themes applied before first paint via inline config (`theme-config.ts`).
- **Intro Splash**: Pre-paint decision script (`intro-config.ts`) and `IntroSplash.tsx`.
- **PWA**: `manifest.ts`, uncached `/sw.js` service worker, `InstallApp`, `InstallBanner`, `IosInstallGuide`, `/app` landing page, and mobile bottom navigation (`MobileBottomNav.tsx`).
- **Notifications**: Client-side `NotificationWatcher`, `NotificationBell`, `NewAlertToast`, and `/notifications` page tracking updates for the user's saved complaints.
- **Settings**: `/settings` panel for user preferences (theme, language, saved data/notifications).
