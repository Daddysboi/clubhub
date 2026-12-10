import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { eventTicketCount, getEventBySlug, getEventPhotos } from "@/lib/db/queries";
import { EventPhotoGallery } from "@/components/events/EventPhotoGallery";
import { EventRegistrationForm } from "@/components/events/EventRegistrationForm";
import { Card, EmptyState, SectionHeading, Stamp } from "@/components/ui/card";
import { formatDateTime, formatNaira, isPast } from "@/lib/format";
import { statusLabel, statusTone } from "@/lib/tones";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const event = await getEventBySlug(slug);
  if (!event || event.status === "draft") return { title: "Event unavailable" };
  return {
    title: event.name,
    description: event.description ?? `Register for ${event.name} on ClubHub.`,
  };
}

export default async function EventPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const event = await getEventBySlug(slug);
  if (!event || event.status === "draft") notFound();

  const [taken, photos] = await Promise.all([
    eventTicketCount(event.id),
    getEventPhotos(event.id),
  ]);
  const pastDeadline = isPast(event.registrationClosesAt);
  const full = event.capacity !== null && taken >= event.capacity;
  const registrationOpen = event.status === "live" && !pastDeadline && !full;
  const remaining = event.capacity === null ? null : Math.max(0, event.capacity - taken);

  let closedMessage = "Registration for this event is closed.";
  if (event.status === "done") closedMessage = "This event is completed and no longer accepting registrations.";
  else if (pastDeadline) closedMessage = "The registration deadline has passed.";
  else if (full) closedMessage = "This event is fully booked.";

  return (
    <div className="mx-auto max-w-5xl px-4 py-10">
      <Link href="/events" className="text-sm text-[var(--ink-3)] hover:text-[var(--ink)]">
        ← All events
      </Link>

      <header className="mt-4">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-3xl font-bold tracking-tight text-[var(--ink)]">{event.name}</h1>
          <Stamp tone={statusTone(event.status)}>{statusLabel(event.status)}</Stamp>
        </div>
        <p className="mt-2 text-[var(--ink-2)]">
          {formatDateTime(event.startsAt)}
          {event.venue ? ` · ${event.venue}` : ""}
        </p>
        {event.description ? (
          <p className="mt-3 max-w-2xl leading-relaxed text-[var(--ink-2)]">{event.description}</p>
        ) : null}
      </header>

      <div className="mt-8 grid gap-5 lg:grid-cols-2 lg:items-start">
        <Card className="p-6">
          <SectionHeading title="How to pay" eyebrow="Bank transfer" />
          <dl className="grid gap-px overflow-hidden rounded-xl border border-[var(--rule)] bg-[var(--rule)] sm:grid-cols-2">
            <PaymentTile label="Minimum per ticket" value={formatNaira(event.price)} />
            <PaymentTile label="Bank" value={event.bankName ?? "Not set"} />
            <PaymentTile label="Account name" value={event.accountName ?? "Not set"} />
            <PaymentTile label="Account number" value={event.accountNumber ?? "Not set"} mono />
          </dl>
          {event.paymentNote ? (
            <p className="mt-4 rounded-lg bg-[var(--sunken)] px-3 py-2.5 text-sm text-[var(--ink-2)]">
              {event.paymentNote}
            </p>
          ) : null}
          <p className="mt-4 text-xs leading-relaxed text-[var(--ink-3)]">
            This is a minimum per ticket, not a fixed price — you can pay more. The minimum
            scales with the number of tickets you book. Pay first, then upload your transfer
            receipt in the registration form. Your place is confirmed once the organiser verifies
            the receipt.
          </p>
          {remaining !== null ? (
            <p className="mt-3 text-sm font-semibold text-[var(--pitch)]">
              {remaining} {remaining === 1 ? "ticket" : "tickets"} remaining
            </p>
          ) : null}
        </Card>

        <div id="register" className="scroll-mt-24">
          <SectionHeading
            title="Register your place"
            eyebrow={`Guest details · ${event.name}`}
            action={
              registrationOpen ? <Stamp tone="pitch">Open</Stamp> : <Stamp>Closed</Stamp>
            }
          />
          {registrationOpen ? (
            <EventRegistrationForm
              eventId={event.id}
              eventName={event.name}
              minimumPerTicket={event.price}
            />
          ) : (
            <EmptyState title="Registration closed" hint={closedMessage} />
          )}
        </div>
      </div>

      <EventPhotoGallery photos={photos} eventName={event.name} />
    </div>
  );
}

function PaymentTile({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="bg-[var(--surface)] px-4 py-3">
      <dt className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--ink-3)]">
        {label}
      </dt>
      <dd
        className={`mt-1 font-semibold text-[var(--ink)] ${mono ? "font-mono tracking-wider" : ""}`}
      >
        {value}
      </dd>
    </div>
  );
}
