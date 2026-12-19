import Image from "next/image";
import { cn } from "@/components/ui/utils";

export interface LogoProps {
  /** Tailwind height class, e.g. "h-9". Width follows the artwork's proportions. Use at least h-7 (28 px) in the header and h-10 (40 px) in the footer. */
  heightClass?: string;
  priority?: boolean;
  className?: string;
}

/**
 * The Masla-e-Karachi wordmark in lime (public/logo-tight.png, made by scripts/generate-favicons.mjs).
 * The file is already cropped to the artwork (416 x 203, 8 px margin), so the height class is the real height of the picture.
 * Never stretched, never mirrored (also in right-to-left pages), never recoloured with a CSS filter.
 * The Arabic word is white, which cannot be seen on the Light theme, so there the logo sits on a near-black plate
 * (.logo-plate in globals.css; no plate in Dark and Night).
 */
export default function Logo({ heightClass = "h-9", priority = false, className }: LogoProps) {
  return (
    <span className={cn("logo-plate inline-block shrink-0 align-middle", heightClass, className)}>
      <Image
        src="/logo-tight.png"
        alt="Masla-e-Karachi"
        width={416}
        height={203}
        priority={priority}
        sizes="(max-width: 640px) 160px, 280px"
        className="block h-full w-auto max-w-none"
      />
    </span>
  );
}
