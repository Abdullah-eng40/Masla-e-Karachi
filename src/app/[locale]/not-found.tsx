"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { getMessages } from "@/messages";
import Logo from "@/components/layout/Logo";
import LinkButton from "../_components/LinkButton";
import { toAppLocale } from "../_lib/format";

/** 404 inside the site frame (Navbar + Footer stay). Language comes from the /en or /ur URL. */
export default function LocaleNotFound() {
  const params = useParams<{ locale?: string }>();
  const locale = toAppLocale(params?.locale ?? "en");
  const m = getMessages(locale);
  const base = `/${locale}`;
  const links = [
    { href: `${base}/feed`, label: m.nav.feed },
    { href: `${base}/map`, label: m.nav.map },
    { href: `${base}/rankings`, label: m.nav.rankings },
    { href: `${base}/my-complaints`, label: m.nav.myComplaints },
  ];

  return (
    <div className="mx-auto flex min-h-[50vh] w-full max-w-xl flex-col items-center justify-center gap-4 px-4 py-16 text-center">
      <meta name="robots" content="noindex" />
      <Logo heightClass="h-12" />
      <p className="numeral text-[clamp(6rem,30vw,11rem)] leading-none text-ink" dir="ltr">
        404
      </p>
      <h1 className="heading-2 text-ink">{m.common.notFound}</h1>
      <p className="text-sm leading-relaxed text-ink-2">{m.errors.notFoundBody}</p>
      <div className="mt-2 flex flex-wrap justify-center gap-3">
        <LinkButton href={base} variant="primary">
          {m.nav.home}
        </LinkButton>
        <LinkButton href={`${base}/report`} variant="outline">
          {m.footer.reportProblem}
        </LinkButton>
        <LinkButton href={`${base}/track`} variant="outline">
          {m.nav.track}
        </LinkButton>
      </div>
      <nav aria-label={m.nav.menu} className="mt-4 flex flex-col items-center gap-2 border-t border-line/60 pt-5">
        <h2 className="text-sm font-semibold text-ink-2">{m.nav.menu}</h2>
        <ul className="flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm">
          {links.map((l) => (
            <li key={l.href}>
              <Link href={l.href} className="link-underline text-ink hover:text-neon">
                {l.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
