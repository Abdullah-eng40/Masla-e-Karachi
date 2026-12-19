import type { Metadata } from "next";
import { toAppLocale } from "../../_lib/format";
import PageContainer from "../../_components/PageContainer";
import PageHeader from "../../_components/PageHeader";
import { Icon } from "@/components/ui";
import OfficialDashboard from "./OfficialDashboard";

// Officer pages must not show up in search results.
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  return { title: toAppLocale(locale) === "ur" ? "افسر ڈیش بورڈ" : "Official Dashboard", robots: { index: false, follow: false } };
}

/** Official dashboard. Access: the officer's own token, tied to one authority (lib/official-token.ts). */
export default async function OfficialPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const loc = toAppLocale(locale);
  const isUrdu = loc === "ur";
  return (
    <PageContainer>
      <PageHeader
        title={isUrdu ? "افسر ڈیش بورڈ" : "Official Dashboard"}
        subtitle={
          isUrdu
            ? "کھلی شکایات دیکھیں، شہریوں کو جواب دیں اور صورتحال تبدیل کریں۔"
            : "See open complaints, reply to citizens and update the status."
        }
      >
        <span className="inline-flex w-fit items-center gap-2 rounded-full border border-neon/35 bg-neon/10 px-3 py-1 text-xs font-medium text-neon">
          <Icon name="lock" size={14} />
          {isUrdu ? "صرف مجاز افسران کے لیے" : "Authorised officers only"}
        </span>
      </PageHeader>
      <OfficialDashboard locale={loc} />
    </PageContainer>
  );
}
