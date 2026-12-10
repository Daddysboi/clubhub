import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  eventRegistrationSchema,
  gatheringSchema,
  paymentStatusSchema,
} from "@/lib/validation";
import {
  contentTypeForReceipt,
  detectReceiptExtension,
  receiptFileError,
  RECEIPT_ACCEPT,
} from "@/lib/receipts";
import { normalisePhone } from "@/lib/format";
import { minimumEventPayment } from "@/lib/event-payment";

function source(path: string): string {
  return readFileSync(join(process.cwd(), path), "utf8");
}

describe("event registration validation", () => {
  it("accepts the minimal guest form: one registration is one place", () => {
    const parsed = eventRegistrationSchema.safeParse({
      eventId: "3f2504e0-4f89-41d3-9a0c-0305e82c3301",
      fullName: "Ada Okafor",
      phone: "0803 123 4567",
      amountPaid: "10000",
    });
    expect(parsed.success).toBe(true);
  });

  it("rejects a short phone number and a missing amount", () => {
    const base = {
      eventId: "3f2504e0-4f89-41d3-9a0c-0305e82c3301",
      fullName: "Ada Okafor",
      phone: "0803",
      amountPaid: "5000",
    };
    expect(eventRegistrationSchema.safeParse(base).success).toBe(false);
    expect(
      eventRegistrationSchema.safeParse({ ...base, phone: "08031234567", amountPaid: "" }).success,
    ).toBe(false);
  });

  it("treats the organiser amount as a flat minimum, never below zero", () => {
    expect(minimumEventPayment(5000)).toBe(5000);
    expect(minimumEventPayment(0)).toBe(0);
    expect(minimumEventPayment(-100)).toBe(0);
  });

  it("normalises phone spacing so a returning guest is recognised", () => {
    expect(normalisePhone(" 0803 (123) 4567 ")).toBe("08031234567");
    expect(normalisePhone("+234 803 123 4567")).toBe("+2348031234567");
  });

  it("requires bank details before an event can be published", () => {
    const base = {
      name: "Final Year Party",
      slug: "final-year-party",
      description: "",
      venue: "Efab Bridge",
      startsAt: "",
      registrationClosesAt: "",
      status: "draft",
      capacity: "",
      price: "5000",
      bankName: "",
      accountName: "",
      accountNumber: "",
      paymentNote: "",
    };
    expect(gatheringSchema.safeParse(base).success).toBe(true);
    expect(gatheringSchema.safeParse({ ...base, status: "live" }).success).toBe(false);
    expect(
      gatheringSchema.safeParse({
        ...base,
        status: "live",
        bankName: "Access Bank",
        accountName: "Mastic FC",
        accountNumber: "0123456789",
      }).success,
    ).toBe(true);
  });

  it("only accepts organiser payment states", () => {
    expect(
      paymentStatusSchema.safeParse({
        registrationId: "3f2504e0-4f89-41d3-9a0c-0305e82c3301",
        status: "verified",
      }).success,
    ).toBe(true);
    expect(
      paymentStatusSchema.safeParse({
        registrationId: "3f2504e0-4f89-41d3-9a0c-0305e82c3301",
        status: "paid",
      }).success,
    ).toBe(false);
  });
});

describe("receipt files", () => {
  const bytes = (...values: number[]) => new Uint8Array(values);

  it("detects real file signatures rather than trusting names", () => {
    expect(detectReceiptExtension(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe("jpg");
    expect(
      detectReceiptExtension(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)),
    ).toBe("png");
    expect(detectReceiptExtension(bytes(0x25, 0x50, 0x44, 0x46, 0x2d))).toBe("pdf");
    expect(detectReceiptExtension(bytes(0x4d, 0x5a, 0x90, 0x00))).toBeNull();
  });

  it("maps extension back to the stored content type", () => {
    expect(contentTypeForReceipt("pdf")).toBe("application/pdf");
    expect(contentTypeForReceipt("jpg")).toBe("image/jpeg");
    expect(RECEIPT_ACCEPT).toContain(".pdf");
  });

  it("rejects wrong types, empty files and oversized files", () => {
    expect(receiptFileError({ name: "a.exe", type: "application/x-msdownload", size: 10 })).toMatch(
      /JPG, PNG, WebP or PDF/,
    );
    expect(receiptFileError({ name: "a.pdf", type: "application/pdf", size: 0 })).toMatch(/empty/);
    expect(
      receiptFileError({ name: "a.pdf", type: "application/pdf", size: 6 * 1024 * 1024 }),
    ).toMatch(/larger than 5 MB/);
    expect(receiptFileError({ name: "a.pdf", type: "application/pdf", size: 1024 })).toBeNull();
  });
});

describe("event storage contract", () => {
  const sql = source("supabase/schema.sql");

  it("keeps one person per event and receipts in a private bucket", () => {
    expect(sql).toContain("unique (event_id, person_id)");
    expect(sql).toContain("'event-receipts'");
    expect(sql).toMatch(/'event-receipts',\s*\n\s*'event-receipts',\s*\n\s*false/);
    expect(sql).toContain("'event-photos'");
  });

  it("never gives a public URL to a receipt", () => {
    const action = source("app/actions/event-registration.ts");
    expect(action).toContain("STORAGE_BUCKETS.receipts");
    expect(action).not.toContain("publicImageUrl");
    expect(action).toContain("event.status !== \"live\"");
  });

  it("keeps the public form to name, phone, amount and receipt", () => {
    const form = source("components/events/EventRegistrationForm.tsx");
    expect(form).not.toContain("Number of tickets");
    expect(form).not.toContain("Anything we should know?");
    expect(form).not.toContain('name="guestCount"');
    expect(form).not.toContain('name="note"');
    expect(form).not.toContain("minimumPerTicket");
    expect(form).not.toContain("We've got your details");
    expect(form).not.toContain("organiser will check your receipt");
    expect(form).not.toContain("phone number is stored for the organiser only");
    expect(form).toContain("✅");

    const page = source("app/events/[slug]/page.tsx");
    expect(page).not.toContain("Minimum per ticket");
    expect(page).not.toContain("This is a minimum per ticket");
    expect(page).not.toContain("Guest details");
    expect(page).not.toContain("Register your place");
    expect(page).not.toContain("scales with the number of tickets");
    expect(page).not.toContain("Pay first, then upload your transfer receipt");
    expect(page).toContain('query.preview === "success"');
    expect(page).toContain("<EventRegistrationSuccess eventName={event.name} showAction={false} />");
    expect(page).toContain('<BackLink fallbackHref="/events" />');
    expect(page).not.toContain("← All events");
    expect(page).toContain('photos[0]?.url ?? "/event-hero-1920.jpg"');
    expect(page).toContain('<a href="#register" className={buttonVariants()}>');
    expect(source("components/events/EventPhotoGallery.tsx")).toContain('id="photos"');
  });

  it("lets an admin publish photos to a public bucket", () => {
    const action = source("app/actions/event-photos.ts");
    expect(action).toContain("STORAGE_BUCKETS.eventPhotos");
    expect(action).toContain("publicImageUrl");
    expect(action).toContain("requireAdmin");
  });
});
