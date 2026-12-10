import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Home listing contract.
 *
 * The landing page is the club's index: one compact row per cup and event, a
 * featured row pinned first, and everything else in date order. Asserted at the
 * source level because the page is a server component that needs a live
 * database to render.
 */
function source(path: string): string {
  return readFileSync(join(process.cwd(), path), "utf8");
}

describe("home cup and event listing", () => {
  const home = source("app/page.tsx");
  const schedule = source("components/HomeSchedule.tsx");

  it("lists both cups and events through one schedule, below the hero", () => {
    expect(home).toContain("tournaments={displayTournaments}");
    expect(home).toContain("events={visibleEvents}");
    expect(home).toContain("summaries={scheduleSummaries}");
    expect(home).toMatch(/<\/section>\s*<HomeSchedule\s+tournaments=/);
  });

  it("no longer splits the archive into separate card grids", () => {
    expect(home).not.toContain('title="Cups"');
    expect(home).not.toContain('title="Events"');
  });

  it("pins the featured row first, then sorts by date", () => {
    expect(schedule).toContain("if (a.featured !== b.featured) return a.featured ? -1 : 1;");
    expect(schedule).toContain("aRank === 2 ? bTime - aTime : aTime - bTime");
  });

  it("keeps every row clickable with its own date, type and price", () => {
    expect(schedule).toContain("href={row.href}");
    expect(schedule).toContain("formatDateBadge(row.date)");
    expect(schedule).toContain("from ${formatNaira(event.price)}");
    expect(schedule).toContain("href: `/tournaments/${tournament.slug}`");
    expect(schedule).toContain("href: `/events/${event.slug}`");
  });

  it("renders a compact date block from the shared formatter", () => {
    expect(source("lib/format.ts")).toContain("export function formatDateBadge(");
  });

  it("uses a party image for a featured event, never the tournament pitch photo", () => {
    expect(home).toContain('? (eventPhotos[0]?.url ?? "/event-hero-1920.jpg")');
    expect(home).toContain(': "/steptodown.com830993.jpg";');
  });

  it("teases each card with a description glimpse, data tiles, champion/table and photos", () => {
    expect(schedule).toContain("summary: snippet(tournament.description)");
    expect(schedule).toContain("summary: snippet(event.description)");
    expect(schedule).toContain("line-clamp-3");
    expect(schedule).toContain("summary?.championName");
    expect(schedule).toContain("summary?.table");
    expect(schedule).toContain("summary?.tiles");
    expect(schedule).toContain("photos.slice(1, 4)");
    expect(home).toContain("memories.slice(0, 4).map((m) => m.url)");
    expect(home).toContain("photos.slice(0, 4).map((p) => p.url)");
    expect(home).toContain("getPlayersForTournament(tournament.id)");
    expect(home).toContain("finalWinnerId(matches)");
    expect(home).toContain(".slice(0, 3)");
  });
});
