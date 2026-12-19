import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { LOCALES } from "@/components/layout/locale";

/**
 * Default share-preview picture (1200x630) for the whole site, in English and Urdu: shown by WhatsApp,
 * Facebook, X etc. when a page link without its own picture is pasted. Complaint pages have their own
 * (complaint/[id]/opengraph-image.tsx). Colours are the site palette: lime #C3FF01 on near-black #0C1010.
 *
 * Urdu: the title is drawn with a local Noto Nastaliq font file read with fs (no network). If no usable font
 * file can be read, or the picture cannot be drawn with it, the picture falls back to English text, so the
 * route never fails and never shows broken letters.
 *
 * KNOWN LIMIT (checked while building this): the image engine (satori) cannot use the site's own font file
 * (NotoNastaliqUrdu-arabic-wght.woff2: WOFF2 is not supported), and a TTF made from it still fails inside the
 * engine (its GSUB table uses lookup type 7, which satori cannot read). So today /ur gets the English card.
 * See NEEDS_FOLLOWUP in the task report for the options (a pre-drawn Urdu title picture).
 */
export const alt = "Masla-e-Karachi - Masla batao, hisaab lo";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export function generateStaticParams() {
  return LOCALES.map((locale) => ({ locale }));
}

interface ImageProps {
  params: Promise<{ locale: string }>;
}

const NEON = "#C3FF01";
const BG = "#0C1010";
const SURFACE = "#141414";
const LINE = "#474743";
const MUTED = "#A8A8A2";
const WHITE = "#FFFFFF";

const TEXT = {
  en: {
    title: "Report Karachi's civic problems",
    subtitle: "Anonymous. Public. Accountable.",
    pill: "Masla batao, hisaab lo",
  },
  ur: {
    title: "مسئلہ بتائیں، حساب لیں",
    subtitle: "کراچی کے شہری مسائل بغیر نام کے رپورٹ کریں",
    pill: "مسئلہ بتاؤ، حساب لو",
  },
} as const;

// The image engine reads TTF, OTF and WOFF, but NOT WOFF2. The site font ships as WOFF2, so it is never passed
// on. A TTF/OTF/WOFF copy named below is used when present (and the picture falls back to English if the engine
// cannot draw with it).
const URDU_FONT_FILES = ["NotoNastaliqUrdu-og.ttf", "NotoNastaliqUrdu-og.otf", "NotoNastaliqUrdu-og.woff"];

function isUsableFont(buffer: Buffer): boolean {
  const tag = buffer.subarray(0, 4).toString("latin1");
  return tag !== "wOF2" && (tag === "wOFF" || tag === "OTTO" || tag === "true" || buffer.readUInt32BE(0) === 0x00010000);
}

/** The Urdu font as bytes, or null when no usable file can be read. */
async function readUrduFont(): Promise<ArrayBuffer | null> {
  for (const name of URDU_FONT_FILES) {
    try {
      const file = await readFile(join(process.cwd(), "src", "app", "fonts", name));
      if (isUsableFont(file)) return file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer;
    } catch {
      // try the next file
    }
  }
  return null;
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

type Language = keyof typeof TEXT;

function drawCard(language: Language, logo: string | null, urduFont: ArrayBuffer | null) {
  const text = TEXT[language];
  const rtl = language === "ur";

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
          padding: "56px 72px",
          color: WHITE,
          borderTop: `14px solid ${NEON}`,
          direction: rtl ? "rtl" : "ltr",
          // Never set fontFamily to undefined: the image engine crashes on it. Only add it when Urdu is drawn.
          ...(rtl ? { fontFamily: "NotoNastaliqUrdu" } : {}),
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", alignItems: rtl ? "flex-end" : "flex-start" }}>
          {logo ? (
            // The PNG has transparent padding; crop it to the artwork (same crop as the complaint share picture).
            <div style={{ display: "flex", position: "relative", width: 320, height: 150, overflow: "hidden" }}>
              <img src={logo} width={400} height={400} alt="" style={{ position: "absolute", left: -40, top: -135 }} />
            </div>
          ) : (
            <div style={{ display: "flex", fontSize: 44, fontWeight: 700, color: NEON }}>Masla-e-Karachi</div>
          )}
        </div>

        <div style={{ display: "flex", flexDirection: "column", alignItems: rtl ? "flex-end" : "flex-start" }}>
          <div style={{ display: "flex", width: 96, height: 6, background: NEON, borderRadius: 3, marginBottom: 28 }} />
          <div style={{ display: "flex", fontSize: rtl ? 84 : 78, fontWeight: 700, lineHeight: rtl ? 1.5 : 1.1 }}>{text.title}</div>
          <div style={{ display: "flex", fontSize: rtl ? 40 : 38, color: MUTED, marginTop: 20, lineHeight: rtl ? 1.6 : 1.2 }}>{text.subtitle}</div>
          <div
            style={{
              display: "flex",
              fontSize: 32,
              color: NEON,
              marginTop: 28,
              padding: rtl ? "4px 26px" : "8px 26px",
              border: `2px solid ${LINE}`,
              background: SURFACE,
              borderRadius: 6,
            }}
          >
            {text.pill}
          </div>
        </div>
      </div>
    ),
    {
      ...size,
      ...(rtl && urduFont ? { fonts: [{ name: "NotoNastaliqUrdu", data: urduFont, weight: 400 as const, style: "normal" as const }] } : {}),
    }
  );
}

export default async function OpengraphImage({ params }: ImageProps) {
  const { locale } = await params;
  const [logo, urduFont] = await Promise.all([readLogo(), locale === "ur" ? readUrduFont() : Promise.resolve(null)]);

  if (locale === "ur" && urduFont) {
    try {
      // ImageResponse draws while it is read, so read it here: a font the engine cannot use is caught now.
      const drawn = drawCard("ur", logo, urduFont);
      return new Response(await drawn.arrayBuffer(), { headers: drawn.headers });
    } catch (err) {
      console.warn("Urdu share picture failed, using the English card:", err instanceof Error ? err.message : err);
    }
  }
  return drawCard("en", logo, null);
}
