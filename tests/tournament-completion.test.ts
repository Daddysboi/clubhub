import { describe, expect, it } from "vitest";
import {
  effectiveTournamentStatus,
  finalWinnerId,
  tournamentIsComplete,
} from "@/lib/tournament-status";

const finished = (stage = "group") => ({ stage, status: "finished" });
const scheduled = (stage = "group") => ({ stage, status: "scheduled" });

describe("tournament completion", () => {
  it("stays open while a cup has no fixtures", () => {
    expect(tournamentIsComplete([], "league")).toBe(false);
    expect(tournamentIsComplete([], "tri_series")).toBe(false);
  });

  it("closes a league only when every fixture is finished", () => {
    expect(tournamentIsComplete([finished(), finished()], "league")).toBe(true);
    expect(tournamentIsComplete([finished(), scheduled()], "league")).toBe(false);
  });

  it("waits for the final in a tri-series, even after the group ends", () => {
    expect(tournamentIsComplete([finished(), finished()], "tri_series")).toBe(false);
    expect(tournamentIsComplete([finished(), finished(), scheduled("final")], "tri_series")).toBe(
      false,
    );
    expect(tournamentIsComplete([finished(), finished(), finished("final")], "tri_series")).toBe(
      true,
    );
  });

  it("does not call a knockout complete before its final exists", () => {
    expect(tournamentIsComplete([finished("semi")], "knockout")).toBe(false);
    expect(tournamentIsComplete([finished("final")], "knockout")).toBe(true);
  });
});

describe("effective tournament status", () => {
  const finalMatch = {
    stage: "final",
    status: "finished",
    homeTeamId: "home-id",
    awayTeamId: "away-id",
    homeScore: 1,
    awayScore: 2,
  };
  const decidedFinal = [finished(), finalMatch];

  it("shows a cup with a played final as done, even if stored as live", () => {
    expect(effectiveTournamentStatus({ status: "live", format: "tri_series" }, decidedFinal)).toBe(
      "done",
    );
    expect(
      effectiveTournamentStatus({ status: "live", format: "tri_series" }, [scheduled("final")]),
    ).toBe("live");
  });

  it("names the final winner from the score, but not from a draw", () => {
    expect(finalWinnerId([finalMatch])).toBe("away-id");
    expect(finalWinnerId([{ ...finalMatch, homeScore: 2, awayScore: 2 }])).toBeNull();
    expect(finalWinnerId([{ ...finalMatch, status: "scheduled" }])).toBeNull();
  });
});
