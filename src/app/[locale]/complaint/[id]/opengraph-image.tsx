import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { PARTNER_LOGO_HEIGHT, PARTNER_LOGO_WIDTH } from "@/components/layout/PartnerLogo";
import { getComplaintById } from "../../../_lib/data";
import { SERVER_CATEGORIES } from "../../../_lib/categories";

/**
 * Share-preview picture (1200x630) shown by WhatsApp, Facebook, X etc. when a
 * complaint link is pasted. It is drawn on the server:
 *  - normal complaint: category + area + responsible authority
 *  - sensitive complaint, empty description, unknown or unapproved id, or the database being down: a
 *    GENERIC card with no category, no area and no photo.
 *  - if drawing with the logos fails, a plain text-only card is returned, so the route never fails.
 * The default (English-only) font is used on purpose, so no Urdu text is drawn here.
 * Colours are the site palette: lime #C3FF01 on near-black #0C1010.
 */
export const alt = "Masla-e-Karachi - Masla batao, hisaab lo";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

interface ImageProps {
  params: Promise<{ locale: string; id: string }>;
}

const NEON = "#C3FF01";
const BG = "#0C1010";
const SURFACE = "#141414";
const LINE = "#474743";
const MUTED = "#A8A8A2";
const WHITE = "#FFFFFF";

// Corner partner logo: 90px tall, width follows the real aspect ratio of public/bano-qabil.png.
const PARTNER_H = 90;
const PARTNER_W = Math.round((PARTNER_H * PARTNER_LOGO_WIDTH) / PARTNER_LOGO_HEIGHT);

/** Keeps very long area names from overflowing the card. */
function clip(value: string, max: number): string {
  return value.length > max ? `${value.slice(0, max - 1).trimEnd()}...` : value;
}

/** public/logo.png as a data URI, or null when it cannot be read (the text wordmark is used instead). */
async function readLogo(): Promise<string | null> {
  try {
    const file = await readFile(join(process.cwd(), "public", "logo.png"));
    return `data:image/png;base64,${file.toString("base64")}`;
  } catch {
    return null;
  }
}

/** public/bano-qabil.png as a data URI, or null when it cannot be read (the corner logo is then left out). */
async function readPartnerLogo(): Promise<string | null> {
  try {
    const file = await readFile(join(process.cwd(), "public", "bano-qabil.png"));
    return `data:image/png;base64,${file.toString("base64")}`;
  } catch {
    return null;
  }
}

interface CardContent {
  headline: string;
  line1: string;
  line2: string;
}

const GENERIC_CARD: CardContent = {
  headline: "A civic report from Karachi",
  line1: "Details are kept private.",
  line2: "See it on Masla-e-Karachi.",
};

function drawCard(content: CardContent, logo: string | null, partnerLogo: string | null) {
  const { headline, line1, line2 } = content;
  return new ImageResponse(
    (
      <div
        style={{
          position: "relative",
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: BG,
          padding: "44px 72px",
          color: WHITE,
          borderTop: `14px solid ${NEON}`,
        }}
      >
        <div style={{ display: "flex", flexDirection: "column" }}>
          {logo ? (
            // The PNG has transparent padding; crop it to the artwork (same crop as the navbar logo).
            <div style={{ display: "flex", position: "relative", width: 320, height: 150, overflow: "hidden" }}>
              <img src={logo} width={400} height={400} alt="" style={{ position: "absolute", left: -40, top: -135 }} />
            </div>
          ) : (
            <div style={{ display: "flex", fontSize: 44, fontWeight: 700, color: NEON }}>Masla-e-Karachi</div>
          )}
          <div style={{ display: "flex", fontSize: 28, color: MUTED, marginTop: 14 }}>Masla batao, hisaab lo</div>
        </div>

        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", width: 96, height: 6, background: NEON, borderRadius: 3, marginBottom: 22 }} />
          <div style={{ display: "flex", fontSize: 68, fontWeight: 700, lineHeight: 1.1 }}>{headline}</div>
          <div style={{ display: "flex", fontSize: 40, marginTop: 18 }}>{line1}</div>
          <div
            style={{
              display: "flex",
              alignSelf: "flex-start",
              fontSize: 30,
              color: NEON,
              marginTop: 16,
              padding: "8px 22px",
              border: `2px solid ${LINE}`,
              background: SURFACE,
              borderRadius: 6,
            }}
          >
            {line2}
          </div>
        </div>

        <div style={{ display: "flex", fontSize: 28, color: MUTED }}>Anonymous. Public. Accountable.</div>

        {partnerLogo ? (
          // Small partner mark in the bottom-right corner (same on generic and normal cards). Drawn directly on the card, no tile.
          <img
            src={partnerLogo}
            width={PARTNER_W}
            height={PARTNER_H}
            alt=""
            style={{ position: "absolute", right: 72, bottom: 52, width: PARTNER_W, height: PARTNER_H }}
          />
        ) : null}
      </div>
    ),
    { ...size }
  );
}

/** Social crawlers (WhatsApp, Facebook) give up after a few seconds, so a slow database gets the generic card. */
const DATA_WAIT_MS = 3500;

async function loadComplaint(id: string) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      getComplaintById(id),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), DATA_WAIT_MS);
      }),
    ]);
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export default async function OpengraphImage({ params }: ImageProps) {
  const { id } = await params;
  const [complaint, logo, partnerLogo] = await Promise.all([loadComplaint(id), readLogo(), readPartnerLogo()]);

  // Same privacy rule as the page metadata: sensitive, blanked (empty description), unknown or unapproved
  // reports, and a database that did not answer (null), all get the generic card.
  const generic = !complaint || complaint.category === "sensitive_activity" || complaint.description.trim() === "";
  const category = complaint ? SERVER_CATEGORIES.find((c) => c.id === complaint.category) : undefined;

  const content: CardContent = generic
    ? GENERIC_CARD
    : {
        headline: category?.labelEn ?? "Civic problem",
        line1: clip(complaint.areaName, 60),
        line2: `Responsible: ${clip(complaint.authority.shortName, 40)}`,
      };

  try {
    // ImageResponse draws while it is read, so read it here: a drawing error is caught now, not by the browser.
    const drawn = drawCard(content, logo, partnerLogo);
    return new Response(await drawn.arrayBuffer(), { headers: drawn.headers });
  } catch (err) {
    console.warn("Complaint share picture failed, using the plain card:", err instanceof Error ? err.message : err);
    // Last resort: no logos, only the generic text, so nothing private and nothing that can fail on a file.
    return drawCard(GENERIC_CARD, null, null);
  }
}
