import type { BadgeVariant } from "@/components/ui";
import type { CategoryId } from "@/components/report/CategoryStep";
import type { Locale } from "@/components/layout/locale";
import { formatMessage, getMessages } from "@/messages";

/**
 * Shared types and small helpers for complaints: the detail page, the
 * "Mark as Fixed" flow and the summary card used on the feed, map and
 * rankings pages. One source of truth, so every screen uses the same shape.
 *
 * Category ids come from CategoryStep.tsx (the report form picker), so there
 * is never a second list of categories that could drift out of sync.
 */

export type ComplaintStatus =
  | "pending_review" // waiting for a moderator, not public yet
  | "published" // public, waiting for the responsible authority
  | "in_progress" // the authority has replied or is working on it
  | "citizen_fix_pending_verification" // someone clicked "Mark as Fixed", the community has not confirmed yet
  | "resolved_department" // fixed by the authority
  | "resolved_community" // fixed by citizens, confirmed by the community
  | "reopened" // a "fixed" claim was rejected, or the problem came back
  | "rejected"; // moderator rejected it (fake, duplicate or wrong category)

// Who fixed the problem. Only "department" counts in the ranking (lib/ranking.ts).
export type ResolvedBy = "department" | "community" | "unknown" | null;

export interface Authority {
  id: string;
  slug: string;
  nameEn: string;
  nameUr: string;
  shortName: string; // e.g. "KWSC"
}

// Who may fix problems and get credit (see lib/helper-token.ts). Same card for every type.
export type HelperType = "individual" | "ngo" | "party";

/** The PUBLIC part of a verified helper: name, type, slug. Never an id, token, phone or e-mail. */
export interface HelperSummary {
  slug: string;
  nameEn: string;
  nameUr: string;
  helperType: HelperType;
  /** True while the helper has fewer than 3 settled fixes (shown as a small "new" mark). */
  isNew?: boolean;
}

/** A helper who says "I am working on this" (or whose fix the community is still checking). */
export interface ActiveClaim {
  helper: HelperSummary;
  /** ISO date: when the claim runs out. */
  expiresAt: string;
}

export interface ComplaintVotes {
  yes: number; // "yes, it is really fixed"
  no: number; // "no, the problem is still there"
  userVote?: "yes" | "no" | null;
}

// Full record used on the Complaint Detail page (Page 5).
export interface Complaint {
  id: string;
  category: CategoryId;
  description: string;
  areaName: string; // e.g. "Gulshan-e-Iqbal, Block 13-D"
  townName: string;
  latitude: number;
  longitude: number;
  authority: Authority;
  photoUrl: string; // original / "before" photo
  videoUrl?: string | null;
  afterPhotoUrl?: string | null;
  status: ComplaintStatus;
  resolvedBy: ResolvedBy;
  createdAt: string; // ISO date
  updatedAt: string; // ISO date
  votes: ComplaintVotes;
  /** "I am affected too" count. Undefined when the API did not send it. */
  affectedCount?: number;
  /** True if the server knows this visitor already said "affected". Optional; a device fallback is used otherwise. */
  userAffected?: boolean;
  isDuplicateOf?: string | null;
  /** The helper who fixed it. ONLY on resolved_community, never on a sensitive complaint. */
  solvedBy?: HelperSummary | null;
  /** The helper working on it right now. Never on a sensitive complaint. */
  activeClaim?: ActiveClaim | null;
}

// Lighter shape for list/feed/map-popup cards.
export type ComplaintSummary = Pick<
  Complaint,
  "id" | "category" | "areaName" | "photoUrl" | "status" | "resolvedBy" | "createdAt" | "authority" | "affectedCount"
>;

interface StatusMeta {
  variant: BadgeVariant;
  labelEn: string;
  labelUr: string;
}

// Maps every complaint status onto the Badge component's existing variant
// palette (ui/Badge.tsx) instead of inventing new colors.
const STATUS_VARIANTS: Record<ComplaintStatus, BadgeVariant> = {
  pending_review: "neutral",
  published: "pending",
  in_progress: "inProgress",
  citizen_fix_pending_verification: "pending",
  resolved_department: "resolved",
  resolved_community: "communityResolved",
  reopened: "overdue",
  rejected: "neutral",
};

const STATUS_TEXT_EN = getMessages("en").status;
const STATUS_TEXT_UR = getMessages("ur").status;

// The label texts live in en.json / ur.json (status.*). labelEn / labelUr are
// read from there, so there is one source of truth and older callers keep working.
export const STATUS_META: Record<ComplaintStatus, StatusMeta> = Object.fromEntries(
  (Object.keys(STATUS_VARIANTS) as ComplaintStatus[]).map((status) => [
    status,
    { variant: STATUS_VARIANTS[status], labelEn: STATUS_TEXT_EN[status], labelUr: STATUS_TEXT_UR[status] },
  ])
) as Record<ComplaintStatus, StatusMeta>;

/** Status text for a locale, straight from the messages files. Unknown statuses are returned as they are. */
export function getStatusLabel(status: string, locale: Locale): string {
  const labels = getMessages(locale).status as Record<string, string>;
  return labels[status] ?? status;
}

/** Category name for a locale, straight from the messages files (categories.*). Unknown ids are returned as they are. */
export function getCategoryLabel(categoryId: string, locale: Locale): string {
  const labels = getMessages(locale).categories as Record<string, string>;
  return labels[categoryId] ?? categoryId;
}

export function isResolvedStatus(status: ComplaintStatus): boolean {
  return status === "resolved_department" || status === "resolved_community";
}

// Statuses where the public "Mark as Fixed" button is shown.
export function canMarkAsFixed(status: ComplaintStatus): boolean {
  return status === "published" || status === "in_progress" || status === "reopened";
}

// Statuses where the "I am affected too" button makes sense (the problem still exists).
export function canVoteAffected(status: ComplaintStatus): boolean {
  return (
    status === "published" ||
    status === "in_progress" ||
    status === "reopened" ||
    status === "citizen_fix_pending_verification"
  );
}

export type ConfirmVoteMode = "verify" | "reopen";

/**
 * Which yes/no "is it really fixed?" question to show:
 *  - "verify": a citizen claimed a fix and the community must confirm it
 *  - "reopen": the department said resolved and people can say "still there" (API reopens it)
 * Returns null when no confirmation vote applies.
 */
export function getConfirmVoteMode(status: ComplaintStatus): ConfirmVoteMode | null {
  if (status === "citizen_fix_pending_verification") return "verify";
  if (status === "resolved_department") return "reopen";
  return null;
}

export function formatDaysAgo(isoDate: string, isUrdu: boolean): string {
  const created = new Date(isoDate).getTime();
  const diffDays = Math.max(0, Math.floor((Date.now() - created) / (1000 * 60 * 60 * 24)));
  const text = getMessages(isUrdu ? "ur" : "en").common;

  if (diffDays === 0) return text.today;
  if (diffDays === 1) return text.oneDayAgo;
  return formatMessage(text.daysAgo, { count: diffDays });
}
