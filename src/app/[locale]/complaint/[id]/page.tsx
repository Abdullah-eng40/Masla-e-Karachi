import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ComplaintDetail from "@/components/complaint/ComplaintDetail";
import type { Complaint } from "@/components/complaint/types";
import { SERVER_CATEGORIES } from "../../../_lib/categories";
import { getComplaintById } from "../../../_lib/data";
import { toAppLocale } from "../../../_lib/format";
import { buildPageMetadata } from "../../../_lib/seo";
import PageContainer from "../../../_components/PageContainer";

export const dynamic = "force-dynamic";

interface ComplaintDetailPageProps {
  params: Promise<{ locale: string; id: string }>;
}

const MAX_TITLE = 60;
const MAX_DESCRIPTION = 155;

/** Short status word for the title (the long status labels would not fit in 60 characters). */
const STATUS_WORD: Record<string, { en: string; ur: string }> = {
  published: { en: "Open", ur: "زیرِ التوا" },
  in_progress: { en: "In Progress", ur: "کام جاری ہے" },
  citizen_fix_pending_verification: { en: "Verifying", ur: "تصدیق باقی" },
  resolved_department: { en: "Resolved", ur: "حل شدہ" },
  resolved_community: { en: "Resolved", ur: "حل شدہ" },
  reopened: { en: "Reopened", ur: "دوبارہ کھلا" },
};

/** Whitespace-normalised text without URLs, e-mail addresses and phone numbers, cut to ~155 characters at a word end. */
function cleanDescription(raw: string): string {
  const text = raw
    .replace(/(?:https?:\/\/|www\.)\S+/gi, " ")
    .replace(/\S+@\S+\.\S+/g, " ")
    .replace(/\+?\d[\d\s().-]{5,}\d/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (text.length <= MAX_DESCRIPTION) return text;
  const cut = text.slice(0, MAX_DESCRIPTION - 1);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > 80 ? cut.slice(0, lastSpace) : cut).trimEnd()}\u2026`;
}

/** "{Category} in {area} - {status}" (Urdu: "{area} میں {category} - {status}"), at most 60 characters. The area is shortened first. */
function buildTitle(complaint: Complaint, isUrdu: boolean): string {
  const category = SERVER_CATEGORIES.find((c) => c.id === complaint.category);
  const categoryLabel = category ? (isUrdu ? category.labelUr : category.labelEn) : complaint.category;
  const word = STATUS_WORD[complaint.status];
  const statusLabel = word ? (isUrdu ? word.ur : word.en) : "";
  const make = (area: string) =>
    isUrdu
      ? `${area} میں ${categoryLabel}${statusLabel ? ` - ${statusLabel}` : ""}`
      : `${categoryLabel} in ${area}${statusLabel ? ` - ${statusLabel}` : ""}`;

  let area = complaint.areaName.replace(/\s+/g, " ").trim();
  let title = make(area);
  if (title.length > MAX_TITLE) {
    const room = area.length - (title.length - MAX_TITLE) - 1;
    area = room >= 3 ? `${area.slice(0, room).trimEnd()}\u2026` : "";
    title = area ? make(area) : isUrdu ? `${categoryLabel}${statusLabel ? ` - ${statusLabel}` : ""}` : make("Karachi");
  }
  return title.slice(0, MAX_TITLE);
}

export async function generateMetadata({ params }: ComplaintDetailPageProps): Promise<Metadata> {
  const { locale: rawLocale, id } = await params;
  const locale = toAppLocale(rawLocale);
  const isUrdu = locale === "ur";
  const complaint = await getComplaintById(id);

  // Unknown, pending or rejected ids are a 404: never indexed, and no canonical for a made-up address.
  if (!complaint) {
    return {
      title: isUrdu ? "شکایت نہیں ملی" : "Complaint not found",
      robots: { index: false, follow: false },
    };
  }

  // Sensitive reports (or an empty description blanked by getComplaintById): generic title and sentence,
  // no area, no description, never indexed.
  if (complaint.category === "sensitive_activity" || complaint.description.trim() === "") {
    return buildPageMetadata({
      locale,
      path: `/complaint/${complaint.id}`,
      title: isUrdu ? "شکایت کی تفصیل" : "Complaint Detail",
      description: isUrdu ? "تفصیل نجی رکھی گئی ہے۔" : "Details are kept private.",
      noindex: true,
    });
  }

  const title = buildTitle(complaint, isUrdu);
  const description =
    cleanDescription(complaint.description) ||
    (isUrdu ? `${complaint.areaName} میں شہری شکایت - مسئلہ اے کراچی۔` : `Citizen complaint in ${complaint.areaName} - Masla-e-Karachi.`);

  return buildPageMetadata({ locale, path: `/complaint/${complaint.id}`, title, description });
}

/**
 * Page 4: Complaint Detail. Loads one public complaint from Supabase and
 * hands it to ComplaintDetail, which owns the layout / voting / "mark as
 * fixed" logic. Unknown, unapproved or invalid ids give a 404.
 */
export default async function ComplaintDetailPage({ params }: ComplaintDetailPageProps) {
  const { id } = await params;
  const complaint = await getComplaintById(id);

  if (!complaint) notFound();

  return (
    <PageContainer className="py-8 sm:py-10 lg:py-12">
      <ComplaintDetail complaint={complaint} />
    </PageContainer>
  );
}
