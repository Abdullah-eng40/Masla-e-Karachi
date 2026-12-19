import type { Metadata, Viewport } from "next";
import { isDemoMode } from "@/lib/demo/demo-mode";
import localFont from "next/font/local";
import { notFound } from "next/navigation";
import { Footer, MobileBottomNav, Navbar, LOCALES, type Locale } from "@/components/layout";
import InstallBanner from "@/components/layout/InstallBanner";
import IntroSplash from "@/components/intro/IntroSplash";
import { INTRO_INLINE_SCRIPT } from "@/components/intro/intro-config";
import { THEME_COLORS, THEME_INLINE_SCRIPT } from "@/components/layout/theme-config";
import NotificationWatcher from "@/components/notifications/NotificationWatcher";
import { getMessages } from "@/messages";
import JsonLd from "@/components/seo/JsonLd";
import { OG_LOCALE, organizationJsonLd, SITE_NAME, websiteJsonLd } from "../_lib/seo";
import { getSiteUrl } from "../_lib/site";
import "../globals.css";

// Display font for headings and big numbers (Bricolage Grotesque, latin, variable weight). It is on the first screen, so it
// is preloaded (about 41 KB). adjustFontFallback sizes the system fallback like it, so swapping it in does not shift the layout.
const bricolage = localFont({
  src: "../fonts/BricolageGrotesque-latin-wght.woff2",
  variable: "--font-bricolage",
  weight: "200 800",
  display: "swap",
  adjustFontFallback: "Arial",
});

const geistSans = localFont({
  src: "../fonts/Geist-latin-wght.woff2",
  variable: "--font-geist-sans",
  weight: "100 900",
  display: "swap",
});

// preload: false - mono is only used for small numbers and codes (footer, tracking code, dashboards), never for the
// first screen, so it must not compete with the fonts and scripts the first paint needs.
const geistMono = localFont({
  src: "../fonts/GeistMono-latin-wght.woff2",
  variable: "--font-geist-mono",
  weight: "100 900",
  display: "swap",
  preload: false,
});

// Urdu text (RTL) uses Nastaliq; picked up by globals.css for [dir="rtl"].
// preload: false - this is the heaviest font and a layout-level preload would also download it on every
// English page. It still loads (display: swap, system font first) as soon as an Urdu page uses it.
const notoNastaliq = localFont({
  src: "../fonts/NotoNastaliqUrdu-arabic-wght.woff2",
  variable: "--font-urdu",
  weight: "400 700",
  display: "swap",
  preload: false,
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: THEME_COLORS.dark,
};

interface LocaleLayoutProps {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}

function isLocale(value: string): value is Locale {
  return (LOCALES as readonly string[]).includes(value);
}

export function generateStaticParams() {
  return LOCALES.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const siteUrl = getSiteUrl();
  const metadataBase = siteUrl ? new URL(siteUrl) : undefined;
  // Shared by both languages: tab icon, iOS home-screen icon and web-app title.
  // icon.svg (vector K, sharp at every size), favicon.ico (16/32/48) and icon.png (48x48) are the files in src/app
  // (made by scripts/generate-favicons.mjs); Next.js serves them at /icon.svg, /favicon.ico and /icon.png.
  // The home-screen icon stays in public/icons.
  const shared = {
    icons: {
      icon: [
        { url: "/favicon.ico", sizes: "any" },
        { url: "/icon.svg", type: "image/svg+xml" },
        { url: "/icon.png", type: "image/png", sizes: "48x48" },
      ],
      shortcut: "/favicon.ico",
      apple: "/icons/apple-touch-icon.png",
    },
    appleWebApp: { capable: true, title: "Masla-e-Karachi", statusBarStyle: "black" as const },
    applicationName: SITE_NAME,
    robots: { index: true, follow: true },
  };
  // Defaults for every page. A page that calls buildPageMetadata() replaces openGraph and twitter as a whole.
  const social = (title: string, description: string, language: "en" | "ur") => ({
    openGraph: {
      type: "website" as const,
      siteName: SITE_NAME,
      locale: OG_LOCALE[language],
      alternateLocale: [OG_LOCALE[language === "ur" ? "en" : "ur"]],
      title,
      description,
    },
    twitter: { card: "summary_large_image" as const, title, description },
  });

  if (locale === "ur") {
    const title = "مسئلہ اے کراچی - مسئلہ بتاؤ، حساب لو";
    const description = "کراچی کے شہری مسائل بغیر نام کے رپورٹ کریں اور دیکھیں کہ ذمہ دار ادارہ کیا کر رہا ہے۔";
    return {
      ...shared,
      metadataBase,
      title: { default: title, template: "%s | مسئلہ اے کراچی" },
      description,
      ...social(title, description, "ur"),
    };
  }

  const title = "Masla-e-Karachi - Masla batao, hisaab lo";
  const description = "Anonymously report Karachi's civic problems, see which authority is responsible, and hold them accountable.";
  return {
    ...shared,
    metadataBase,
    title: { default: title, template: "%s | Masla-e-Karachi" },
    description,
    ...social(title, description, "en"),
  };
}

/**
 * ROOT layout of the whole site (there is no src/app/layout.tsx any more).
 * <html lang dir> is written here, on the server, from the /en or /ur URL
 * segment - so search engines and screen readers get the right language and
 * direction (RTL for Urdu) without waiting for any JavaScript.
 */
export default async function LocaleLayout({ children, params }: LocaleLayoutProps) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();

  return (
    <html
      lang={locale}
      dir={locale === "ur" ? "rtl" : "ltr"}
      suppressHydrationWarning
      className={`${bricolage.variable} ${geistSans.variable} ${geistMono.variable} ${notoNastaliq.variable} h-full antialiased`}
    >
      <head>
        {/* Plain script tags in <head> of this SERVER layout: they run before first paint and React never re-renders
            them on the client (a Script component inside the body made React 19 log "Encountered a script tag"). */}
        <script id="theme-inline" dangerouslySetInnerHTML={{ __html: THEME_INLINE_SCRIPT }} />
        <script id="intro-inline" dangerouslySetInnerHTML={{ __html: INTRO_INLINE_SCRIPT }} />
      </head>
      <body className="flex min-h-full flex-col bg-bg text-ink">
        {/* Structured data, once per page. Both builders return null (nothing rendered) while NEXT_PUBLIC_SITE_URL is missing. */}
        <JsonLd data={organizationJsonLd()} />
        <JsonLd data={websiteJsonLd(locale)} />
        <IntroSplash />
        <a href="#main-content" className="skip-link">
          {getMessages(locale).home.skipToContent}
        </a>
        <div id="app-shell" className="flex min-h-screen flex-col">
          {isDemoMode() && (
            <p className="border-b border-line bg-surface-2 px-4 py-1.5 text-center text-xs font-medium text-ink-2">
              {getMessages(locale).demo.banner}
            </p>
          )}
          <Navbar />
          <main id="main-content" className="page-enter flex-1">
            {children}
          </main>
          <Footer />
          <InstallBanner />
          <MobileBottomNav />
          <NotificationWatcher />
        </div>
      </body>
    </html>
  );
}
