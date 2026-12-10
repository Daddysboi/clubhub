import Link from "next/link";
import {
  getTournamentMatches,
  listEventsWithCounts,
  listTournaments,
} from "@/lib/db/queries";
import { SignupForm } from "@/components/SignupForm";
import { Card, SectionHeading } from "@/components/ui/card";
import { signupPlayer } from "@/app/actions/players";
import { formatDate, formatNaira, isPast } from "@/lib/format";
import { tournamentIsComplete } from "@/lib/tournament-status";

export const dynamic = "force-dynamic";

export default async function JoinPage() {
  const [allTournaments, eventRows] = await Promise.all([
    listTournaments(),
    listEventsWithCounts(),
  ]);

  const liveCups = allTournaments.filter((t) => t.status === "live");
  const cupMatches = await Promise.all(
    liveCups.map(async (tournament) => ({
      tournament,
      matches: await getTournamentMatches(tournament.id),
    })),
  );
  const openCups = cupMatches
    .filter(({ tournament, matches }) => !tournamentIsComplete(matches, tournament.format))
    .map(({ tournament }) => tournament);

  const openEvents = eventRows.filter(
    (event) =>
      event.status === "live" &&
      !isPast(event.registrationClosesAt) &&
      (event.capacity === null || event.ticketCount < event.capacity),
  );

  const total = openCups.length + openEvents.length;

  if (total === 0) {
    return (
      <div className="mx-auto max-w-xl px-4 py-10">
        <SectionHeading title="Registration closed" eyebrow="Cups & events" />
        <Card className="p-8 text-center">
          <p className="font-semibold text-[var(--ink)]">
            No competitions are accepting players or guests right now.
          </p>
          <p className="mt-2 text-sm leading-relaxed text-[var(--ink-2)]">
            Completed cups stay online for results and photos, and finished events keep their
            gallery. When a cup or event is open, its signup link appears here.
          </p>
          <Link
            href="/tournaments"
            className="mt-6 inline-flex min-h-11 items-center font-semibold text-[var(--pitch)] hover:underline"
          >
            View cups →
          </Link>
        </Card>
        <p className="mt-6 text-center text-sm text-[var(--ink-3)]">
          Just looking?{" "}
          <Link
            href="/players"
            className="inline-flex min-h-11 items-center font-medium text-[var(--pitch)] hover:underline"
          >
            View players by cup
          </Link>
        </p>
      </div>
    );
  }

  // One open cup and nothing else can go straight to its form. Anything with a
  // choice to make gets the picker first — a blank form would otherwise post a
  // standalone player, which is not what "Join" means.
  const onlyCup = openCups.length === 1 && openEvents.length === 0 ? openCups[0] : null;

  return (
    <div className="mx-auto max-w-xl px-4 py-10">
      <SectionHeading
        title={onlyCup ? "Register to play" : "Register"}
        eyebrow="Cups & events"
      />

      {onlyCup ? (
        <p className="mb-6 text-sm text-[var(--ink-3)]">
          Registering for{" "}
          <span className="font-semibold text-[var(--ink-2)]">{onlyCup.name}</span> — a
          tournament. Change your entry afterwards by asking the organiser.
        </p>
      ) : (
        <Card className="mb-6 p-5">
          <p className="font-semibold text-[var(--ink)]">Choose what you&apos;re joining</p>
          <div className="mt-3 space-y-2">
            {openCups.map((tournament) => (
              <Link
                key={tournament.id}
                href={`/join/${tournament.slug}`}
                className="flex items-center justify-between gap-3 rounded-lg border border-[var(--rule-strong)] px-3 py-2.5 transition hover:border-[var(--pitch)]"
              >
                <span className="min-w-0">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--pitch)]">
                    Tournament
                  </span>
                  <span className="mt-0.5 block truncate text-sm font-medium text-[var(--ink)]">
                    {tournament.name}
                  </span>
                  {tournament.startDate ? (
                    <span className="mt-0.5 block text-xs text-[var(--ink-3)]">
                      {formatDate(tournament.startDate)}
                    </span>
                  ) : null}
                </span>
                <span className="shrink-0 text-xs font-semibold text-[var(--ink-3)]">
                  Join →
                </span>
              </Link>
            ))}

            {openEvents.map((event) => (
              <Link
                key={event.id}
                href={`/events/${event.slug}#register`}
                className="flex items-center justify-between gap-3 rounded-lg border border-[var(--rule-strong)] px-3 py-2.5 transition hover:border-[var(--pitch)]"
              >
                <span className="min-w-0">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--info)]">
                    Event
                  </span>
                  <span className="mt-0.5 block truncate text-sm font-medium text-[var(--ink)]">
                    {event.name}
                  </span>
                  <span className="mt-0.5 block text-xs text-[var(--ink-3)]">
                    {event.startsAt ? `${formatDate(event.startsAt)} · ` : ""}
                    from {formatNaira(event.price)}
                  </span>
                </span>
                <span className="shrink-0 text-xs font-semibold text-[var(--ink-3)]">
                  Register →
                </span>
              </Link>
            ))}
          </div>
        </Card>
      )}

      {onlyCup ? (
        <SignupForm action={signupPlayer} tournamentId={onlyCup.id} tournamentName={onlyCup.name} />
      ) : null}

      <p className="mt-6 text-center text-sm text-[var(--ink-3)]">
        Just looking?{" "}
        <Link
          href="/players"
          className="inline-flex min-h-11 items-center font-medium text-[var(--pitch)] hover:underline"
        >
          View players by cup
        </Link>
      </p>
    </div>
  );
}
