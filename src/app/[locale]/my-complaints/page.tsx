import type { Metadata } from "next";
import { getMessages } from "@/messages";
import { toAppLocale } from "../../_lib/format";
import LinkButton from "../../_components/LinkButton";
import PageContainer from "../../_components/PageContainer";
import PageHero from "../../_components/PageHero";
import { Icon } from "@/components/ui";
import MyComplaintsList from "./MyComplaintsList";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  return { title: getMessages(toAppLocale(locale)).myComplaints.title };
}

/** Page 7: My Complaints - tracking codes saved in this browser, each with its latest status. */
export default async function MyComplaintsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const loc = toAppLocale(locale);
  const m = getMessages(loc);
  return (
    <>
      <PageHero
        compact
        eyebrow={m.myComplaints.eyebrow}
        title={m.myComplaints.title}
        subtitle={m.myComplaints.subtitle}
        action={
          <LinkButton href={`/${loc}/report`} className="min-h-12 w-full px-7 sm:w-auto">
            <Icon name="plus" size={20} />
            {m.myComplaints.reportCta}
          </LinkButton>
        }
      />
      <PageContainer className="py-8 sm:py-10 lg:py-12">
        <MyComplaintsList locale={loc} />
      </PageContainer>
    </>
  );
}
