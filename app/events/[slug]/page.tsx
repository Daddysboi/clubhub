import Image from "next/image";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { eventTicketCount, getEventBySlug, getEventPhotos } from "@/lib/db/queries";
import { EventPhotoGallery } from "@/components/events/EventPhotoGallery";
import {
  EventRegistrationForm,
  EventRegistrationSuccess,
} from "@/components/events/EventRegistrationForm";
import { BackLink } from "@/components/BackLink";
import { Card, EmptyState, SectionHeading, Stamp } from "@/components/ui/card";
import { buttonVariants } from "@/lib/button-variants";
import { formatDate, formatDateTime, formatNaira, isPast } from "@/lib/format";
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

export default async function EventPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await params;
  const query = await searchParams;
  const previewSuccess = query.preview === "success";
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

  // Banner first, like a cup page: the event's own first photo when the
  // organiser has uploaded one, otherwise the shared party image.
  const bannerImage = photos[0]?.url ?? "/event-hero-1920.jpg";
  const nav = [
    { id: "details", label: "Details" },
    { id: "register", label: "Register" },
    ...(photos.length > 0 ? [{ id: "photos", label: "Photos" }] : []),
  ];

  return (
    <div className="mx-auto max-w-6xl px-4 pb-16 pt-5 sm:px-6 sm:pt-7">
      <BackLink fallbackHref="/events" />

      <header className="relative mt-4 overflow-hidden rounded-2xl border border-[var(--rule)] bg-[var(--surface)]/70">
        <Image
          src={bannerImage}
          alt=""
          aria-hidden
          fill
          priority
          sizes="100vw"
          className="pointer-events-none object-cover object-center opacity-70 brightness-[0.78] saturate-[0.9] select-none"
        />
        <div
          aria-hidden
          className="absolute inset-0 bg-gradient-to-r from-[var(--surface)] via-[var(--surface)]/88 to-transparent"
        />
        <div
          aria-hidden
          className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[var(--pitch)] via-[var(--info)] to-[var(--trophy)]"
        />
        <div className="relative p-5 sm:p-8">
          <div className="flex flex-wrap items-center gap-2.5">
            <Stamp tone={statusTone(event.status)}>{statusLabel(event.status)}</Stamp>
            <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--info)]">
              Event
            </span>
            {event.featured ? <Stamp tone="trophy">Featured</Stamp> : null}
          </div>

          <h1 className="mt-4 text-3xl font-black leading-[1.08] tracking-tight text-[var(--ink)] sm:text-5xl">
            {event.name}
          </h1>
          <p className="mt-3 text-sm font-medium text-[var(--ink-2)] sm:text-base">
            {formatDateTime(event.startsAt)}
            {event.venue ? ` · ${event.venue}` : ""}
          </p>
          {event.description ? (
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[var(--ink-2)] sm:text-base">
              {event.description}
            </p>
          ) : null}

          <dl className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-[var(--rule)] bg-[var(--rule)] sm:grid-cols-4">
            <EventStatTile
              label="Starts"
              value={event.startsAt ? formatDate(event.startsAt) : "—"}
            />
            <EventStatTile label="Venue" value={event.venue ?? "—"} />
            <EventStatTile label="Minimum" value={`from ${formatNaira(event.price)}`} />
            <EventStatTile
              label="Places left"
              value={remaining === null ? "No limit" : String(remaining)}
            />
          </dl>

          <div className="mt-6 flex flex-wrap gap-2.5">
            {registrationOpen ? (
              <a href="#register" className={buttonVariants()}>
                Register
              </a>
            ) : (
              <span
                aria-disabled="true"
                className={`${buttonVariants({ variant: "secondary" })} opacity-50`}
              >
                Registration closed
              </span>
            )}
            <a href="#details" className={buttonVariants({ variant: "secondary" })}>
              How to pay
            </a>
            {photos.length > 0 ? (
              <a href="#photos" className={buttonVariants({ variant: "secondary" })}>
                Photos ({photos.length})
              </a>
            ) : null}
          </div>
        </div>
      </header>

      <nav aria-label="On this page" className="sticky top-14 z-30 mt-5 lg:top-16">
        <div className="no-scrollbar flex gap-1 overflow-x-auto rounded-xl border border-[var(--rule)] bg-[var(--surface-a85)] p-1 backdrop-blur">
          {nav.map((item) => (
            <a
              key={item.id}
              href={`#${item.id}`}
              className="whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-semibold text-[var(--ink-3)] transition hover:bg-[var(--sunken)] hover:text-[var(--pitch)]"
            >
              {item.label}
            </a>
          ))}
        </div>
      </nav>

      <EventPhotoGallery photos={photos} eventName={event.name} />

      <div className="mt-9 grid gap-5 lg:grid-cols-2 lg:items-start">
        <section id="details" className="scroll-mt-32">
          <Card className="p-6">
          <SectionHeading title="How to pay" eyebrow="Bank transfer" />
          <dl className="grid gap-px overflow-hidden rounded-xl border border-[var(--rule)] bg-[var(--rule)] sm:grid-cols-2">
            <PaymentTile label="Bank" value={event.bankName ?? "Not set"} />
            <PaymentTile label="Account name" value={event.accountName ?? "Not set"} />
            <PaymentTile label="Account number" value={event.accountNumber ?? "Not set"} mono />
          </dl>
          {event.paymentNote ? (
            <p className="mt-4 rounded-lg bg-[var(--sunken)] px-3 py-2.5 text-sm text-[var(--ink-2)]">
              {event.paymentNote}
            </p>
          ) : null}
          {remaining !== null ? (
            <p className="mt-3 text-sm font-semibold text-[var(--pitch)]">
              {remaining} {remaining === 1 ? "place" : "places"} remaining
            </p>
          ) : null}
          </Card>
        </section>

        <div id="register" className="scroll-mt-32">
          {previewSuccess ? (
            <EventRegistrationSuccess eventName={event.name} showAction={false} />
          ) : registrationOpen ? (
            <EventRegistrationForm
              eventId={event.id}
              eventName={event.name}
              minimumAmount={event.price}
            />
          ) : (
            <EmptyState title="Registration closed" hint={closedMessage} />
          )}
        </div>
      </div>
    </div>
  );
}

function EventStatTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-[var(--surface)] px-4 py-3">
      <dt className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--ink-3)]">
        {label}
      </dt>
      <dd className="mt-1 truncate text-lg font-black tabular-nums text-[var(--ink)]">{value}</dd>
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
