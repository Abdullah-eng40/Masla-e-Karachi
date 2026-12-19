import type { SupabaseClient } from "@supabase/supabase-js";
import { MEDIA_BUCKET } from "@/lib/supabase/server";
import { AFTER_PHOTO_PURPOSES, getPublicMediaUrl } from "@/lib/media-path";

/**
 * Deletes after-photos nobody is using. /api/upload stores a photo BEFORE the claim is
 * submitted, so a claim that is never sent leaves a public file behind. A file is removed only when
 * it is older than `minAgeMs` AND no complaint points to it.
 * Never throws: a failed cleanup must not break the cron that calls it.
 */

export const ORPHAN_MIN_AGE_MS = 24 * 60 * 60 * 1000;
const PAGE_SIZE = 100;
const MAX_FILES_PER_RUN = 500;

interface StoredFile {
  name: string;
  created_at?: string | null;
}

export async function cleanupOrphanAfterPhotos(
  supabase: SupabaseClient,
  minAgeMs: number = ORPHAN_MIN_AGE_MS
): Promise<{ scanned: number; deleted: number }> {
  let scanned = 0;
  let deleted = 0;
  const cutoff = Date.now() - minAgeMs;

  try {
    for (const folder of AFTER_PHOTO_PURPOSES) {
      // Oldest first, so a large backlog is worked off over several nights.
      const { data, error } = await supabase.storage
        .from(MEDIA_BUCKET)
        .list(folder, { limit: PAGE_SIZE, sortBy: { column: "created_at", order: "asc" } });
      if (error) {
        console.error("[cleanup] listing failed:", folder, error.message);
        continue;
      }

      const old = ((data ?? []) as StoredFile[])
        .slice(0, MAX_FILES_PER_RUN)
        .filter((f) => {
          if (!f.name || f.name === ".emptyFolderPlaceholder") return false;
          const created = f.created_at ? Date.parse(f.created_at) : NaN;
          return Number.isFinite(created) && created < cutoff; // unknown age: leave it alone
        });
      scanned += old.length;
      if (old.length === 0) continue;

      const urlByPath = new Map(old.map((f) => [`${folder}/${f.name}`, getPublicMediaUrl(supabase, `${folder}/${f.name}`)]));
      const { data: used, error: usedError } = await supabase
        .from("complaints")
        .select("after_photo_url")
        .in("after_photo_url", [...urlByPath.values()]);
      if (usedError) {
        console.error("[cleanup] could not check which photos are used:", usedError.message);
        continue;
      }

      const usedUrls = new Set((used ?? []).map((row) => (row as { after_photo_url: string }).after_photo_url));
      const orphanPaths = [...urlByPath.entries()].filter(([, url]) => !usedUrls.has(url)).map(([path]) => path);
      if (orphanPaths.length === 0) continue;

      const { error: removeError } = await supabase.storage.from(MEDIA_BUCKET).remove(orphanPaths);
      if (removeError) console.error("[cleanup] removal failed:", removeError.message);
      else deleted += orphanPaths.length;
    }
  } catch (err) {
    console.error("[cleanup] after-photo cleanup failed:", err);
  }

  return { scanned, deleted };
}
