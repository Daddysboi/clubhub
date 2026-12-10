"use server";

import { revalidatePath, refresh as refreshCurrentRoute } from "next/cache";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/db/auth";
import { communityEvents, eventRegistrations, tournaments } from "@/lib/db/schema";
import { getEventById } from "@/lib/db/queries";
import { isUuid } from "@/lib/format";
import { firstError, gatheringSchema, paymentStatusSchema } from "@/lib/validation";
import type { ActionState } from "./players";

function toInstant(value: string | null): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function refreshAdminEvent(id?: string | null) {
  refreshCurrentRoute();
  revalidatePath("/");
  revalidatePath("/admin");
  revalidatePath("/events", "layout");
  revalidatePath("/players");
  if (id) revalidatePath(`/admin/events/${id}`);
}

export async function saveEvent(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();

  const parsed = gatheringSchema.safeParse({
    name: String(formData.get("name") ?? ""),
    slug: String(formData.get("slug") ?? ""),
    description: String(formData.get("description") ?? ""),
    venue: String(formData.get("venue") ?? ""),
    startsAt: String(formData.get("startsAt") ?? ""),
    registrationClosesAt: String(formData.get("registrationClosesAt") ?? ""),
    status: String(formData.get("status") ?? "draft"),
    capacity: String(formData.get("capacity") ?? ""),
    price: String(formData.get("price") ?? "0"),
    bankName: String(formData.get("bankName") ?? ""),
    accountName: String(formData.get("accountName") ?? ""),
    accountNumber: String(formData.get("accountNumber") ?? ""),
    paymentNote: String(formData.get("paymentNote") ?? ""),
  });
  if (!parsed.success) {
    return {
      ok: false,
      message: firstError(parsed.error.flatten().fieldErrors),
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }
  const data = parsed.data;

  const id = String(formData.get("eventId") ?? "");
  if (id && !isUuid(id)) return { ok: false, message: "Invalid event" };
  if (id && !(await getEventById(id))) return { ok: false, message: "Event not found" };

  const clash = await db
    .select({ id: communityEvents.id })
    .from(communityEvents)
    .where(and(sql`lower(${communityEvents.slug}) = ${data.slug.toLowerCase()}`));
  if (clash[0] && clash[0].id !== id) {
    return { ok: false, message: "That URL slug is already used." };
  }

  const featured = formData.get("featured") === "on" || formData.get("featured") === "true";
  if (featured) {
    // The home banner belongs to one item, whichever table it lives in.
    await db.update(tournaments).set({ featured: false }).where(eq(tournaments.featured, true));
    await db.update(communityEvents).set({ featured: false }).where(eq(communityEvents.featured, true));
  }

  const values = {
    name: data.name,
    slug: data.slug.toLowerCase(),
    description: data.description || null,
    venue: data.venue || null,
    startsAt: toInstant(data.startsAt),
    registrationClosesAt: toInstant(data.registrationClosesAt),
    status: data.status,
    capacity: data.capacity,
    price: data.price,
    bankName: data.bankName || null,
    accountName: data.accountName || null,
    accountNumber: data.accountNumber || null,
    paymentNote: data.paymentNote || null,
    featured,
  };

  if (id) {
    await db.update(communityEvents).set(values).where(eq(communityEvents.id, id));
    refreshAdminEvent(id);
    return { ok: true, message: `Saved. /${values.slug} · ${values.status}.` };
  }

  const inserted = await db
    .insert(communityEvents)
    .values(values)
    .returning({ id: communityEvents.id });
  refreshAdminEvent(inserted[0]?.id);
  return { ok: true, message: `Created "${data.name}". Add bank details before publishing.` };
}

/** Organiser review of a submitted transfer receipt. */
export async function setEventPaymentStatus(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAdmin();

  const parsed = paymentStatusSchema.safeParse({
    registrationId: String(formData.get("registrationId") ?? ""),
    status: String(formData.get("status") ?? ""),
  });
  if (!parsed.success) {
    return { ok: false, message: firstError(parsed.error.flatten().fieldErrors) };
  }
  const { registrationId, status } = parsed.data;

  const rows = await db
    .select({ eventId: eventRegistrations.eventId })
    .from(eventRegistrations)
    .where(eq(eventRegistrations.id, registrationId))
    .limit(1);
  if (!rows[0]) return { ok: false, message: "Registration not found" };

  await db
    .update(eventRegistrations)
    .set({
      paymentStatus: status,
      verifiedAt: status === "verified" ? new Date() : null,
    })
    .where(eq(eventRegistrations.id, registrationId));

  refreshAdminEvent(rows[0].eventId);
  return { ok: true, message: status === "verified" ? "Payment verified" : "Payment status updated" };
}
