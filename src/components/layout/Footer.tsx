"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/ui";
import { getMessages } from "@/messages";
import { getLocaleFromPathname } from "./locale";
import InstallApp from "./InstallApp";
import LanguageSwitcher from "./LanguageSwitcher";
import Logo from "./Logo";
import PartnerLogo from "./PartnerLogo";
import ThemeToggle from "./ThemeToggle";

// Every text comes from the messages files (footer.<key>); only the paths and numbers are fixed here.
const EMERGENCY_CONTACTS = [
  { key: "police", number: "15" },
  { key: "ambulance", number: "115" },
  { key: "rescue", number: "1122" },
] as const;

const PLATFORM_LINKS = [
  { href: "", key: "home" },
  { href: "/report", key: "reportProblem" },
  { href: "/feed", key: "latestComplaints" },
  { href: "/map", key: "liveMap" },
  { href: "/track", key: "trackComplaint" },
  { href: "/my-complaints", key: "myComplaints" },
  { href: "/settings", key: "settings" },
  { href: "/app", key: "mobileApp" },
] as const;

const AGENCIES_LINKS = [
  { href: "/rankings", key: "rankings" },
  { href: "/authorities", key: "authorities" },
  { href: "/success-stories", key: "successStories" },
  { href: "/helpers", key: "helpers" },
] as const;

const LEGAL_LINKS = [
  { href: "/about", key: "about" },
  { href: "/privacy", key: "privacy" },
  { href: "/terms", key: "terms" },
  { href: "/contact", key: "contact" },
] as const;

type FooterText = ReturnType<typeof getMessages>["footer"];

const linkClass =
  "inline-flex min-h-8 items-center text-sm text-ink-3 transition-colors duration-200 hover:text-ink focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-neon";

/**
 * Editorial site footer: the slogan as a big headline, link columns, the emergency numbers as big numerals, the partner,
 * the install / language / theme controls, and the site name as a huge decorative word at the very bottom.
 * Locale-aware like the Navbar: every link picks up the current /en or /ur prefix.
 */
export default function Footer() {
  const pathname = usePathname();
  const locale = getLocaleFromPathname(pathname);
  const messages = getMessages(locale);
  const f = messages.footer;
  const partner = messages.partner;
  const base = `/${locale}`;
  const year = new Date().getFullYear();

  return (
    <footer className="relative overflow-hidden border-t border-[var(--hairline)] bg-bg-deep pb-[env(safe-area-inset-bottom)] text-ink-2">
      <div className="mx-auto max-w-7xl px-4 pt-14 sm:px-6 sm:pt-20 lg:px-8">
        <div className="flex flex-col gap-8 border-b border-[var(--hairline)] pb-12 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex max-w-2xl flex-col gap-5">
            <Link href={base} className="inline-flex w-fit rounded-[var(--radius-button)]" aria-label="Masla-e-Karachi">
              <Logo heightClass="h-10" />
            </Link>
            <p className="heading-1 text-ink">{f.slogan}</p>
            <p className="max-w-md text-sm leading-relaxed text-ink-3">{f.description}</p>
            <p className="flex max-w-md items-start gap-2 text-sm text-ink-2">
              <Icon name="user-off" size={18} className="mt-0.5 shrink-0 text-neon" />
              {f.noLogin}
            </p>
          </div>

          <div className="flex flex-col gap-3 rounded-[var(--radius-card)] border border-[var(--card-border)] bg-surface-1 p-5 lg:min-w-72">
            <p className="eyebrow">{f.infoEmergency}</p>
            <ul className="grid grid-cols-3 gap-4">
              {EMERGENCY_CONTACTS.map((contact) => (
                <li key={contact.number} className="flex flex-col gap-1">
                  <span dir="ltr" className="numeral text-3xl text-ink">
                    {contact.number}
                  </span>
                  <span className="text-xs text-ink-3">{f[contact.key]}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-x-6 gap-y-10 py-12 lg:grid-cols-[1.2fr_1fr_1fr_1fr]">
          <FooterColumn className="col-span-2 lg:col-span-1 lg:row-span-1" heading={f.platform} base={base} links={PLATFORM_LINKS} text={f} twoColumns />
          <FooterColumn heading={f.agencies} base={base} links={AGENCIES_LINKS} text={f} />
          <FooterColumn heading={f.legalEmergency} base={base} links={LEGAL_LINKS} text={f} />
          <div className="col-span-2 flex flex-col gap-4 lg:col-span-1">
            <p className="eyebrow">{partner.label}</p>
            <PartnerLogo size="md" alt={partner.alt} />
            <p className="text-xs leading-relaxed text-ink-3">{f.independent}</p>
          </div>
        </div>

        <div className="flex flex-col gap-4 border-t border-[var(--hairline)] py-6 lg:flex-row lg:items-center lg:justify-between">
          <p className="text-sm text-ink-3">
            <span dir="ltr">© {year}</span> Masla-e-Karachi
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <InstallApp variant="footer" />
            <ThemeToggle className="border-line" />
            <LanguageSwitcher />
          </div>
          <p className="text-xs text-ink-3">{f.nonPolitical}</p>
        </div>
      </div>

      {/* Huge decorative site name: the poster-style end of the page. Not text for readers (aria-hidden), no contrast needed. */}
      <p
        aria-hidden="true"
        className="font-display pointer-events-none mt-2 select-none overflow-hidden whitespace-nowrap text-center text-[clamp(2rem,9.6vw,10.5rem)] font-extrabold leading-[0.9] tracking-[-0.04em] text-ink/[0.06] rtl:tracking-normal rtl:leading-[1.6]"
      >
        {locale === "ur" ? "مسئلہ اے کراچی" : "Masla-e-Karachi"}
      </p>
    </footer>
  );
}

interface FooterColumnProps {
  heading: string;
  base: string;
  text: FooterText;
  links: readonly { href: string; key: keyof FooterText }[];
  className?: string;
  twoColumns?: boolean;
}

function FooterColumn({ heading, base, text, links, className, twoColumns = false }: FooterColumnProps) {
  return (
    <div className={`flex flex-col gap-3 ${className ?? ""}`}>
      <h3 className="eyebrow font-display text-ink">{heading}</h3>
      <ul className={twoColumns ? "grid grid-cols-2 gap-x-6 gap-y-1 lg:grid-cols-1" : "flex flex-col gap-1"}>
        {links.map((link) => (
          <li key={link.href || "home"}>
            <Link href={`${base}${link.href}`} className={linkClass}>
              {text[link.key]}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
