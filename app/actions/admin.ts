"use server";

import { revalidatePath, refresh as refreshCurrentRoute } from "next/cache";
import { and, eq, inArray, notInArray, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/db/auth";
import { findDuplicatePlayer, getTournamentById, getTournamentTeams } from "@/lib/db/queries";
import { communityEvents, matchEvents, matches, players, teamPlayers, teams, tournaments } from "@/lib/db/schema";
import { isUuid } from "@/lib/format";
import { computeStandings, roundRobinPairings } from "@/lib/standings";
import { formatLabel } from "@/lib/stages";
import { finalWinnerId, tournamentIsComplete } from "@/lib/tournament-status";
import {
  assignSchema,
  roleSchema,
  classifyDuplicate,
  firstError,
  matchSchema,
  optionalImageUrl,
  playerEditSchema,
  scoreSchema,
  teamSchema,
  tournamentSchema,
} from "@/lib/validation";
import type { ActionState } from "./players";

function refresh(tournamentId?: string | null) {
  // refresh() refetches the current route's RSC payload, so a mutation shows its
  // own write immediately instead of rendering the previous one.
  refreshCurrentRoute();
  revalidatePath("/");
  revalidatePath("/admin");
  revalidatePath("/players");
  // Public tournament and join routes are keyed by slug, so invalidate the whole
  // segment rather than guessing a slug from the tournament id.
  revalidatePath("/tournaments", "layout");
  revalidatePath("/join", "layout");
  if (tournamentId) {
    // The organiser panel is keyed by id, not slug, so /admin alone does not
    // cover it — without this the panel keeps rendering the deleted row.
    revalidatePath(`/admin/tournaments/${tournamentId}`);
  }
}

/** Every player registered to a tournament, assigned or not. */
async function allPlayerIdsFor(tournamentId: string): Promise<string[]> {
  const rows = await db
    .select({ id: players.id })
    .from(players)
    .where(eq(players.tournamentId, tournamentId));
  return rows.map((r) => r.id);
}

type SavedTournament = {
  name: string;
  slug: string;
  description: string | null;
  clubName: string | null;
  venue: string | null;
  startDate: string | null;
  format: string;
  status: string;
};

/**
 * Confirmation that reports what was actually stored, not just that a write
 * happened.
 *
 * Optional fields are listed only when empty and worth flagging, so the common
 * case stays a one-line confirmation while an organiser who expected a club
 * name to stick can see at a glance that it did not.
 */
function savedMessage(t: SavedTournament | undefined): string {
  if (!t) return "Tournament updated";
  const missing: string[] = [];
  if (!t.clubName) missing.push("club name");
  if (!t.startDate) missing.push("start date");
  if (!t.venue) missing.push("venue");
  if (!t.description) missing.push("description");

  const saved = `Saved. /${t.slug} · ${formatLabel(t.format)} · ${t.status}`;
  return missing.length === 0
    ? `${saved} — name, club, date, venue and description all stored.`
    : `${saved} — not stored: ${missing.join(", ")}.`;
}

// ---------------- tournaments ----------------

export async function saveTournament(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAdmin();
  const parsed = tournamentSchema.safeParse({
    name: String(formData.get("name") ?? ""),
    slug: String(formData.get("slug") ?? ""),
    description: String(formData.get("description") ?? ""),
    clubName: String(formData.get("clubName") ?? ""),
    venue: String(formData.get("venue") ?? ""),
    startDate: String(formData.get("startDate") ?? ""),
    format: String(formData.get("format") ?? "league"),
    status: String(formData.get("status") ?? "draft"),
  });
  if (!parsed.success) {
    return {
      ok: false,
      message: firstError(parsed.error.flatten().fieldErrors),
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }
  const data = parsed.data;
  const id = String(formData.get("tournamentId") ?? "");
  if (id && !isUuid(id)) return { ok: false, message: "Invalid tournament" };
  if (id) {
    const existing = await getTournamentById(id);
    if (!existing) return { ok: false, message: "Tournament not found" };
  }

  const clash = await db
    .select({ id: tournaments.id })
    .from(tournaments)
    .where(and(sql`lower(${tournaments.slug}) = ${data.slug.toLowerCase()}`));
  if (clash[0] && clash[0].id !== id) {
    return { ok: false, message: "That URL slug is already used." };
  }

  const featured = formData.get("featured") === "on" || formData.get("featured") === "true";
  if (featured) {
    // The home banner belongs to one item, whichever table it lives in.
    await db.update(tournaments).set({ featured: false }).where(eq(tournaments.featured, true));
    await db.update(communityEvents).set({ featured: false }).where(eq(communityEvents.featured, true));
  }

  const values = {
    name: data.name,
    slug: data.slug.toLowerCase(),
    description: data.description || null,
    clubName: data.clubName || null,
    venue: data.venue || null,
    startDate: data.startDate || null,
    format: data.format,
    status: data.status,
    featured,
    // A trophy banner must not survive a cup being reopened.
    ...(data.status === "done" ? {} : { winnerTeamId: null }),
  };

  if (id) {
    await db.update(tournaments).set(values).where(eq(tournaments.id, id));
    refresh(id);

    // Read the row back and name what was stored. A plain "Tournament updated"
    // hides a field that silently failed to persist, which is how an organiser
    // ends up staring at an empty Club name with no idea why.
    const saved = await db
      .select({
        name: tournaments.name,
        slug: tournaments.slug,
        description: tournaments.description,
        clubName: tournaments.clubName,
        venue: tournaments.venue,
        startDate: tournaments.startDate,
        format: tournaments.format,
        status: tournaments.status,
      })
      .from(tournaments)
      .where(eq(tournaments.id, id))
      .limit(1);

    return { ok: true, message: savedMessage(saved[0]) };
  }

  await db.insert(tournaments).values(values);
  refresh();
  return { ok: true, message: `Created "${data.name}". Add your teams next.` };
}

/**
 * Declaring a champion forces status to done. Reversing that has to clear the
 * winner too, otherwise the trophy banner would still show on a tournament
 * that is back open for signups.
 */
export async function setWinner(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const tournamentId = String(formData.get("tournamentId") ?? "");
  const teamId = String(formData.get("teamId") ?? "");
  if (!isUuid(tournamentId)) return { ok: false, message: "Invalid tournament" };
  if (teamId && !isUuid(teamId)) return { ok: false, message: "Invalid team" };
  const tournament = await getTournamentById(tournamentId);
  if (!tournament) return { ok: false, message: "Tournament not found" };

  if (!teamId) {
    await db
      .update(tournaments)
      .set({ winnerTeamId: null, status: tournament.status === "done" ? "live" : tournament.status })
      .where(eq(tournaments.id, tournamentId));
    refresh(tournamentId);
    return { ok: true, message: "Champion cleared" };
  }

  const team = await db.select().from(teams).where(eq(teams.id, teamId)).limit(1);
  if (!team[0] || team[0].tournamentId !== tournamentId) {
    return { ok: false, message: "That team is not in this tournament" };
  }

  await db
    .update(tournaments)
    .set({ winnerTeamId: teamId, status: "done" })
    .where(eq(tournaments.id, tournamentId));

  refresh(tournamentId);
  return { ok: true, message: `${team[0].name} is the champion!` };
}

/**
 * Deletes a tournament and everything scoped to it.
 *
 * The cleanup is done by the schema's ON DELETE rules rather than by hand here,
 * which keeps it in one place and impossible to get partially wrong:
 *   teams, matches, team_players, match_events -> CASCADE
 *   players.tournament_id                      -> SET NULL (released, not destroyed)
 * A player is a person, not competition data, so deleting a tournament must not
 * delete people; they reappear on /players as standalone entries. scripts/
 * test-delete-cascade.ts asserts each of these rules against a real database.
 */
export async function deleteTournament(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAdmin();
  const id = String(formData.get("tournamentId") ?? "");
  if (!isUuid(id)) return { ok: false, message: "Invalid tournament" };

  // Guard against deleting something that is not there, so a double submit or a
  // stale page reports honestly instead of claiming success.
  const existing = await db
    .select({ id: tournaments.id })
    .from(tournaments)
    .where(eq(tournaments.id, id));
  if (!existing[0]) {
    refresh();
    return { ok: false, message: "That tournament no longer exists." };
  }

  await db.delete(tournaments).where(eq(tournaments.id, id));
  // The organiser panel is keyed by id, so it needs its own invalidation or the
  // deleted tournament keeps rendering after the list drops it.
  refresh(id);
  return { ok: true, message: "Tournament deleted" };
}

// ---------------- teams ----------------

export async function saveTeam(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const parsed = teamSchema.safeParse({
    tournamentId: String(formData.get("tournamentId") ?? ""),
    name: String(formData.get("name") ?? ""),
    shortName: String(formData.get("shortName") ?? ""),
    color: String(formData.get("primaryColor") ?? formData.get("color") ?? "#16a34a"),
    primaryColor: String(formData.get("primaryColor") ?? "#16a34a"),
    secondaryColor: String(formData.get("secondaryColor") ?? "#0f172a"),
    logoUrl: String(formData.get("logoUrl") ?? ""),
  });
  if (!parsed.success) {
    return {
      ok: false,
      message: firstError(parsed.error.flatten().fieldErrors),
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }
  const data = parsed.data;
  const teamId = String(formData.get("teamId") ?? "");
  if (teamId && !isUuid(teamId)) return { ok: false, message: "Invalid team" };

  const primary = data.primaryColor || data.color || "#16a34a";
  const values = {
    tournamentId: data.tournamentId,
    name: data.name,
    shortName: data.shortName || null,
    // `color` is a legacy alias; keep it in sync so older reads stay correct.
    color: primary,
    primaryColor: primary,
    secondaryColor: data.secondaryColor || "#0f172a",
    logoUrl: data.logoUrl || null,
  };

  if (!(await getTournamentById(data.tournamentId))) {
    return { ok: false, message: "Tournament not found" };
  }

  // A squad belongs to one cup for its whole life. Moving it by editing a
  // hidden field would strand its fixtures, memberships and events.
  const existing = teamId
    ? (
        await db
          .select({ tournamentId: teams.tournamentId })
          .from(teams)
          .where(eq(teams.id, teamId))
          .limit(1)
      )[0]
    : undefined;
  if (teamId && (!existing || existing.tournamentId !== data.tournamentId)) {
    return { ok: false, message: "Team not found in this tournament" };
  }

  // Two squads with the same name make the fixture dropdowns ambiguous, so
  // names are unique per tournament. Compared case-insensitively.
  const siblings = await db
    .select({ id: teams.id, name: teams.name })
    .from(teams)
    .where(eq(teams.tournamentId, data.tournamentId));

  const clash = siblings.find(
    (t) => t.id !== teamId && t.name.trim().toLowerCase() === data.name.trim().toLowerCase(),
  );
  if (clash) {
    return { ok: false, message: `“${data.name}” already exists in this tournament.` };
  }

  if (teamId) {
    await db.update(teams).set(values).where(eq(teams.id, teamId));
  } else {
    // Squads are numbered in creation order, so the next one is count + 1.
    await db.insert(teams).values({ ...values, seed: siblings.length + 1 });
  }
  refresh(data.tournamentId);
  return { ok: true, message: teamId ? "Team updated" : `${data.name} added` };
}

/**
 * Promotes one of the team's own players to captain or manager. Passing an
 * empty value clears that role.
 */
export async function setTeamRole(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAdmin();
  const parsed = roleSchema.safeParse({
    teamId: String(formData.get("teamId") ?? ""),
    role: String(formData.get("role") ?? "captain"),
    playerId: String(formData.get("playerId") ?? ""),
  });
  if (!parsed.success) {
    return { ok: false, message: firstError(parsed.error.flatten().fieldErrors) };
  }

  const { teamId, role } = parsed.data;
  const playerId = parsed.data.playerId || null;
  const label = role === "manager" ? "Manager" : "Captain";

  const teamRows = await db
    .select({ tournamentId: teams.tournamentId, name: teams.name })
    .from(teams)
    .where(eq(teams.id, teamId))
    .limit(1);
  const team = teamRows[0];
  if (!team) return { ok: false, message: "Team not found" };

  if (playerId) {
    // Captain and manager must belong to this team, otherwise the crest and
    // the squad list would disagree.
    const member = await db
      .select({ id: teamPlayers.playerId, fullName: players.fullName })
      .from(teamPlayers)
      .innerJoin(players, eq(players.id, teamPlayers.playerId))
      .where(and(eq(teamPlayers.teamId, teamId), eq(teamPlayers.playerId, playerId)))
      .limit(1);
    if (!member[0]) {
      return { ok: false, message: "That player is not in this squad" };
    }
  }

  await db
    .update(teams)
    .set(role === "manager" ? { managerPlayerId: playerId } : { captainPlayerId: playerId })
    .where(eq(teams.id, teamId));
  refresh(team.tournamentId);

  return {
    ok: true,
    message: playerId ? `${label} saved` : `${label} cleared`,
    // Returned so the select can show exactly what was written. The `team` prop
    // can still arrive in an older version after a revalidation, which used to
    // snap the picker back to the previous value straight after a save.
    playerId: playerId ?? "",
  };
}

export async function deleteTeam(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const teamId = String(formData.get("teamId") ?? "");
  if (!isUuid(teamId)) return { ok: false, message: "Invalid team" };
  const t = await db.select().from(teams).where(eq(teams.id, teamId)).limit(1);
  if (!t[0]) return { ok: false, message: "Team not found" };
  await db.transaction(async (tx) => {
    // A deleted champion must not leave a dangling trophy banner.
    await tx
      .update(tournaments)
      .set({ winnerTeamId: null })
      .where(eq(tournaments.winnerTeamId, teamId));
    await tx.delete(teams).where(eq(teams.id, teamId));
  });
  refresh(t[0].tournamentId);
  return { ok: true, message: "Team removed" };
}

export async function setTeamLogo(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const teamId = String(formData.get("teamId") ?? "");
  const logoUrl = String(formData.get("logoUrl") ?? "");
  if (!isUuid(teamId)) return { ok: false, message: "Invalid team" };
  if (!optionalImageUrl.safeParse(logoUrl).success) {
    return { ok: false, message: "Use an image URL from this site's storage" };
  }
  const t = await db
    .select({ tournamentId: teams.tournamentId })
    .from(teams)
    .where(eq(teams.id, teamId))
    .limit(1);
  if (!t[0]) return { ok: false, message: "Team not found" };
  await db.update(teams).set({ logoUrl: logoUrl || null }).where(eq(teams.id, teamId));
  refresh(t[0].tournamentId);
  return { ok: true, message: "Logo updated" };
}

// ---------------- player assignment ----------------

export async function editPlayer(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const parsed = playerEditSchema.safeParse({
    playerId: String(formData.get("playerId") ?? ""),
    fullName: String(formData.get("fullName") ?? ""),
    nickname: String(formData.get("nickname") ?? ""),
    phone: String(formData.get("phone") ?? ""),
    position: String(formData.get("position") ?? ""),
    tournamentId: String(formData.get("tournamentId") ?? ""),
  });
  if (!parsed.success) {
    return {
      ok: false,
      message: firstError(parsed.error.flatten().fieldErrors),
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }
  const data = parsed.data;
  const tournamentId = data.tournamentId || null;

  const existing = await db
    .select({ tournamentId: players.tournamentId })
    .from(players)
    .where(eq(players.id, data.playerId))
    .limit(1);
  if (!existing[0]) return { ok: false, message: "Player not found" };
  if (tournamentId && !(await getTournamentById(tournamentId))) {
    return { ok: false, message: "Tournament not found" };
  }

  const duplicate = await findDuplicatePlayer({
    fullName: data.fullName,
    nickname: data.nickname || null,
    tournamentId,
    excludeId: data.playerId,
  });
  if (duplicate) {
    const verdict = classifyDuplicate({
      fullName: data.fullName,
      nickname: data.nickname,
      existing: duplicate,
    });
    if (verdict.kind === "nickname-taken") {
      return { ok: false, message: `The nickname "${verdict.nickname}" is already taken.` };
    }
    if (verdict.kind === "name-taken") {
      return {
        ok: false,
        message: `"${verdict.name}" is already used by another player. Give this one a nickname so they can be told apart.`,
      };
    }
  }

  await db.transaction(async (tx) => {
    if (existing[0].tournamentId !== tournamentId) {
      // Moving a person to another cup must not leave them in an old squad or
      // holding an old captain/manager badge.
      await tx
        .update(teams)
        .set({ captainPlayerId: null })
        .where(eq(teams.captainPlayerId, data.playerId));
      await tx
        .update(teams)
        .set({ managerPlayerId: null })
        .where(eq(teams.managerPlayerId, data.playerId));
      await tx.delete(teamPlayers).where(eq(teamPlayers.playerId, data.playerId));
    }

    await tx
      .update(players)
      .set({
        fullName: data.fullName,
        nickname: data.nickname || null,
        phone: data.phone || null,
        position: data.position,
        tournamentId,
      })
      .where(eq(players.id, data.playerId));
  });

  refresh(existing[0].tournamentId);
  refresh(tournamentId);
  return { ok: true, message: "Player updated" };
}

export async function assignPlayer(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const parsed = assignSchema.safeParse({
    playerId: String(formData.get("playerId") ?? ""),
    teamId: String(formData.get("teamId") ?? ""),
  });
  if (!parsed.success) return { ok: false, message: "Invalid assignment" };

  const { playerId, teamId } = parsed.data;

  const player = await db.select().from(players).where(eq(players.id, playerId)).limit(1);
  if (!player[0]) return { ok: false, message: "Player not found" };

  // Resolve the target team *before* touching membership. Deleting first and
  // validating after would silently unassign the player whenever the guard
  // below rejected the request.
  const target = teamId
    ? (await db.select().from(teams).where(eq(teams.id, teamId)).limit(1))[0]
    : undefined;

  if (teamId) {
    if (!target) return { ok: false, message: "Team not found" };
    if (target.tournamentId !== player[0].tournamentId) {
      return { ok: false, message: "Player and team belong to different tournaments." };
    }
  }

  // A player sits in exactly one team at a time, so a transfer is
  // remove-then-insert. Clear any captain/manager badge from the old side in
  // the same transaction, otherwise the role points at a player who is no
  // longer in that squad.
  await db.transaction(async (tx) => {
    await tx
      .update(teams)
      .set({ captainPlayerId: null })
      .where(eq(teams.captainPlayerId, playerId));
    await tx
      .update(teams)
      .set({ managerPlayerId: null })
      .where(eq(teams.managerPlayerId, playerId));
    await tx.delete(teamPlayers).where(eq(teamPlayers.playerId, playerId));
    if (target) await tx.insert(teamPlayers).values({ teamId: target.id, playerId });
  });

  refresh(player[0].tournamentId);
  return {
    ok: true,
    message: target
      ? `${player[0].fullName} → ${target.name}`
      : `${player[0].fullName} unassigned`,
  };
}

export async function randomizeTeams(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAdmin();
  const tournamentId = String(formData.get("tournamentId") ?? "");
  if (!isUuid(tournamentId)) return { ok: false, message: "Invalid tournament" };
  if (!(await getTournamentById(tournamentId))) {
    return { ok: false, message: "Tournament not found" };
  }

  const teamList = await getTournamentTeams(tournamentId);
  if (teamList.length < 2) return { ok: false, message: "Create at least two teams first." };

  const ids = await allPlayerIdsFor(tournamentId);
  if (ids.length === 0) return { ok: false, message: "No players registered yet." };

  // Fisher-Yates, so the shuffle is uniform rather than sort-random.
  const shuffled = [...ids];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }

  // Balanced allocation: round-robin across teams so squads stay even.
  const rows = shuffled.map((playerId, i) => ({
    teamId: teamList[i % teamList.length].id,
    playerId,
  }));

  // Clear assignments and role badges in this tournament in one transaction.
  // A shuffled squad must not keep a captain or manager from the old lineup.
  const teamIds = teamList.map((t) => t.id);
  await db.transaction(async (tx) => {
    await tx
      .update(teams)
      .set({ captainPlayerId: null, managerPlayerId: null })
      .where(inArray(teams.id, teamIds));
    await tx.delete(teamPlayers).where(inArray(teamPlayers.teamId, teamIds));
    await tx.insert(teamPlayers).values(rows);
  });

  refresh(tournamentId);
  return { ok: true, message: `Assigned ${rows.length} players across ${teamList.length} teams` };
}

// ---------------- fixtures & scores ----------------

export async function saveMatch(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const parsed = matchSchema.safeParse({
    tournamentId: String(formData.get("tournamentId") ?? ""),
    homeTeamId: String(formData.get("homeTeamId") ?? ""),
    awayTeamId: String(formData.get("awayTeamId") ?? ""),
    round: String(formData.get("round") ?? "1"),
    stage: String(formData.get("stage") ?? "group"),
    scheduledAt: String(formData.get("scheduledAt") ?? ""),
    venue: String(formData.get("venue") ?? ""),
    notes: String(formData.get("notes") ?? ""),
  });
  if (!parsed.success) {
    return {
      ok: false,
      message: firstError(parsed.error.flatten().fieldErrors),
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }
  const data = parsed.data;
  const matchId = String(formData.get("matchId") ?? "");
  if (matchId && !isUuid(matchId)) return { ok: false, message: "Invalid fixture" };
  if (!(await getTournamentById(data.tournamentId))) {
    return { ok: false, message: "Tournament not found" };
  }

  const existing = matchId
    ? (
        await db
          .select({ tournamentId: matches.tournamentId })
          .from(matches)
          .where(eq(matches.id, matchId))
          .limit(1)
      )[0]
    : undefined;
  if (matchId && !existing) return { ok: false, message: "Fixture not found" };
  if (existing && existing.tournamentId !== data.tournamentId) {
    return { ok: false, message: "A fixture cannot move between tournaments." };
  }

  // Both sides must belong to this tournament. Without this a hand-crafted
  // request could file a fixture between squads from two different
  // competitions, which then renders as an unresolvable standing.
  const sides = await db
    .select({ id: teams.id, tournamentId: teams.tournamentId })
    .from(teams)
    .where(inArray(teams.id, [data.homeTeamId, data.awayTeamId]));
  const foreign = sides.filter((t) => t.tournamentId !== data.tournamentId);
  if (sides.length !== 2 || foreign.length > 0) {
    return { ok: false, message: "Both teams must belong to this tournament." };
  }

  const values = {
    tournamentId: data.tournamentId,
    homeTeamId: data.homeTeamId,
    awayTeamId: data.awayTeamId,
    round: data.round,
    stage: data.stage,
    scheduledAt: data.scheduledAt ? new Date(data.scheduledAt) : null,
    venue: data.venue || null,
    notes: data.notes || null,
  };

  if (matchId) {
    await db.transaction(async (tx) => {
      await tx.update(matches).set(values).where(eq(matches.id, matchId));
      // If either side was swapped, an event credited to the removed team no
      // longer belongs to this fixture. Keep the event but drop the stale team
      // so it cannot pollute that team's record.
      await tx
        .update(matchEvents)
        .set({ teamId: null })
        .where(
          and(
            eq(matchEvents.matchId, matchId),
            notInArray(matchEvents.teamId, [data.homeTeamId, data.awayTeamId]),
          ),
        );
    });
  } else {
    await db.insert(matches).values(values);
  }

  refresh(data.tournamentId);
  return { ok: true, message: matchId ? "Fixture updated" : "Fixture created" };
}

export async function generateFixtures(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAdmin();
  const tournamentId = String(formData.get("tournamentId") ?? "");
  if (!isUuid(tournamentId)) return { ok: false, message: "Invalid tournament" };
  const tournament = await getTournamentById(tournamentId);
  if (!tournament) return { ok: false, message: "Tournament not found" };

  const teamList = await getTournamentTeams(tournamentId);
  if (teamList.length < 2) return { ok: false, message: "Create at least two teams first." };

  const existing = await db
    .select({ id: matches.id })
    .from(matches)
    .where(eq(matches.tournamentId, tournamentId));
  if (existing.length > 0) {
    return { ok: false, message: "Fixtures already exist. Delete them first to regenerate." };
  }

  const format = tournament.format ?? "league";

  // A knockout bracket needs seeding choices a round-robin generator cannot
  // guess. Two teams is unambiguous, so that one case is generated as a final.
  if (format === "knockout" && teamList.length > 2) {
    return {
      ok: false,
      message: "Add knockout ties manually — use “Add a fixture” and pick a stage.",
    };
  }

  const teamIds = teamList.map((t) => t.id);
  const values =
    format === "knockout"
      ? [
          {
            tournamentId,
            stage: "final",
            round: 1,
            homeTeamId: teamIds[0]!,
            awayTeamId: teamIds[1]!,
            venue: tournament.venue,
          },
        ]
      : roundRobinPairings(teamIds).map(([home, away], i) => ({
          tournamentId,
          stage: "group",
          round: Math.floor(i / Math.floor(teamIds.length / 2)) + 1,
          homeTeamId: home,
          awayTeamId: away,
          venue: tournament.venue,
        }));

  await db.insert(matches).values(values);

  await db.update(tournaments).set({ status: "live" }).where(eq(tournaments.id, tournamentId));

  refresh(tournamentId);
  return {
    ok: true,
    message: `Created ${values.length} ${format === "knockout" ? "final" : "group fixtures"} across ${teamList.length} teams — now live`,
  };
}

/**
 * Tri-series helper: once the group games have been played, seed the final
 * from the table (1st vs 2nd). Idempotent — a second call refuses to create a
 * duplicate final, so the organiser can click it without checking first.
 */
export async function createFinal(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const tournamentId = String(formData.get("tournamentId") ?? "");
  if (!isUuid(tournamentId)) return { ok: false, message: "Invalid tournament" };
  const tournament = await getTournamentById(tournamentId);
  if (!tournament) return { ok: false, message: "Tournament not found" };
  if (tournament.format !== "tri_series") {
    return { ok: false, message: "The final helper is only for tri-series cups." };
  }

  const existing = await db
    .select({ id: matches.id })
    .from(matches)
    .where(and(eq(matches.tournamentId, tournamentId), eq(matches.stage, "final")));
  if (existing.length > 0) {
    return { ok: false, message: "A final already exists — edit that fixture instead." };
  }

  const [teamList, matchList] = await Promise.all([
    getTournamentTeams(tournamentId),
    db.select().from(matches).where(eq(matches.tournamentId, tournamentId)),
  ]);
  const groupMatches = matchList.filter((m) => m.stage === "group");
  if (groupMatches.length === 0) {
    return { ok: false, message: "Create the group fixtures before adding a final." };
  }
  if (
    groupMatches.some(
      (m) => m.status !== "finished" || m.homeScore === null || m.awayScore === null,
    )
  ) {
    return { ok: false, message: "Finish every group match before creating the final." };
  }

  const standings = computeStandings(teamList, matchList, ["group"]);
  if (standings.length < 2 || standings[1]!.played === 0) {
    return { ok: false, message: "Add at least two teams and complete the group phase first." };
  }

  const lastRound = matchList.reduce((max, m) => Math.max(max, m.round), 0);
  try {
    // The partial unique index on (tournament_id) where stage = 'final' is the
    // real guard against two simultaneous clicks creating two finals.
    await db.insert(matches).values({
      tournamentId,
      stage: "final",
      round: lastRound + 1,
      homeTeamId: standings[0]!.team.id,
      awayTeamId: standings[1]!.team.id,
      venue: tournament.venue,
      notes: "Top two qualify",
    });
  } catch {
    return { ok: false, message: "A final already exists — edit that fixture instead." };
  }

  refresh(tournamentId);
  return {
    ok: true,
    message: `Final set: ${standings[0]!.team.name} vs ${standings[1]!.team.name}`,
  };
}

export async function updateScore(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const parsed = scoreSchema.safeParse({
    matchId: String(formData.get("matchId") ?? ""),
    homeScore: String(formData.get("homeScore") ?? ""),
    awayScore: String(formData.get("awayScore") ?? ""),
    status: String(formData.get("status") ?? "finished"),
  });
  if (!parsed.success) {
    return {
      ok: false,
      message: firstError(parsed.error.flatten().fieldErrors),
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }
  const data = parsed.data;
  const existing = await db.select().from(matches).where(eq(matches.id, data.matchId)).limit(1);
  if (!existing[0]) return { ok: false, message: "Match not found" };

  await db
    .update(matches)
    .set({ homeScore: data.homeScore, awayScore: data.awayScore, status: data.status })
    .where(eq(matches.id, data.matchId));

  // A played final is the end of the cup. Without this the tournament stayed
  // "live" until the organiser separately declared a champion, so the public
  // page kept offering registration after the last whistle.
  const [matchList, tournament] = await Promise.all([
    db
      .select({
        stage: matches.stage,
        status: matches.status,
        homeTeamId: matches.homeTeamId,
        awayTeamId: matches.awayTeamId,
        homeScore: matches.homeScore,
        awayScore: matches.awayScore,
      })
      .from(matches)
      .where(eq(matches.tournamentId, existing[0].tournamentId)),
    getTournamentById(existing[0].tournamentId),
  ]);
  const completed =
    tournament?.status === "live" && tournamentIsComplete(matchList, tournament.format);
  if (completed) {
    // A decided final also names the champion; a drawn one waits for the
    // organiser to declare a winner (penalties are not in the score).
    const winnerTeamId = tournament.winnerTeamId ?? finalWinnerId(matchList);
    await db
      .update(tournaments)
      .set({ status: "done", ...(winnerTeamId ? { winnerTeamId } : {}) })
      .where(eq(tournaments.id, tournament.id));
  }

  refresh(existing[0].tournamentId);
  return {
    ok: true,
    message: completed ? "Score saved — the final fixture is in, so the cup is completed." : "Score saved",
  };
}

export async function deleteMatch(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const matchId = String(formData.get("matchId") ?? "");
  if (!isUuid(matchId)) return { ok: false, message: "Invalid match" };
  const m = await db
    .select({ tournamentId: matches.tournamentId })
    .from(matches)
    .where(eq(matches.id, matchId))
    .limit(1);
  if (!m[0]) return { ok: false, message: "Match not found" };
  await db.delete(matches).where(eq(matches.id, matchId));
  refresh(m[0].tournamentId);
  return { ok: true, message: "Match deleted" };
}

export async function setMatchPhoto(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAdmin();
  const matchId = String(formData.get("matchId") ?? "");
  const photoUrl = String(formData.get("photoUrl") ?? "");
  if (!isUuid(matchId)) return { ok: false, message: "Invalid match" };
  if (!optionalImageUrl.safeParse(photoUrl).success) {
    return { ok: false, message: "Use an image URL from this site's storage" };
  }
  const m = await db
    .select({ tournamentId: matches.tournamentId })
    .from(matches)
    .where(eq(matches.id, matchId))
    .limit(1);
  if (!m[0]) return { ok: false, message: "Match not found" };
  await db.update(matches).set({ photoUrl: photoUrl || null }).where(eq(matches.id, matchId));
  refresh(m[0].tournamentId);
  return { ok: true, message: "Photo updated" };
}

// ---------------- single-argument form-action wrappers ----------------
// Next's <form action> expects (formData) => void | Promise<void>.
// Every export in a "use server" file must be an async function, so these are
// declared as functions rather than values produced by a higher-order helper.

export async function assignPlayerForm(formData: FormData): Promise<void> {
  await assignPlayer({ ok: false }, formData);
}
export async function deleteTeamForm(formData: FormData): Promise<void> {
  await deleteTeam({ ok: false }, formData);
}
export async function setTeamLogoForm(formData: FormData): Promise<void> {
  await setTeamLogo({ ok: false }, formData);
}
export async function randomizeTeamsForm(formData: FormData): Promise<void> {
  await randomizeTeams({ ok: false }, formData);
}
export async function updateScoreForm(formData: FormData): Promise<void> {
  await updateScore({ ok: false }, formData);
}
export async function setMatchPhotoForm(formData: FormData): Promise<void> {
  await setMatchPhoto({ ok: false }, formData);
}
export async function deleteMatchForm(formData: FormData): Promise<void> {
  await deleteMatch({ ok: false }, formData);
}
export async function generateFixturesForm(formData: FormData): Promise<void> {
  await generateFixtures({ ok: false }, formData);
}
export async function createFinalForm(formData: FormData): Promise<void> {
  await createFinal({ ok: false }, formData);
}
export async function saveMatchForm(formData: FormData): Promise<void> {
  await saveMatch({ ok: false }, formData);
}
export async function setWinnerForm(formData: FormData): Promise<void> {
  await setWinner({ ok: false }, formData);
}
export async function deleteTournamentForm(formData: FormData): Promise<void> {
  await deleteTournament({ ok: false }, formData);
}
export async function saveTeamForm(formData: FormData): Promise<void> {
  await saveTeam({ ok: false }, formData);
}
export async function editPlayerForm(formData: FormData): Promise<void> {
  await editPlayer({ ok: false }, formData);
}
