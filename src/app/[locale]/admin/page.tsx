import type { Metadata } from "next";
import { getMessages } from "@/messages";
import { Icon } from "@/components/ui";
import { toAppLocale } from "../../_lib/format";
import PageContainer from "../../_components/PageContainer";
import PageHeader from "../../_components/PageHeader";
import AdminPanel from "./AdminPanel";

// Staff-only screen: keep it out of search results.
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  return { title: getMessages(locale).admin.title, robots: { index: false, follow: false } };
}

/** Admin panel: login, moderation queue, contact messages, audit log. */
export default async function AdminPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const loc = toAppLocale(locale);
  const m = getMessages(loc);
  return (
    <PageContainer>
      <PageHeader title={m.admin.title} subtitle={m.admin.subtitle}>
        <span className="inline-flex w-fit items-center gap-2 rounded-full border border-neon/35 bg-neon/10 px-3 py-1 text-xs font-medium text-neon">
          <Icon name="lock" size={14} />
          {m.admin.overline}
        </span>
      </PageHeader>
      <AdminPanel locale={loc} text={m.admin} statusText={m.status} />
    </PageContainer>
  );
}
