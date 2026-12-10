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
    expect(home).toContain(
      "<HomeSchedule tournaments={displayTournaments} events={visibleEvents} />",
    );
    expect(home).toMatch(/<\/section>\s*<HomeSchedule tournaments=/);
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
});
