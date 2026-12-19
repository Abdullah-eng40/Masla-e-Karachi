import type { SupabaseClient } from "@supabase/supabase-js";
import { MEDIA_BUCKET } from "@/lib/supabase/server";

export const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type AfterPhotoPurpose = "citizen_fix_after_photo" | "department_after_photo";
export const AFTER_PHOTO_PURPOSES: readonly AfterPhotoPurpose[] = [
  "citizen_fix_after_photo",
  "department_after_photo",
];

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_REGEX.test(value);
}

/** The ONLY shape of after-photo path the server ever creates: <purpose>/<complaintId>-<uuid>.jpg */
export function buildAfterPhotoPath(purpose: AfterPhotoPurpose, complaintId: string, random: string): string {
  return `${purpose}/${complaintId.toLowerCase()}-${random}.jpg`;
}

export function getPublicMediaUrl(supabase: SupabaseClient, path: string): string {
  return supabase.storage.from(MEDIA_BUCKET).getPublicUrl(path).data.publicUrl;
}

/** The storage path of a public URL of OUR media bucket, or null for any other URL. */
export function getMediaPathFromPublicUrl(supabase: SupabaseClient, url: unknown): string | null {
  if (typeof url !== "string" || url.length === 0) return null;
  const probe = "__probe__";
  const base = getPublicMediaUrl(supabase, probe).slice(0, -probe.length);
  if (!url.startsWith(base)) return null;
  const path = url.slice(base.length);
  return path.length > 0 ? path : null;
}

/**
 * Turns whatever the client sent (a storage path from /api/upload, or - for
 * older clients - the public URL that /api/upload returned) into a storage
 * path we trust. Returns null when it is not exactly one of OUR uploads for
 * THIS complaint and purpose, or when the file does not exist in storage.
 * The caller then builds the public URL itself, so a foreign host or a
 * photo that belongs to another complaint can never be stored.
 */
export async function resolveAfterPhotoPath(
  supabase: SupabaseClient,
  input: unknown,
  purpose: AfterPhotoPurpose,
  complaintId: string
): Promise<string | null> {
  if (typeof input !== "string" || input.length === 0 || input.length > 500) return null;

  let path = input.trim();
  if (/^https?:\/\//i.test(path)) {
    const probe = "__probe__";
    const base = getPublicMediaUrl(supabase, probe).slice(0, -probe.length);
    if (!path.startsWith(base)) return null;
    path = path.slice(base.length);
  }

  const shape = new RegExp(
    `^${purpose}/${complaintId.toLowerCase()}-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.jpg$`
  );
  if (!shape.test(path)) return null;

  const [folder, name] = path.split("/");
  const { data, error } = await supabase.storage.from(MEDIA_BUCKET).list(folder, { search: name, limit: 5 });
  if (error) throw error;
  return data?.some((f) => f.name === name) ? path : null;
}
