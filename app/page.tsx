import Image from "next/image";
import Link from "next/link";
import {
  eventTicketCount,
  getEventPhotos,
  getStandings,
  getTournamentMatches,
  getTournamentMemories,
  getTournamentTeams,
  listEvents,
  listTournaments,
} from "@/lib/db/queries";
import { Card, EmptyState, SectionHeading, Stamp } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { MatchCard } from "@/components/MatchCard";
import { StandingsTable } from "@/components/StandingsTable";
import { TeamCrest } from "@/components/TeamCrest";
import { formatDate, formatNaira, isPast } from "@/lib/format";
import { statusLabel, statusTone } from "@/lib/tones";
import type { CommunityEvent, Team, Tournament } from "@/lib/db/schema";

export const dynamic = "force-dynamic";

type Featured =
  | { kind: "tournament"; tournament: Tournament }
  | { kind: "event"; event: CommunityEvent };

function createdAtTime(item: { createdAt: Date | string }): number {
  return item.createdAt instanceof Date
    ? item.createdAt.getTime()
    : new Date(item.createdAt).getTime();
}

/** The home banner shows one explicit featured item. Without a pin, the newest
 *  live item wins; without a live item, the newest visible one does. */
function pickFeatured(
  tournaments: Tournament[],
  events: CommunityEvent[],
): Featured | null {
  const candidates: Featured[] = [
    ...tournaments.map((tournament) => ({ kind: "tournament" as const, tournament })),
    ...events.map((event) => ({ kind: "event" as const, event })),
  ];
  if (candidates.length === 0) return null;

  const explicit = candidates.filter((item) =>
    item.kind === "tournament" ? item.tournament.featured : item.event.featured,
  );
  const live = candidates.filter((item) =>
    item.kind === "tournament" ? item.tournament.status === "live" : item.event.status === "live",
  );
  const pool = explicit.length > 0 ? explicit : live.length > 0 ? live : candidates;

  return pool.reduce((latest, item) => {
    const itemTime = createdAtTime(item.kind === "tournament" ? item.tournament : item.event);
    const latestTime = createdAtTime(
      latest.kind === "tournament" ? latest.tournament : latest.event,
    );
    return itemTime > latestTime ? item : latest;
  });
}

export default async function HomePage() {
  const [allTournaments, allEvents] = await Promise.all([listTournaments(), listEvents()]);
  const visibleTournaments = allTournaments.filter((t) => t.status !== "draft");
  const visibleEvents = allEvents.filter((e) => e.status !== "draft");
  const featured = pickFeatured(visibleTournaments, visibleEvents);

  if (!featured) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-12 sm:py-20">
        <EmptyState
          title="No cups or events yet"
          hint="Once the organiser publishes a tournament or event it appears here with details, photos and registration."
          action={
            <Link href="/join" className="block w-full sm:w-auto sm:inline-block">
              <Button block>Register as a player</Button>
            </Link>
          }
        />
      </div>
    );
  }

  const featuredTournament = featured.kind === "tournament" ? featured.tournament : null;
  const featuredEvent = featured.kind === "event" ? featured.event : null;

  const tournamentDetails = featuredTournament
    ? await Promise.all([
        getTournamentTeams(featuredTournament.id),
        getTournamentMatches(featuredTournament.id),
        getStandings(featuredTournament.id),
        getTournamentMemories(featuredTournament.id),
      ])
    : null;
  const teamList = tournamentDetails?.[0] ?? [];
  const matchList = tournamentDetails?.[1] ?? [];
  const standings = tournamentDetails?.[2] ?? [];
  const memories = tournamentDetails?.[3] ?? [];
  const teamMap = new Map(teamList.map((t) => [t.id, t as Team]));

  const eventPhotos = featuredEvent ? await getEventPhotos(featuredEvent.id) : [];
  const eventTickets = featuredEvent ? await eventTicketCount(featuredEvent.id) : 0;
  const eventPhotoPreview = eventPhotos.slice(0, 3);
  const eventFull =
    featuredEvent?.capacity != null && eventTickets >= featuredEvent.capacity;

  const upcoming = matchList.filter((m) => m.status === "scheduled");
  const finished = matchList.filter((m) => m.status === "finished");
  const liveMatches = matchList.filter((m) => m.status === "live");
  const leader = standings[0];
  const leaderInPlay = Boolean(leader && leader.played > 0);
  const featuredLive =
    featuredTournament?.status === "live" || featuredEvent?.status === "live";
  const eventRegistrationOpen =
    featuredEvent?.status === "live" &&
    !eventFull &&
    !isPast(featuredEvent.registrationClosesAt);

  const featuredName = featuredTournament?.name ?? featuredEvent!.name;
  const featuredDescription = featuredTournament?.description ?? featuredEvent!.description;
  const featuredVenue = featuredTournament?.venue ?? featuredEvent!.venue;
  const featuredDate = featuredTournament?.startDate ?? featuredEvent!.startsAt;
  const featuredStatus = featuredTournament?.status ?? featuredEvent!.status;
  const heroImage = eventPhotos[0]?.url ?? "/steptodown.com830993.jpg";

  // Tournament memories deep-link into the album; event photos open the event
  // page where the full gallery lives.
  const photoPreview = featuredTournament ? memories.slice(0, 3) : eventPhotoPreview;
  const photoHref = featuredTournament
    ? `/tournaments/${featuredTournament.slug}#memories`
    : `/events/${featuredEvent!.slug}`;

  const otherTournaments = featuredTournament
    ? visibleTournaments.filter((t) => t.id !== featuredTournament.id)
    : visibleTournaments;
  const otherEvents = featuredEvent
    ? visibleEvents.filter((e) => e.id !== featuredEvent.id)
    : visibleEvents;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:py-12">
      <section className="relative overflow-hidden rounded-xl border border-[var(--rule)] bg-[var(--surface)] p-6 sm:p-10">
        <Image
          src={heroImage}
          alt=""
          aria-hidden
          fill
          priority
          sizes="100vw"
          className="pointer-events-none object-cover object-center opacity-70 brightness-[0.78] saturate-[0.9] select-none"
        />
        <div
          aria-hidden
          className="absolute inset-0 bg-gradient-to-r from-[var(--surface)] via-[var(--surface)]/90 to-transparent"
        />
        <div className="relative z-10 max-w-2xl">
          <Stamp tone={statusTone(featuredStatus)}>
            {featuredLive ? (
              <>
                <span className="size-1.5 animate-pulse rounded-full bg-[var(--live)]" />
                Live now
              </>
            ) : (
              statusLabel(featuredStatus)
            )}
          </Stamp>

          <h1 className="mt-4 text-3xl font-black leading-tight tracking-tight text-[var(--ink)] sm:text-5xl">
            {featuredName}
          </h1>

          {featuredDescription ? (
            <p className="mt-3 text-base leading-relaxed text-[var(--ink-2)]">
              {featuredDescription}
            </p>
          ) : null}

          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-sm text-[var(--ink-3)]">
            {featuredVenue ? <span>{featuredVenue}</span> : null}
            {featuredDate ? <span>{formatDate(featuredDate)}</span> : null}
            {featuredTournament ? (
              <span>
                {teamList.length} {teamList.length === 1 ? "team" : "teams"}
              </span>
            ) : (
              <span className="font-semibold text-[var(--pitch)]">
                from {formatNaira(featuredEvent!.price)}
              </span>
            )}
          </div>

          <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            {featuredTournament ? (
              <>
                <Link href={`/tournaments/${featuredTournament.slug}`} className="block">
                  <Button block>View competition</Button>
                </Link>
                {featuredLive ? (
                  <Link href={`/join/${featuredTournament.slug}`} className="block">
                    <Button block variant="secondary">Register to play</Button>
                  </Link>
                ) : (
                  <Button block variant="secondary" disabled>
                    Registration closed
                  </Button>
                )}
              </>
            ) : (
              <>
                <Link href={`/events/${featuredEvent!.slug}`} className="block">
                  <Button block>View event</Button>
                </Link>
                {eventRegistrationOpen ? (
                  <Link href={`/events/${featuredEvent!.slug}`} className="block">
                    <Button block variant="secondary">Register</Button>
                  </Link>
                ) : (
                  <Button block variant="secondary" disabled>
                    Registration closed
                  </Button>
                )}
              </>
            )}
          </div>
        </div>

        {featuredTournament && leaderInPlay ? (
          <div className="relative z-10 mt-8 inline-flex items-center gap-3 rounded-lg border border-[var(--pitch)]/40 bg-[var(--pitch-a12)] px-4 py-3">
            <TeamCrest team={leader!.team} size={36} />
            <div>
              <p className="text-[11px] uppercase tracking-widest text-[var(--pitch)]">Leading</p>
              <p className="font-bold text-[var(--ink)]">
                {leader!.team.name} · {leader!.points} pts
              </p>
            </div>
          </div>
        ) : null}
      </section>

      {featuredTournament ? (
        <>
          {liveMatches.length > 0 ? (
            <section className="mt-10">
              <SectionHeading title="Live now" eyebrow="In play" />
              <div className="grid gap-4 sm:grid-cols-2">
                {liveMatches.map((m) => (
                  <MatchCard key={m.id} match={m} teams={teamMap} />
                ))}
              </div>
            </section>
          ) : null}

          <section className="mt-10">
            <SectionHeading
              title="Upcoming fixtures"
              eyebrow="Schedule"
              action={
                <Link
                  href={`/tournaments/${featuredTournament.slug}`}
                  className="text-sm font-semibold text-[var(--pitch)] hover:underline"
                >
                  All fixtures
                </Link>
              }
            />
            {upcoming.length === 0 ? (
              <Card className="px-6 py-10 text-center text-sm text-[var(--ink-3)] ruling">
                No upcoming fixtures scheduled.
              </Card>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {upcoming.slice(0, 6).map((m) => (
                  <MatchCard key={m.id} match={m} teams={teamMap} />
                ))}
              </div>
            )}
          </section>

          <div className="mt-10 grid gap-6 lg:grid-cols-2">
            <section>
              <SectionHeading title="Recent results" eyebrow="Results" />
              <Card className="overflow-hidden">
                {finished.length === 0 ? (
                  <p className="ruling px-4 py-10 text-center text-sm text-[var(--ink-3)]">
                    No results yet. Scores appear here once games finish.
                  </p>
                ) : (
                  [...finished]
                    .reverse()
                    .slice(0, 6)
                    .map((m) => {
                      const home = teamMap.get(m.homeTeamId);
                      const away = teamMap.get(m.awayTeamId);
                      if (!home || !away) return null;
                      return (
                        <div
                          key={m.id}
                          className="flex items-center gap-2.5 border-b border-[var(--rule)] px-4 py-3 last:border-0"
                        >
                          <TeamCrest team={home} size={26} />
                          <span className="flex-1 truncate text-right text-sm font-semibold text-[var(--ink)]">
                            {home.name}
                          </span>
                          <span className="shrink-0 rounded-md bg-white/10 px-2.5 py-1 text-sm font-black tabular-nums text-[var(--ink)]">
                            {m.homeScore} – {m.awayScore}
                          </span>
                          <span className="flex-1 truncate text-sm font-semibold text-[var(--ink)]">
                            {away.name}
                          </span>
                          <TeamCrest team={away} size={26} />
                        </div>
                      );
                    })
                )}
              </Card>
            </section>

            <section>
              <SectionHeading title="Standings" eyebrow="Table" />
              <Card className="overflow-hidden">
                <StandingsTable standings={standings} />
              </Card>
            </section>
          </div>
        </>
      ) : null}

      {photoPreview.length > 0 ? (
        <section className="mt-12">
          <SectionHeading
            title="Photos"
            eyebrow={featuredTournament ? "Memories" : "From the event"}
            action={
              <Link
                href={photoHref}
                className="text-sm font-semibold text-[var(--pitch)] hover:underline"
              >
                {featuredTournament ? "View album" : "View event"}
              </Link>
            }
          />
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {photoPreview.map((photo) => (
              <Link
                key={photo.id}
                href={
                  featuredTournament
                    ? `/tournaments/${featuredTournament.slug}?photo=${photo.id}`
                    : `/events/${featuredEvent!.slug}`
                }
                className="group relative block aspect-[4/3] overflow-hidden rounded-xl border border-[var(--rule)] bg-[var(--surface)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--pitch)]"
              >
                <Image
                  src={photo.url}
                  alt={photo.caption ?? "Event photo"}
                  fill
                  sizes="(max-width: 640px) 50vw, 240px"
                  className="object-cover transition duration-300 group-hover:scale-105"
                />
                <span
                  aria-hidden
                  className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent"
                />
                <span className="absolute inset-x-2 bottom-2 line-clamp-1 text-xs font-semibold text-white">
                  {photo.caption ?? (featuredTournament ? "Match day" : "Event photo")}
                </span>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      {otherTournaments.length > 0 ? (
        <section className="mt-12">
          <SectionHeading title="Cups" eyebrow="Tournaments" />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {otherTournaments.map((t) => (
              <Link key={t.id} href={`/tournaments/${t.slug}`}>
                <Card className="h-full p-5 transition hover:border-[var(--pitch)]/50">
                  <Stamp tone={statusTone(t.status)}>{statusLabel(t.status)}</Stamp>
                  <h3 className="mt-3 font-bold text-[var(--ink)]">{t.name}</h3>
                  <p className="mt-1 text-xs text-[var(--ink-3)]">
                    {t.venue ? `${t.venue} · ` : ""}
                    {t.startDate ? formatDate(t.startDate) : "Date TBC"}
                  </p>
                </Card>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      {otherEvents.length > 0 ? (
        <section className="mt-12">
          <SectionHeading title="Events" eyebrow="Gatherings" />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {otherEvents.map((event) => (
              <Link key={event.id} href={`/events/${event.slug}`}>
                <Card className="h-full p-5 transition hover:border-[var(--pitch)]/50">
                  <div className="flex items-center justify-between gap-2">
                    <Stamp tone={statusTone(event.status)}>{statusLabel(event.status)}</Stamp>
                    <span className="text-sm font-semibold text-[var(--pitch)]">
                      from {formatNaira(event.price)}
                    </span>
                  </div>
                  <h3 className="mt-3 font-bold text-[var(--ink)]">{event.name}</h3>
                  <p className="mt-1 text-xs text-[var(--ink-3)]">
                    {event.venue ? `${event.venue} · ` : ""}
                    {event.startsAt ? formatDate(event.startsAt) : "Date TBC"}
                  </p>
                  {event.description ? (
                    <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-[var(--ink-2)]">
                      {event.description}
                    </p>
                  ) : null}
                </Card>
              </Link>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
