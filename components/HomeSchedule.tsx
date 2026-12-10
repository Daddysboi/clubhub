import Link from "next/link";
import { Card, SectionHeading, Stamp } from "@/components/ui/card";
import { formatDateBadge, formatNaira } from "@/lib/format";
import { formatLabel } from "@/lib/stages";
import { statusLabel, statusTone } from "@/lib/tones";
import type { CommunityEvent, Tournament } from "@/lib/db/schema";

type ScheduleRow = {
  key: string;
  kind: "Cup" | "Event";
  name: string;
  href: string;
  date: string | Date | null;
  venue: string | null;
  status: string;
  featured: boolean;
  detail: string;
};

/** Infinity keeps undated rows out of the date comparison instead of sorting
 *  them as 1970 and pushing them above next week's fixture. */
function timeValue(value: string | Date | null): number {
  if (!value) return Number.POSITIVE_INFINITY;
  const time = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Number.isNaN(time) ? Number.POSITIVE_INFINITY : time;
}

/** Clock read kept behind a helper, like `isPast`, so the sort stays a pure
 *  function of its arguments at the call site. */
function currentTime(): number {
  return Date.now();
}

/**
 * Featured first, then upcoming by date, then undated, then the most recent
 * finished items. A plain date sort would put last month's finished cup above
 * next week's live event, which reads as broken on a landing page.
 */
function order(rows: ScheduleRow[], now: number): ScheduleRow[] {
  return [...rows].sort((a, b) => {
    if (a.featured !== b.featured) return a.featured ? -1 : 1;

    const aTime = timeValue(a.date);
    const bTime = timeValue(b.date);
    const infinity = Number.POSITIVE_INFINITY;
    const aRank = aTime === infinity ? 1 : aTime < now ? 2 : 0;
    const bRank = bTime === infinity ? 1 : bTime < now ? 2 : 0;

    if (aRank !== bRank) return aRank - bRank;
    if (aTime !== bTime) return aRank === 2 ? bTime - aTime : aTime - bTime;
    return a.name.localeCompare(b.name);
  });
}

/**
 * The landing-page index. One compact row per cup and event, so the page stays
 * a schedule rather than a wall of cards as the club adds more competitions.
 * The featured row is pinned first; everything else is ordered by date.
 */
export function HomeSchedule({
  tournaments,
  events,
}: {
  tournaments: Tournament[];
  events: CommunityEvent[];
}) {
  const rows: ScheduleRow[] = [
    ...tournaments.map((tournament) => ({
      key: `cup:${tournament.id}`,
      kind: "Cup" as const,
      name: tournament.name,
      href: `/tournaments/${tournament.slug}`,
      date: tournament.startDate,
      venue: tournament.venue,
      status: tournament.status,
      featured: tournament.featured,
      detail: formatLabel(tournament.format),
    })),
    ...events.map((event) => ({
      key: `event:${event.id}`,
      kind: "Event" as const,
      name: event.name,
      href: `/events/${event.slug}`,
      date: event.startsAt,
      venue: event.venue,
      status: event.status,
      featured: event.featured,
      detail: `from ${formatNaira(event.price)}`,
    })),
  ];

  if (rows.length === 0) return null;

  const ordered = order(rows, currentTime());

  return (
    <section className="mt-12">
      <SectionHeading title="Cups & events" eyebrow="What's on" />
      <Card className="overflow-hidden">
        <ul className="divide-y divide-[var(--rule)]">
          {ordered.map((row) => {
            const badge = formatDateBadge(row.date);
            const meta = [row.venue, row.detail].filter(Boolean).join(" · ");

            return (
              <li key={row.key}>
                <Link
                  href={row.href}
                  className="group flex items-center gap-3 px-4 py-3 transition hover:bg-white/[0.04] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--pitch)] sm:gap-4 sm:px-5"
                >
                  <div className="flex w-11 shrink-0 flex-col items-center justify-center rounded-lg border border-[var(--rule)] bg-[var(--surface)] py-1.5 sm:w-12">
                    {badge ? (
                      <>
                        <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--ink-3)]">
                          {badge.month}
                        </span>
                        <span className="text-lg font-black leading-none tabular-nums text-[var(--ink)]">
                          {badge.day}
                        </span>
                      </>
                    ) : (
                      <span className="px-1 text-center text-[10px] font-semibold uppercase leading-tight text-[var(--ink-3)]">
                        Date TBC
                      </span>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Stamp tone={statusTone(row.status)}>{statusLabel(row.status)}</Stamp>
                      <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--ink-3)]">
                        {row.kind}
                      </span>
                      {row.featured ? <Stamp tone="trophy">Featured</Stamp> : null}
                    </div>
                    <p className="mt-1 truncate font-bold text-[var(--ink)] transition group-hover:text-[var(--pitch)]">
                      {row.name}
                    </p>
                    {meta ? (
                      <p className="mt-0.5 truncate text-xs text-[var(--ink-3)]">{meta}</p>
                    ) : null}
                  </div>

                  <span
                    aria-hidden
                    className="shrink-0 text-lg text-[var(--ink-3)] transition group-hover:translate-x-0.5 group-hover:text-[var(--pitch)]"
                  >
                    →
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </Card>
    </section>
  );
}
