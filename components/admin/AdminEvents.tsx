import Link from "next/link";
import { EmptyState, SectionHeading, Stamp } from "@/components/ui/card";
import { formatDate, formatNaira } from "@/lib/format";
import { statusLabel, statusTone } from "@/lib/tones";

type EventRow = {
  id: string;
  name: string;
  slug: string;
  status: string;
  startsAt: Date | string | null;
  capacity: number | null;
  price: number;
  ticketCount: number;
  featured: boolean;
};

/** Events overview. Creation lives in the Create tab; payment details and the
 *  registration list live on each event's own page. */
export function AdminEvents({ events }: { events: EventRow[] }) {
  return (
    <div>
      <section>
        <SectionHeading title="Events" eyebrow="Manage" />
        {events.length === 0 ? (
          <EmptyState
            title="No events yet"
            hint="Create your first event from the Create tab, add bank details, then publish its registration page."
          />
        ) : (
          <div className="overflow-hidden rounded-xl border border-[var(--rule)]">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-[var(--rule)] bg-[var(--surface)]/50 text-left text-[11px] uppercase tracking-[0.12em] text-[var(--ink-3)]">
                  <th scope="col" className="px-4 py-3 font-semibold">Event</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Status</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Date</th>
                  <th scope="col" className="px-4 py-3 text-right font-semibold">Tickets</th>
                  <th scope="col" className="px-4 py-3 text-right font-semibold">Min. price</th>
                </tr>
              </thead>
              <tbody>
                {events.map((event) => (
                  <tr key={event.id} className="border-b border-[var(--rule)] last:border-b-0">
                    <th scope="row" className="px-4 py-3 text-left font-semibold">
                      <Link
                        href={`/admin/events/${event.id}`}
                        className="rounded text-[var(--ink)] underline decoration-dotted underline-offset-4 hover:text-[var(--pitch)]"
                      >
                        {event.name}
                      </Link>
                      <span className="mt-0.5 block text-xs font-normal text-[var(--ink-3)]">
                        /events/{event.slug}
                      </span>
                    </th>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Stamp tone={statusTone(event.status)}>{statusLabel(event.status)}</Stamp>
                        {event.featured ? <Stamp tone="pitch">Featured</Stamp> : null}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-[var(--ink-2)]">
                      {formatDate(event.startsAt)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-[var(--ink-2)]">
                      {event.ticketCount}
                      {event.capacity !== null ? ` / ${event.capacity}` : ""}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right text-[var(--ink-2)]">
                      {formatNaira(event.price)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
