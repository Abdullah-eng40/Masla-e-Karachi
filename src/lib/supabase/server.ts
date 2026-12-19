import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { isDemoMode } from "@/lib/demo/demo-mode";
import { getDemoClient } from "@/lib/demo/demo-db";
import { SupabaseNotConfiguredError } from "./errors";

/**
 * Server-only Supabase client using the SERVICE ROLE key. This bypasses Row
 * Level Security, so it must NEVER be imported into any "use client" file
 * or reach the browser bundle - only import this from API routes
 * (src/app/api/**) or other server-side code.
 *
 * Needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local.
 */

// Hard stop for one normal query. Must stay >= QUERY_TIMEOUT_MS of src/app/_lib/data.ts (4000 ms):
// the page layer gives up on a slow attempt first and retries once; this abort is the safety net
// that ends the abandoned request, and it also gives API routes (writes too) a fair 8 seconds.
const QUERY_TIMEOUT_MS = 8000;
// Storage uploads of big photos need more time than a normal query.
const UPLOAD_TIMEOUT_MS = 30000;

let cachedClient: SupabaseClient | null = null;

export function getSupabaseAdmin(): SupabaseClient {
  // Showcase mode: fake in-memory data, read-only, only when Supabase is not configured (see src/lib/demo/demo-mode.ts).
  if (isDemoMode()) return getDemoClient();
  if (cachedClient) return cachedClient;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceRoleKey) {
    throw new SupabaseNotConfiguredError();
  }

  cachedClient = createClient(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    // A slow or unreachable Supabase must fail fast instead of hanging a page for many seconds.
    // Storage uploads of big photos need more time than a normal query.
    global: {
      fetch: (input, init) => {
        const target = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        const ms = target.includes("/storage/v1/") ? UPLOAD_TIMEOUT_MS : QUERY_TIMEOUT_MS;
        return fetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(ms) });
      },
    },
  });

  return cachedClient;
}

/** Supabase Storage bucket that holds every NON-sensitive complaint photo/video. */
export const MEDIA_BUCKET = "complaint-media";

/** PRIVATE bucket for sensitive-category media. Never public; admins get signed URLs only. */
export const PRIVATE_MEDIA_BUCKET = "complaint-media-private";
