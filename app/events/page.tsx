import Link from "next/link";
import type { Metadata } from "next";
import { listEvents } from "@/lib/db/queries";
import { EmptyState, SectionHeading, Stamp } from "@/components/ui/card";
import { buttonVariants } from "@/lib/button-variants";
import { formatDate, formatNaira } from "@/lib/format";
import { eventCtaLabel, statusLabel, statusTone } from "@/lib/tones";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Events",
  description: "Register for club gatherings, parties and paid events.",
};

export default async function EventsPage() {
  const events = (await listEvents()).filter((event) => event.status !== "draft");

  return (
    <div className="mx-auto max-w-5xl px-4 py-10">
      <SectionHeading title="Events" eyebrow="What's on" />

      {events.length === 0 ? (
        <EmptyState
          title="No events yet"
          hint="When the organiser opens a gathering, its registration page will appear here."
        />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {events.map((event) => (
            <li key={event.id}>
              <div className="flex h-full flex-col rounded-xl border border-[var(--rule)] bg-[var(--surface)]/70 p-5">
                <div className="flex items-center justify-between gap-2">
                  <Stamp tone={statusTone(event.status)}>{statusLabel(event.status)}</Stamp>
                  <span className="text-sm font-semibold text-[var(--pitch)]">
                    from {formatNaira(event.price)}
                  </span>
                </div>
                <h2 className="mt-3 text-xl font-bold tracking-tight text-[var(--ink)]">
                  {event.name}
                </h2>
                <p className="mt-1 text-sm text-[var(--ink-3)]">
                  {formatDate(event.startsAt)}
                  {event.venue ? ` · ${event.venue}` : ""}
                </p>
                {event.description ? (
                  <p className="mt-3 line-clamp-3 text-sm leading-relaxed text-[var(--ink-2)]">
                    {event.description}
                  </p>
                ) : null}
                <Link
                  href={`/events/${event.slug}`}
                  className={`${buttonVariants({ variant: "secondary" })} mt-5 self-start`}
                >
                  {eventCtaLabel(event.status)}
                </Link>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
