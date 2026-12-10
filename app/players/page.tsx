import Link from "next/link";
import { getPublicPlayers, listTournaments, searchPlayers } from "@/lib/db/queries";
import { Card, EmptyState, SectionHeading, Stamp } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { PlayerRow } from "@/components/PlayerRow";
import { PlayersFilters } from "@/components/PlayersFilters";
import { statusLabel, statusTone } from "@/lib/tones";

export const dynamic = "force-dynamic";

/**
 * Players belong to a tournament, so the roster is only ever read inside one
 * cup's context. With no `?tournament=` the page is a picker: choose a cup,
 * then its squad players (and search) are scoped to that cup alone.
 */
export default async function PlayersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const query = typeof params.q === "string" ? params.q.trim() : "";
  const scope = typeof params.tournament === "string" && params.tournament ? params.tournament : undefined;

  const tournaments = (await listTournaments()).filter((t) => t.status !== "draft");

  if (!scope) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-10">
        <SectionHeading title="Players" eyebrow="Choose a cup" />
        {tournaments.length === 0 ? (
          <EmptyState
            title="No cups published yet"
            hint="Players are listed per tournament. Once the organiser publishes a cup, its players appear here."
            action={
              <Link href="/tournaments" className="block w-full sm:w-auto sm:inline-block">
                <Button block>View cups</Button>
              </Link>
            }
          />
        ) : (
          <Card className="overflow-hidden">
            <ul className="divide-y divide-[var(--rule)]">
              {tournaments.map((tournament) => (
                <li key={tournament.id}>
                  <Link
                    href={`/players?tournament=${tournament.id}`}
                    className="group flex items-center gap-3 px-4 py-3.5 transition hover:bg-white/[0.04] sm:px-5"
                  >
                    <Stamp tone={statusTone(tournament.status)}>
                      {statusLabel(tournament.status)}
                    </Stamp>
                    <span className="min-w-0 flex-1 truncate font-bold text-[var(--ink)] transition group-hover:text-[var(--pitch)]">
                      {tournament.name}
                    </span>
                    <span aria-hidden className="shrink-0 text-[var(--ink-3)]">
                      →
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>
    );
  }

  const tournament = tournaments.find((t) => t.id === scope);

  if (!tournament) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-10">
        <SectionHeading title="Players" eyebrow="Competition not found" />
        <EmptyState
          title="That cup has no players page"
          hint="Players are listed per tournament. Pick a cup to see its squad."
          action={
            <Link href="/players" className="block w-full sm:w-auto sm:inline-block">
              <Button block>Choose a cup</Button>
            </Link>
          }
        />
      </div>
    );
  }

  // Scope is applied in SQL before the LIMIT, so a filtered search cannot miss
  // matching players simply because unrelated rows filled the first page.
  const players = query ? await searchPlayers(query, scope) : await getPublicPlayers(scope);

  return (
    <div className="mx-auto max-w-4xl px-4 py-10">
      <SectionHeading
        title="Players"
        eyebrow={`${players.length} registered · ${tournament.name}`}
      />

      <PlayersFilters
        tournaments={tournaments.map((t) => ({ id: t.id, name: t.name }))}
        query={query}
        scope={scope}
      />

      <Card className="overflow-hidden">
        {players.length === 0 ? (
          <EmptyState
            title={query ? "No players match that search" : "No squad players yet"}
            hint={
              query
                ? "Try a different name."
                : "This competition has no squad players yet. Players appear here once an organiser adds them to a squad."
            }
            action={
              <Link href={`/tournaments/${tournament.slug}`} className="block w-full sm:w-auto sm:inline-block">
                <Button block>Back to the cup</Button>
              </Link>
            }
          />
        ) : (
          players.map((p) => <PlayerRow key={`${p.id}-${p.teamId ?? "none"}`} player={p} />)
        )}
      </Card>
    </div>
  );
}
