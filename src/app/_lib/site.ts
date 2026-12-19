/**
 * Public site address from NEXT_PUBLIC_SITE_URL (e.g. https://maslaekarachi.com).
 * Returns null when it is empty or not a valid URL, so robots/sitemap can
 * skip absolute links instead of publishing wrong ones.
 */
export function getSiteUrl(): string | null {
  const raw = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (!raw) return null;
  try {
    return new URL(raw).origin;
  } catch {
    return null;
  }
}
