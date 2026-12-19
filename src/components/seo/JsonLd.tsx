/**
 * Renders one JSON-LD structured-data block (<script type="application/ld+json">).
 *
 * The data is plain JSON that browsers never execute, but it can contain text that came from the database
 * (an authority name, say). So it is serialised with JSON.stringify and then `<`, `>` and `&` (and the two
 * line-separator characters) are written as \uXXXX escapes: the text can never contain "</script>" or open an
 * HTML comment, whatever a name says. The JSON stays valid and means the same thing.
 *
 * Renders nothing for null / undefined, so callers can pass a builder result straight in
 * (the builders in src/app/_lib/seo.ts return null while NEXT_PUBLIC_SITE_URL is missing).
 */

/** The schema.org vocabulary address (not a site address; it lives here because the SEO files must hold no domain). */
export const SCHEMA_CONTEXT = "https://schema.org";

/** JSON.stringify that is safe to put inside an HTML <script> element. */
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

export default function JsonLd({ data }: { data: Record<string, unknown> | null | undefined }) {
  if (!data) return null;
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }} />;
}
