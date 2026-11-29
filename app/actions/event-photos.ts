"use server";

import { revalidatePath, refresh as refreshCurrentRoute } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/db/auth";
import { eventPhotos } from "@/lib/db/schema";
import { getEventById } from "@/lib/db/queries";
import { isUuid } from "@/lib/format";
import {
  publicImageUrl,
  storagePathFromPublicUrl,
  supabaseAdmin,
  STORAGE_BUCKETS,
} from "@/lib/db/supabase";
import {
  contentTypeFor,
  detectImageExtension,
  MAX_PHOTOS_PER_BATCH,
  memoryFileError,
} from "@/lib/images";
import { eventPhotoMetaSchema, firstError } from "@/lib/validation";
import type { ActionState } from "./players";

const BUCKET = STORAGE_BUCKETS.eventPhotos;

function refreshGallery(eventId: string, slug?: string | null) {
  refreshCurrentRoute();
  revalidatePath("/events", "layout");
  revalidatePath("/admin");
  revalidatePath(`/admin/events/${eventId}`);
  if (slug) revalidatePath(`/events/${slug}`);
}

/** Bulk upload for a public event gallery. The browser resizes first; the
 *  server re-checks type, size and magic bytes before writing anything. */
export async function uploadEventPhotos(formData: FormData): Promise<ActionState> {
  await requireAdmin();

  const eventId = String(formData.get("eventId") ?? "");
  if (!isUuid(eventId)) return { ok: false, message: "Invalid event" };
  const event = await getEventById(eventId);
  if (!event) return { ok: false, message: "Event not found" };

  const files = formData.getAll("photos").filter((value): value is File => {
    return typeof value !== "string" && typeof value.arrayBuffer === "function" && value.size > 0;
  });
  if (files.length === 0) return { ok: false, message: "Choose at least one photo." };
  if (files.length > MAX_PHOTOS_PER_BATCH) {
    return { ok: false, message: `Choose up to ${MAX_PHOTOS_PER_BATCH} photos at a time.` };
  }

  const captions = formData.getAll("caption");
  const widths = formData.getAll("width");
  const heights = formData.getAll("height");
  const storage = supabaseAdmin().storage.from(BUCKET);
  const added: string[] = [];
  const failed: string[] = [];

  for (let i = 0; i < files.length; i++) {
    const file = files[i]!;
    const name = file.name || `Photo ${i + 1}`;

    const parsed = eventPhotoMetaSchema.safeParse({
      eventId,
      caption: String(captions[i] ?? ""),
      width: String(widths[i] ?? ""),
      height: String(heights[i] ?? ""),
    });
    if (!parsed.success) {
      failed.push(`${name}: ${firstError(parsed.error.flatten().fieldErrors)}`);
      continue;
    }

    const fileError = memoryFileError(file);
    if (fileError) {
      failed.push(fileError);
      continue;
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const ext = detectImageExtension(bytes.slice(0, 16));
    if (!ext) {
      failed.push(`${name}: this is not a readable JPG, PNG or WebP image.`);
      continue;
    }

    const path = `${eventId}/${crypto.randomUUID()}.${ext}`;
    const { error: uploadError } = await storage.upload(path, bytes, {
      contentType: contentTypeFor(ext),
      upsert: false,
    });
    if (uploadError) {
      console.error("[event-photos] upload failed", uploadError.message);
      failed.push(`${name}: upload failed. Try again.`);
      continue;
    }

    try {
      await db.insert(eventPhotos).values({
        eventId,
        url: publicImageUrl(BUCKET, path),
        caption: parsed.data.caption || null,
        width: parsed.data.width,
        height: parsed.data.height,
      });
      added.push(name);
    } catch {
      await supabaseAdmin().storage.from(BUCKET).remove([path]);
      failed.push(`${name}: could not be saved. Try again.`);
    }
  }

  refreshGallery(eventId, event.slug);
  if (added.length === 0) {
    return { ok: false, message: failed[0] ?? "No photos were uploaded." };
  }
  const suffix = failed.length > 0 ? ` ${failed.length} failed: ${failed.slice(0, 2).join("; ")}` : "";
  return {
    ok: true,
    message: `Added ${added.length} ${added.length === 1 ? "photo" : "photos"}.${suffix}`,
  };
}

export async function deleteEventPhoto(formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const photoId = String(formData.get("photoId") ?? "");
  if (!isUuid(photoId)) return { ok: false, message: "Invalid photo" };

  const rows = await db.select().from(eventPhotos).where(eq(eventPhotos.id, photoId)).limit(1);
  const photo = rows[0];
  if (!photo) return { ok: false, message: "Photo not found" };

  const path = storagePathFromPublicUrl(photo.url, BUCKET);
  try {
    await db.delete(eventPhotos).where(eq(eventPhotos.id, photoId));
  } catch {
    return { ok: false, message: "Could not remove the photo. Try again." };
  }

  let cleanupFailed = false;
  if (path) {
    const { error } = await supabaseAdmin().storage.from(BUCKET).remove([path]);
    cleanupFailed = Boolean(error);
    if (error) console.error("[event-photos] storage cleanup failed", error.message);
  }

  const event = await getEventById(photo.eventId);
  refreshGallery(photo.eventId, event?.slug);
  return {
    ok: true,
    message: cleanupFailed
      ? "Photo removed from the gallery; the stored file could not be purged."
      : "Photo removed",
  };
}

/** Single-argument wrapper for <form action>. */
export async function deleteEventPhotoForm(formData: FormData): Promise<void> {
  await deleteEventPhoto(formData);
}
