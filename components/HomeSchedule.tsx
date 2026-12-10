import Image from "next/image";
import Link from "next/link";
import { SectionHeading, Stamp } from "@/components/ui/card";
import { formatDateBadge, formatNaira } from "@/lib/format";
import { formatLabel } from "@/lib/stages";
import { statusLabel, statusTone } from "@/lib/tones";
import type { CommunityEvent, Tournament } from "@/lib/db/schema";

export type ScheduleSummary = {
  photos: string[];
  tiles: { label: string; value: string }[];
  championName?: string | null;
  note?: string | null;
  table: { team: string; played: number; points: number }[];
};

type ScheduleRow = {
  key: string;
  id: string;
  kind: "Cup" | "Event";
  name: string;
  href: string;
  date: string | Date | null;
  venue: string | null;
  status: string;
  featured: boolean;
  detail: string;
  summary: string | null;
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

/** A short teaser from the item's own description, trimmed at a word boundary
 *  so the card stays crisp instead of becoming a wall of text. */
function snippet(text: string | null | undefined, max = 150): string | null {
  const clean = text?.replace(/\s+/g, " ").trim();
  if (!clean) return null;
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > 60 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}

/**
 * The landing-page index: one card per cup and event. Each card is a teaser
 * with a few organised sections — photo banner, data tiles, champion or next
 * match (cups) / payment note (events), a mini table, and extra photos — so
 * visitors can judge at a glance, then click through for the full page. The
 * featured card is pinned first; everything else follows date order.
 */
export function HomeSchedule({
  tournaments,
  events,
  summaries = {},
}: {
  tournaments: Tournament[];
  events: CommunityEvent[];
  summaries?: Record<string, ScheduleSummary>;
}) {
  const rows: ScheduleRow[] = [
    ...tournaments.map((tournament) => ({
      key: `cup:${tournament.id}`,
      id: tournament.id,
      kind: "Cup" as const,
      name: tournament.name,
      href: `/tournaments/${tournament.slug}`,
      date: tournament.startDate,
      venue: tournament.venue,
      status: tournament.status,
      featured: tournament.featured,
      detail: formatLabel(tournament.format),
      summary: snippet(tournament.description),
    })),
    ...events.map((event) => ({
      key: `event:${event.id}`,
      id: event.id,
      kind: "Event" as const,
      name: event.name,
      href: `/events/${event.slug}`,
      date: event.startsAt,
      venue: event.venue,
      status: event.status,
      featured: event.featured,
      detail: `from ${formatNaira(event.price)}`,
      summary: snippet(event.description),
    })),
  ];

  if (rows.length === 0) return null;

  const ordered = order(rows, currentTime());

  return (
    <section className="mt-12">
      <SectionHeading title="Cups & events" eyebrow="What's on" />
      <ul className="grid gap-4 md:grid-cols-2">
        {ordered.map((row) => {
          const badge = formatDateBadge(row.date);
          const meta = [row.venue, row.detail].filter(Boolean).join(" · ");
          const summary = summaries[row.id];
          const photos = summary?.photos ?? [];
          const extraPhotos = photos.slice(1, 4);

          const badgeNode = (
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
          );

          return (
            <li key={row.key}>
              <Link
                href={row.href}
                className="group block h-full overflow-hidden rounded-2xl border border-[var(--rule)] bg-[var(--surface)]/70 transition duration-200 hover:-translate-y-0.5 hover:border-[var(--pitch)]/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--pitch)]"
              >
                {photos[0] ? (
                  <div className="relative h-40 w-full overflow-hidden sm:h-44">
                    <Image
                      src={photos[0]}
                      alt=""
                      aria-hidden
                      fill
                      sizes="(max-width: 768px) 100vw, 50vw"
                      className="object-cover transition duration-300 group-hover:scale-[1.03]"
                    />
                    <span
                      aria-hidden
                      className="absolute inset-0 bg-gradient-to-t from-black/35 to-transparent"
                    />
                    <div className="absolute bottom-3 left-4">{badgeNode}</div>
                  </div>
                ) : null}

                <div className="p-5">
                  {!photos[0] ? <div className="mb-3">{badgeNode}</div> : null}

                  <div className="flex items-start gap-3">
                    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                      <Stamp tone={statusTone(row.status)}>{statusLabel(row.status)}</Stamp>
                      <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--ink-3)]">
                        {row.kind}
                      </span>
                      {row.featured ? <Stamp tone="trophy">Featured</Stamp> : null}
                    </div>
                    <span
                      aria-hidden
                      className="ml-auto shrink-0 text-lg text-[var(--ink-3)] transition group-hover:translate-x-0.5 group-hover:text-[var(--pitch)]"
                    >
                      →
                    </span>
                  </div>

                  <p className="mt-3 line-clamp-2 text-xl font-black leading-tight text-[var(--ink)] transition group-hover:text-[var(--pitch)]">
                    {row.name}
                  </p>
                  {row.summary ? (
                    <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-[var(--ink-2)]">
                      {row.summary}
                    </p>
                  ) : null}
                  {meta ? (
                    <p className="mt-2 truncate text-xs text-[var(--ink-3)]">{meta}</p>
                  ) : null}

                  {summary?.tiles && summary.tiles.length > 0 ? (
                    <dl className="mt-4 grid grid-cols-3 gap-px overflow-hidden rounded-xl border border-[var(--rule)] bg-[var(--rule)]">
                      {summary.tiles.map((tile) => (
                        <div key={tile.label} className="bg-[var(--surface)] px-3 py-2.5">
                          <dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--ink-3)]">
                            {tile.label}
                          </dt>
                          <dd className="mt-0.5 truncate text-base font-black tabular-nums text-[var(--ink)]">
                            {tile.value}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  ) : null}

                  {summary?.championName ? (
                    <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-[var(--trophy)]/40 bg-[var(--trophy-tint)] px-3.5 py-2.5">
                      <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--trophy)]">
                        Champions
                      </span>
                      <span className="min-w-0 flex-1 truncate font-black text-[var(--ink)]">
                        {summary.championName}
                      </span>
                      <span aria-hidden className="text-[var(--trophy)]">
                        ★
                      </span>
                    </div>
                  ) : summary?.note ? (
                    <p className="mt-4 truncate rounded-xl bg-[var(--sunken)] px-3.5 py-2.5 text-sm font-medium text-[var(--ink-2)]">
                      {summary.note}
                    </p>
                  ) : null}

                  {summary?.table && summary.table.length > 0 ? (
                    <div className="mt-4">
                      <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--ink-3)]">
                        Table
                      </p>
                      <div className="mt-1.5">
                        {summary.table.map((entry, index) => (
                          <div
                            key={entry.team}
                            className="grid grid-cols-[1.5rem_minmax(0,1fr)_auto_2.5rem] items-center gap-2 border-b border-[var(--rule)] py-1.5 text-sm last:border-b-0"
                          >
                            <span className="font-bold tabular-nums text-[var(--ink-3)]">
                              {index + 1}
                            </span>
                            <span className="truncate font-semibold text-[var(--ink)]">
                              {entry.team}
                            </span>
                            <span className="text-xs tabular-nums text-[var(--ink-3)]">
                              {entry.played} played
                            </span>
                            <span className="text-right font-black tabular-nums text-[var(--ink)]">
                              {entry.points} pts
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  {extraPhotos.length > 0 ? (
                    <div className="mt-4 grid grid-cols-3 gap-2">
                      {extraPhotos.map((src) => (
                        <div
                          key={src}
                          className="relative h-16 overflow-hidden rounded-lg border border-[var(--rule)]"
                        >
                          <Image
                            src={src}
                            alt=""
                            aria-hidden
                            fill
                            sizes="(max-width: 768px) 33vw, 20vw"
                            className="object-cover"
                          />
                        </div>
                      ))}
                    </div>
                  ) : null}

                  <div className="mt-5 flex items-center justify-between gap-3 border-t border-[var(--rule)] pt-4">
                    <span className="font-semibold text-[var(--pitch)]">{row.detail}</span>
                    <span className="text-sm font-semibold text-[var(--ink-3)] transition group-hover:text-[var(--pitch)]">
                      View details →
                    </span>
                  </div>
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
