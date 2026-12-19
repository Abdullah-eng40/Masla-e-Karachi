import Image from "next/image";

/**
 * The partner (Bano Qabil) logo, used everywhere on the site: footer, home page, about page and /app.
 * One component owns the look, so the pages only write <PartnerLogo size="md" alt={...} />.
 *
 * public/bano-qabil.png is a transparent PNG already trimmed to the artwork (with a small safe padding),
 * so the logo is drawn directly on the dark page: no pill, no border, no crop numbers.
 * Theme: on Dark and Night it sits on the page. Part of the artwork is white, which cannot be seen on the Light theme,
 * so there (and only there) the "logo-plate" class gives it a near-black plate (see globals.css); nothing is recoloured.
 * If the logo file is ever replaced, update PARTNER_LOGO_WIDTH / PARTNER_LOGO_HEIGHT below to the real
 * pixel size of the new file (tests/unit/partner-logo.test.ts checks that they match).
 *
 * LIGHT LOGO (optional, later): if Bano Qabil supplies a white / colour logo made for dark backgrounds,
 * add it as public/bano-qabil-light.png, set LIGHT_LOGO_SRC below to "/bano-qabil-light.png". It must have
 * the same pixel size as bano-qabil.png.
 *
 * Server-safe: no hooks, no state. It can be used from server and client components.
 */

/** null = use the standard logo file. */
export const LIGHT_LOGO_SRC = null as string | null;

const LOGO_SRC = "/bano-qabil.png";

/** Real pixel size of public/bano-qabil.png (the aspect ratio is kept at every display size). */
export const PARTNER_LOGO_WIDTH = 464;
export const PARTNER_LOGO_HEIGHT = 322;

export type PartnerLogoSize = "sm" | "md" | "lg";

// height = display height. imgSizes = display width (height x 464/322) so next/image never loads more than needed:
// sm 36px -> 52px, md 48px -> 69px, lg 96px -> 138px (rounded up a little).
const SIZES: Record<PartnerLogoSize, { height: string; imgSizes: string }> = {
  sm: { height: "h-9", imgSizes: "56px" },
  md: { height: "h-12", imgSizes: "70px" },
  lg: { height: "h-24", imgSizes: "140px" },
};

export interface PartnerLogoProps {
  size?: PartnerLogoSize;
  className?: string;
  /** Translated alt text (partner.alt from the messages files). */
  alt: string;
}

export default function PartnerLogo({ size = "md", className = "", alt }: PartnerLogoProps) {
  const { height, imgSizes } = SIZES[size];

  // The logo is a picture, not text: it never mirrors in RTL (dir="ltr" keeps it exact on /ur).
  return (
    <span dir="ltr" className={`logo-plate inline-flex max-w-full shrink-0 ${className}`}>
      <Image
        src={LIGHT_LOGO_SRC ?? LOGO_SRC}
        alt={alt}
        width={PARTNER_LOGO_WIDTH}
        height={PARTNER_LOGO_HEIGHT}
        sizes={imgSizes}
        className={`${height} w-auto max-w-full object-contain`}
      />
    </span>
  );
}
