import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentAdmin } from "@/lib/db/auth";
import { getEventById, getEventPhotos, listEventRegistrations } from "@/lib/db/queries";
import { supabaseAdmin, STORAGE_BUCKETS } from "@/lib/db/supabase";
import { AdminTabs } from "@/components/admin/AdminTabs";
import { AdminEventPhotos } from "@/components/admin/AdminEventPhotos";
import { EventRegistrationList, type AdminEventRegistration } from "@/components/admin/EventRegistrationList";
import { NewEventForm } from "@/components/admin/NewEventForm";
import { SignOutButton } from "@/components/SignOutButton";
import { Card, Stamp } from "@/components/ui/card";
import { formatDateTime } from "@/lib/format";
import { paymentLabel, statusLabel, statusTone } from "@/lib/tones";

export const dynamic = "force-dynamic";

export default async function AdminEventPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const admin = await getCurrentAdmin();
  if (!admin) redirect(`/admin?next=${encodeURIComponent(`/admin/events/${id}`)}`);

  const event = await getEventById(id);
  if (!event) notFound();

  const [registrationRows, photos] = await Promise.all([
    listEventRegistrations(event.id),
    getEventPhotos(event.id),
  ]);

  // Receipts are private. Signed URLs are minted on the server for this
  // organiser-only page and expire quickly; no public URL is ever stored.
  const rows: AdminEventRegistration[] = await Promise.all(
    registrationRows.map(async ({ registration, person }) => {
      const { data, error } = await supabaseAdmin()
        .storage.from(STORAGE_BUCKETS.receipts)
        .createSignedUrl(registration.receiptPath, 60 * 10);
      if (error) console.error("[events] signed receipt URL failed", error.message);
      return {
        id: registration.id,
        fullName: person.fullName,
        phone: person.phone,
        guestCount: registration.guestCount,
        amountPaid: registration.amountPaid,
        note: registration.note,
        paymentStatus: registration.paymentStatus,
        createdAt: registration.createdAt,
        receiptUrl: error ? null : (data?.signedUrl ?? null),
        receiptType: registration.receiptType,
      };
    }),
  );

  const verified = rows.filter((r) => r.paymentStatus === "verified").length;
  const tickets = rows.reduce((total, row) => total + row.guestCount, 0);

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <header className="mb-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link href="/admin" className="text-sm text-[var(--ink-3)] hover:text-[var(--ink)]">
            ← All tournaments and events
          </Link>
          <div className="flex items-center gap-3">
            <span className="hidden text-xs text-[var(--ink-3)] sm:inline">{admin.email}</span>
            <SignOutButton />
          </div>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold tracking-tight text-[var(--ink)] sm:text-3xl">
            {event.name}
          </h1>
          <Stamp tone={statusTone(event.status)}>{statusLabel(event.status)}</Stamp>
        </div>
        <p className="mt-1 text-sm text-[var(--ink-3)]">
          /events/{event.slug} · {formatDateTime(event.startsAt)}
          {event.venue ? ` · ${event.venue}` : ""}
        </p>

        <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { label: "Registrations", value: rows.length },
            { label: "Tickets", value: tickets },
            { label: "Verified", value: verified },
            { label: "Photos", value: photos.length },
          ].map((stat) => (
            <Card key={stat.label} className="px-4 py-3">
              <dt className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--ink-3)]">
                {stat.label}
              </dt>
              <dd className="mt-0.5 text-2xl font-bold tabular-nums text-[var(--ink)]">
                {stat.value}
              </dd>
            </Card>
          ))}
        </dl>
      </header>

      <AdminTabs
        initial="registrations"
        tabs={[
          {
            id: "registrations",
            label: "Registrations",
            badge: rows.length,
            content: <EventRegistrationList rows={rows} />,
          },
          {
            id: "photos",
            label: "Photos",
            badge: photos.length,
            content: <AdminEventPhotos eventId={event.id} photos={photos} />,
          },
          {
            id: "settings",
            label: "Settings",
            hint: "Details and bank account",
            content: (
              <section className="space-y-4">
                <NewEventForm initial={event} />
                <Card className="p-4 text-sm text-[var(--ink-2)]">
                  Payment review: {verified} verified ·{" "}
                  {rows.filter((r) => r.paymentStatus === "unverified").length}{" "}
                  {paymentLabel("unverified").toLowerCase()} ·{" "}
                  {rows.filter((r) => r.paymentStatus === "rejected").length} rejected.
                </Card>
              </section>
            ),
          },
        ]}
      />
    </div>
  );
}
