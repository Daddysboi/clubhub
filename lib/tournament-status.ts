import { FORMATS, type FormatId } from "./stages";

type MatchShape = { stage: string; status: string };

type ScoredMatchShape = MatchShape & {
  homeTeamId: string;
  awayTeamId: string;
  homeScore: number | null;
  awayScore: number | null;
};

/**
 * The status the public should see. The stored row can lag behind the
 * fixtures — a cup whose final has been played is finished even if nobody
 * flipped the status yet — so listings derive "done" from the matches.
 */
export function effectiveTournamentStatus(
  tournament: { status: string; format?: string | null },
  matches: readonly MatchShape[],
): string {
  if (tournament.status === "live" && tournamentIsComplete(matches, tournament.format)) {
    return "done";
  }
  return tournament.status;
}

/**
 * Winner of a finished final, when the score decided it. A drawn final goes
 * to penalties the score alone cannot see, so that stays for the organiser
 * to declare via `setWinner`.
 */
export function finalWinnerId(matches: readonly ScoredMatchShape[]): string | null {
  const final = matches.find((match) => match.stage === "final" && match.status === "finished");
  if (!final || final.homeScore === null || final.awayScore === null) return null;
  if (final.homeScore > final.awayScore) return final.homeTeamId;
  if (final.awayScore > final.homeScore) return final.awayTeamId;
  return null;
}

/**
 * Has a cup played its last match?
 *
 * Registration and the public status badge both need this answer, and a
 * finished final is the clearest signal a cup is over. Rules:
 *
 *   - No fixtures yet: still open, so a freshly published cup can sign players.
 *   - A final exists: the cup is complete once that final is finished.
 *   - Formats with a knockout stage but no final yet: not complete, because
 *     the deciding fixture has not been created.
 *   - Plain league: complete only when every fixture is finished.
 */
export function tournamentIsComplete(
  matches: readonly MatchShape[],
  format: string | null | undefined,
): boolean {
  if (matches.length === 0) return false;

  const final = matches.find((match) => match.stage === "final");
  if (final) return final.status === "finished";

  const hasKnockout = FORMATS[(format ?? "league") as FormatId]?.hasKnockout ?? false;
  if (hasKnockout) return false;

  return matches.every((match) => match.status === "finished");
}
