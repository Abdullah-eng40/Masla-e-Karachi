# Plan: i18n, Themes, Intro Splash, PWA & Notifications

## Routing & Layout
- `src/proxy.ts` — locale detection & redirect (Next.js 16 proxy).
- `src/app/[locale]/layout.tsx` — root layout with self-hosted fonts, pre-paint `<Script strategy="beforeInteractive">` tags, JSON-LD, `Navbar`, `Footer`, `MobileBottomNav`, `InstallBanner`, `NotificationWatcher`.
- `src/messages/en.json`, `ur.json`, `index.ts`.
- `src/app/manifest.ts`, `public/sw.js`, `src/app/globals.css`, `src/app/motion-live.css`.

## Components & Pages
- Layout: `src/components/layout/` (`Navbar`, `Footer`, `MobileBottomNav`, `LanguageSwitcher`, `ThemeToggle`, `theme-config.ts`, `InstallApp`, `InstallBanner`, `IosInstallGuide`, `GetAppPanel`, `PwaRegister`, `pwa-install.ts`, `Logo`, `PartnerLogo`).
- Intro: `src/components/intro/` (`IntroSplash.tsx`, `intro-config.ts`).
- Motion & UI: `src/components/motion/*`, `src/components/ui/*`.
- Notifications: `src/components/notifications/` (`NotificationWatcher.tsx`, `NotificationBell.tsx`, `NewAlertToast.tsx`, `notifications.ts`).
- Pages: `/app`, `/notifications`, `/settings`.

## Verification
- `tests/unit/i18n.test.ts`
- `tests/unit/i18n-required-keys.test.ts`
- `tests/unit/root-layout.test.ts`
- `tests/unit/intro-splash.test.ts`
- `tests/unit/navbar-drawer.test.ts`
- `tests/unit/notifications-engine.test.ts`
- `tests/unit/notifications-ui.test.ts`
- `tests/unit/notifications-wiring.test.ts`
- `tests/unit/notification-watcher.test.ts`
- `tests/unit/ui-primitives.test.ts`
- `tests/unit/favicon.test.ts`
- `tests/unit/public-assets.test.ts`
- `tests/unit/partner-logo.test.ts`
- `tests/unit/home-partner-strip.test.ts`
- `tests/unit/hero-fit.test.ts`
- `tests/unit/redesign-phase1.test.ts`
- `tests/unit/performance-t14.test.ts`
- `tests/unit/speed-6a.test.ts`
