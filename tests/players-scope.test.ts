import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Players are per-tournament.
 *
 * There is no global Players entry point: the header is Home / Cups / Join /
 * Admin, and a roster is only ever read inside one cup's context — from the
 * tournament page's Squads section or the picker on `/players`.
 */
function source(path: string): string {
  return readFileSync(join(process.cwd(), path), "utf8");
}

describe("players scope", () => {
  it("keeps Players out of the global header and bottom dock", () => {
    const nav = source("components/SiteNav.tsx");
    expect(nav).not.toContain('href: "/players"');
    expect(nav).not.toContain('label: "Players"');
  });

  it("shows a cup picker before any roster", () => {
    const page = source("app/players/page.tsx");
    expect(page).toContain("if (!scope) {");
    expect(page).toContain("href={`/players?tournament=${tournament.id}`}");
  });

  it("always reads the roster scoped to one tournament", () => {
    const page = source("app/players/page.tsx");
    expect(page).toContain("await searchPlayers(query, scope)");
    expect(page).toContain("await getPublicPlayers(scope)");

    const queries = source("lib/db/queries.ts");
    expect(queries).toContain("export async function getPublicPlayers(tournamentId: string)");
    expect(queries).toContain("export async function searchPlayers(query: string, scope: string");
  });

  it("links into the scoped roster from the tournament Squads section", () => {
    expect(source("app/tournaments/[slug]/page.tsx")).toContain(
      "href={`/players?tournament=${tournament.id}`}",
    );
  });

  it("does not offer an all-competitions roster in the filter", () => {
    expect(source("components/PlayersFilters.tsx")).not.toContain("All competitions");
  });
});
