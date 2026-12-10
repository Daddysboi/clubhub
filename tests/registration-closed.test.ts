import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Registration must close with the tournament, not just reject at the form
 * action. A public button on a completed cup invites a submission the server
 * will refuse, so the entry points are checked here as well as the guard.
 */
function source(path: string): string {
  return readFileSync(join(process.cwd(), path), "utf8");
}

describe("completed tournament registration", () => {
  it("hides the home hero entry point once the featured cup is no longer live", () => {
    const home = source("app/page.tsx");
    expect(home).toMatch(
      /\{featuredLive \? \(\s*<Link href=\{`\/join\/\$\{featuredTournament\.slug\}`\}/,
    );
    expect(home).toMatch(/:\s*\(\s*<Button block variant="secondary" disabled>/);
    expect(home).toContain("Registration closed");
  });

  it("hides the tournament hub entry point once that cup is no longer live", () => {
    const hub = source("app/tournaments/[slug]/page.tsx");
    expect(hub).toContain('const registrationOpen = shownStatus === "live";');
    expect(hub).toContain("tournamentIsComplete(matchList, tournament.format)");
    expect(hub).toContain("Registration closed");
  });

  it("removes the direct join route for cups that are not live", () => {
    const route = source("app/join/[slug]/page.tsx");
    expect(route).toContain('tournament.status !== "live"');
    expect(route).toContain("notFound()");
  });

  it("keeps the server-side guard for reused form actions", () => {
    const actions = source("app/actions/players.ts");
    expect(actions).toContain('exists[0].status !== "live"');
    expect(actions).toContain("Registration for this tournament is closed.");
  });

  it("shows a closed state when no cup or event is accepting players", () => {
    const join = source("app/join/page.tsx");
    expect(join).toContain("No competitions are accepting players or guests right now.");
    expect(join).toContain("Registration closed");
  });

  it("derives the shown status from the fixtures on the home page and cups list", () => {
    expect(source("app/page.tsx")).toContain(
      "tournamentIsComplete(matchList, featuredTournament.format)",
    );
    expect(source("app/tournaments/page.tsx")).toContain(
      "effectiveTournamentStatus(tournament, matches)",
    );
  });

  it("names the champion from a decided final when the score is saved", () => {
    const admin = source("app/actions/admin.ts");
    expect(admin).toContain("finalWinnerId(matchList)");
    expect(admin).toContain("Score saved — the final fixture is in, so the cup is completed.");
  });
});
