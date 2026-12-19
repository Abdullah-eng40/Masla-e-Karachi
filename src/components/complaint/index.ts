export { default as ComplaintCard } from "./ComplaintCard";
export type { ComplaintCardProps } from "./ComplaintCard";

export { default as ComplaintDetail } from "./ComplaintDetail";
export type { ComplaintDetailProps } from "./ComplaintDetail";

export { default as StatusBadge } from "./StatusBadge";
export type { StatusBadgeProps } from "./StatusBadge";

export { default as BeforeAfterPhotos } from "./BeforeAfterPhotos";
export type { BeforeAfterPhotosProps } from "./BeforeAfterPhotos";

export { default as VoteButtons } from "./VoteButtons";
export type { VoteButtonsProps } from "./VoteButtons";

export { default as AffectedButton } from "./AffectedButton";
export type { AffectedButtonProps } from "./AffectedButton";

export { default as MarkAsFixedButton } from "./MarkAsFixedButton";
export type { MarkAsFixedButtonProps } from "./MarkAsFixedButton";

export { default as ShareButtons } from "./ShareButtons";
export type { ShareButtonsProps } from "./ShareButtons";

export type {
  Complaint,
  ComplaintSummary,
  ComplaintStatus,
  ComplaintVotes,
  ResolvedBy,
  Authority,
} from "./types";
export {
  STATUS_META,
  isResolvedStatus,
  canMarkAsFixed,
  canVoteAffected,
  getConfirmVoteMode,
  formatDaysAgo,
} from "./types";
export type { ConfirmVoteMode } from "./types";
