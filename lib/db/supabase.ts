import "server-only";
import { createClient } from "@supabase/supabase-js";

function keys() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error(
      "Supabase env vars missing. Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local",
    );
  }
  return { url, key };
}

/** Service-role client for uploads + storage reads. Server only, never exposed. */
export function supabaseAdmin() {
  const { url, key } = keys();
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export const STORAGE_BUCKETS = {
  players: "player-photos",
  teams: "team-logos",
  matches: "match-photos",
  tournaments: "tournament-banners",
  memories: "tournament-memories",
  receipts: "event-receipts",
  eventPhotos: "event-photos",
} as const;

export type BucketName = (typeof STORAGE_BUCKETS)[keyof typeof STORAGE_BUCKETS];

export function publicImageUrl(bucket: BucketName, path: string) {
  const { url } = keys();
  return `${url}/storage/v1/object/public/${bucket}/${path}`;
}

/** Inverse of publicImageUrl — used when removing or downloading an object. */
export function storagePathFromPublicUrl(url: string, bucket: BucketName): string | null {
  const marker = `/storage/v1/object/public/${bucket}/`;
  const at = url.indexOf(marker);
  if (at < 0) return null;
  try {
    return decodeURIComponent(url.slice(at + marker.length).split("?")[0]);
  } catch {
    return null;
  }
}