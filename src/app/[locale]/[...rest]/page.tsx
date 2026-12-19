import { notFound } from "next/navigation";

/**
 * Catch-all for URLs like /en/no-such-page. Without it Next.js would show its
 * plain built-in 404 (no Navbar, no language). Throwing notFound() here makes
 * it render [locale]/not-found.tsx inside the normal site frame.
 * Real pages always win over this route.
 */
export default function UnknownPage() {
  notFound();
}
