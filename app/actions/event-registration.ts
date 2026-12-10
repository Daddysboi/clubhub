"use server";

import { revalidatePath, refresh as refreshCurrentRoute } from "next/cache";
import { db } from "@/lib/db";
import { eventRegistrations, people } from "@/lib/db/schema";
import {
  eventTicketCount,
  findEventRegistration,
  findPersonByPhone,
  getEventById,
} from "@/lib/db/queries";
import { formatNaira, normalisePhone } from "@/lib/format";
import { minimumEventPayment } from "@/lib/event-payment";
import { supabaseAdmin, STORAGE_BUCKETS } from "@/lib/db/supabase";
import {
  detectReceiptExtension,
  contentTypeForReceipt,
  receiptFileError,
} from "@/lib/receipts";
import { eventRegistrationSchema, firstError } from "@/lib/validation";
import type { ActionState } from "./players";

const BUCKET = STORAGE_BUCKETS.receipts;

function refreshEvent(slug: string | null) {
  refreshCurrentRoute();
  revalidatePath("/events", "layout");
  revalidatePath("/admin");
  if (slug) revalidatePath(`/events/${slug}`);
}

/**
 * Public event registration. No login: a normalised phone number recognises a
 * returning person, and the unique (event, person) index stops double entries.
 * The receipt never gets a public URL — only the organiser can open it.
 */
export async function registerForEvent(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const parsed = eventRegistrationSchema.safeParse({
    eventId: String(formData.get("eventId") ?? ""),
    fullName: String(formData.get("fullName") ?? ""),
    phone: String(formData.get("phone") ?? ""),
    guestCount: String(formData.get("guestCount") ?? "1"),
    amountPaid: String(formData.get("amountPaid") ?? ""),
    note: String(formData.get("note") ?? ""),
  });
  if (!parsed.success) {
    return {
      ok: false,
      message: firstError(parsed.error.flatten().fieldErrors),
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }
  const data = parsed.data;
  const phone = normalisePhone(data.phone);
  if (!/^\+?\d{7,19}$/.test(phone)) {
    return {
      ok: false,
      message: "Enter a valid phone number",
      fieldErrors: { phone: ["Enter a valid phone number"] },
    };
  }

  const event = await getEventById(data.eventId);
  if (!event) return { ok: false, message: "That event is no longer available." };
  if (event.status !== "live") {
    return { ok: false, message: "Registration for this event is closed." };
  }
  if (event.registrationClosesAt && new Date(event.registrationClosesAt).getTime() <= Date.now()) {
    return { ok: false, message: "Registration for this event has closed." };
  }

  const taken = await eventTicketCount(event.id);
  const remaining = event.capacity === null ? null : Math.max(0, event.capacity - taken);
  if (remaining !== null && remaining === 0) {
    return { ok: false, message: "This event is fully booked." };
  }
  if (remaining !== null && data.guestCount > remaining) {
    return {
      ok: false,
      message: `Only ${remaining} ${remaining === 1 ? "ticket" : "tickets"} left. Reduce the number of guests.`,
      fieldErrors: { guestCount: [`Only ${remaining} left.`] },
    };
  }

  // The organiser sets a floor, not a fixed price. Paying more is allowed, but
  // the guest cannot claim less than the floor for the tickets they booked.
  const minimum = minimumEventPayment(event.price, data.guestCount);
  if (data.amountPaid < minimum) {
    const message = `Pay at least ${formatNaira(minimum)} for ${data.guestCount} ${
      data.guestCount === 1 ? "ticket" : "tickets"
    }.`;
    return { ok: false, message, fieldErrors: { amountPaid: [message] } };
  }

  const receipt = formData.get("receipt");
  if (!receipt || typeof receipt === "string" || receipt.size === 0) {
    return {
      ok: false,
      message: "Upload your payment receipt.",
      fieldErrors: { receipt: ["Upload your payment receipt."] },
    };
  }
  const fileError = receiptFileError(receipt);
  if (fileError) {
    return { ok: false, message: fileError, fieldErrors: { receipt: [fileError] } };
  }

  const existing = await findPersonByPhone(phone);
  let personId = existing?.id ?? null;
  if (!personId) {
    const inserted = await db
      .insert(people)
      .values({ fullName: data.fullName, phone })
      .returning({ id: people.id });
    personId = inserted[0]?.id ?? null;
  }
  if (!personId) return { ok: false, message: "Could not save your details. Try again." };

  if (await findEventRegistration(event.id, personId)) {
    return { ok: false, message: "This phone number is already registered for this event." };
  }

  const bytes = new Uint8Array(await receipt.arrayBuffer());
  const ext = detectReceiptExtension(bytes.slice(0, 16));
  if (!ext) {
    return {
      ok: false,
      message: "That file is not a readable JPG, PNG, WebP or PDF receipt.",
      fieldErrors: { receipt: ["That file is not a readable receipt."] },
    };
  }

  const path = `${event.id}/${crypto.randomUUID()}.${ext}`;
  const { error: uploadError } = await supabaseAdmin()
    .storage.from(BUCKET)
    .upload(path, bytes, { contentType: contentTypeForReceipt(ext), upsert: false });
  if (uploadError) {
    console.error("[events] receipt upload failed", uploadError.message);
    return { ok: false, message: "The receipt could not be uploaded. Try again." };
  }

  try {
    await db.insert(eventRegistrations).values({
      eventId: event.id,
      personId,
      guestCount: data.guestCount,
      amountPaid: data.amountPaid,
      note: data.note || null,
      paymentStatus: "unverified",
      receiptPath: path,
      receiptType: contentTypeForReceipt(ext),
    });
  } catch {
    // Never leave a private receipt behind for a registration that did not save.
    await supabaseAdmin().storage.from(BUCKET).remove([path]);
    return { ok: false, message: "Could not save your registration. Try again." };
  }

  refreshEvent(event.slug);
  return {
    ok: true,
    message: "Registered. Your receipt is with the organiser for review.",
  };
}
