import { cn } from "@/components/ui";

/** Plain shimmering placeholder block. Size and shape come entirely from the className. */
export default function Bone({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cn("skeleton", className)} />;
}
