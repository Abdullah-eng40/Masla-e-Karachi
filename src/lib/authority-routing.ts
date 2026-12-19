/**
 * Picks the responsible authority for a complaint.
 * Pure functions, no database calls, so the rules are easy to test.
 *
 * Order of rules (the first rule that finds an authority wins):
 *  1. A route for this category AND this town (authority_routes.town_key).
 *  2. A route for this category with no town (the default for the category).
 *  3. Old way: an authority whose `categories` list contains the category.
 * Inside each rule the lowest `priority` wins; a tie is broken by authority
 * slug and then id, so the same input always gives the same answer.
 */

export interface RouteRow {
  authority_id: string;
  category: string;
  town_key: string | null;
  priority: number | null;
}

export interface AuthorityRow {
  id: string;
  slug?: string | null;
  categories: string[] | null;
}

/**
 * Turns a place name into the key stored in authority_routes.town_key:
 * lower case, punctuation as single spaces, a trailing word "town" removed.
 * "Gulshan-e-Iqbal Town" and "gulshan e iqbal" both become "gulshan e iqbal".
 */
export function normalizeTown(name: string | null | undefined): string | null {
  if (typeof name !== "string") return null;
  const words = name
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
  if (words.length > 1 && words[words.length - 1] === "town") words.pop();
  const key = words.join(" ");
  return key.length > 0 ? key : null;
}

function byPriorityThenId(a: RouteRow, b: RouteRow): number {
  const pa = a.priority ?? 100;
  const pb = b.priority ?? 100;
  if (pa !== pb) return pa - pb;
  return a.authority_id < b.authority_id ? -1 : a.authority_id > b.authority_id ? 1 : 0;
}

/** Returns the authority id, or null when nothing matches (the caller then uses its own fallback). */
export function pickAuthorityId(
  category: string,
  townName: string | null | undefined,
  routes: RouteRow[],
  authorities: AuthorityRow[]
): string | null {
  const townKey = normalizeTown(townName);
  const forCategory = routes.filter((r) => r.category === category);

  if (townKey) {
    const local = forCategory.filter((r) => r.town_key === townKey).sort(byPriorityThenId);
    if (local.length > 0) return local[0].authority_id;
  }

  const general = forCategory.filter((r) => r.town_key === null).sort(byPriorityThenId);
  if (general.length > 0) return general[0].authority_id;

  const legacy = authorities
    .filter((a) => (a.categories ?? []).includes(category))
    .sort((a, b) => {
      const sa = a.slug ?? "";
      const sb = b.slug ?? "";
      if (sa !== sb) return sa < sb ? -1 : 1;
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });
  return legacy[0]?.id ?? null;
}
