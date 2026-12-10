import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Join-page contract.
 *
 * "Join" must never post a form before the visitor knows which cup or event
 * they are entering. With more than one option it shows a picker; only a
 * single open cup can skip straight to its form. Events route to their own
 * registration section.
 */
function source(path: string): string {
  return readFileSync(join(process.cwd(), path), "utf8");
}

describe("join hub", () => {
  const join = source("app/join/page.tsx");

  it("lists open cups and open events", () => {
    expect(join).toContain("listEventsWithCounts()");
    expect(join).toContain("event.status === \"live\"");
    expect(join).toContain("!isPast(event.registrationClosesAt)");
    expect(join).toContain("href={`/join/${tournament.slug}`}");
    expect(join).toContain("href={`/events/${event.slug}#register`}");
  });

  it("only renders the signup form when a single cup is the whole choice", () => {
    expect(join).toContain(
      "const onlyCup = openCups.length === 1 && openEvents.length === 0 ? openCups[0] : null;",
    );
    expect(join).toContain("{onlyCup ? (");
    expect(join).toContain('tournamentId={onlyCup.id}');
  });

  it("hides cups whose final has already been played", () => {
    expect(join).toContain("!tournamentIsComplete(matches, tournament.format)");
  });

  it("gives the event registration section a stable anchor", () => {
    expect(source("app/events/[slug]/page.tsx")).toContain(
      'id="register" className="scroll-mt-24"',
    );
  });
});
