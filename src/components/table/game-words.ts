import type { GameView, PlayerId } from "@/shared/views";
import { joinNames } from "@/components/lobby/names";

/*
 * Words derived from `GameView` alone, the same on every phone except for
 * "you". Nothing here reads a role, a vote or a card.
 */

/** A player as the table names them: "you" for the viewer. */
export function nameFor(view: GameView, id: PlayerId): string {
  if (id === view.you.id) {
    return "you";
  }

  return view.players.find((p) => p.id === id)?.name ?? "Unknown";
}

/** The next `count` seats after the leader, clockwise (seat order). */
export function nextLeaderIds(view: GameView, count = 2): Array<PlayerId> {
  const at = view.players.findIndex((p) => p.id === view.leaderId);

  if (at === -1) {
    return [];
  }

  const ids: Array<PlayerId> = [];

  for (let step = 1; step <= count && step < view.players.length; step += 1) {
    const seat = view.players[(at + step) % view.players.length];

    if (seat) {
      ids.push(seat.id);
    }
  }

  return ids;
}

/** "Kay leads. Next: Mira, then Bram." or "You lead. Next: Mira, then Bram." */
export function turnLine(view: GameView): string {
  const lead =
    view.leaderId === view.you.id
      ? "You lead."
      : `${nameFor(view, view.leaderId)} leads.`;
  const next = nextLeaderIds(view).map((id) => nameFor(view, id));

  return next.length > 0 ? `${lead} Next: ${next.join(", then ")}.` : lead;
}

/** Who this phase still waits on, in seat order. Empty: nobody. */
export function waitingIds(view: GameView): Array<PlayerId> {
  const { phase } = view;
  const seats = view.players.map((p) => p.id);

  switch (phase.name) {
    case "role_reveal":
      return seats.filter((id) => !phase.confirmedIds.includes(id));
    case "team_building":
      return [view.leaderId];
    case "team_vote":
      return seats.filter((id) => !phase.votedIds.includes(id));
    case "quest":
      return seats.filter(
        (id) => phase.teamIds.includes(id) && !phase.playedIds.includes(id),
      );
    case "lady":
    case "assassination":
    case "game_over":
      return [];
  }
}

/**
 * "Waiting for Kay and Mira (away)." with "(away)" after anyone whose phone
 * is asleep. `skipYou` leaves the viewer out (they know they are done).
 */
export function waitingLine(
  view: GameView,
  ids: ReadonlyArray<PlayerId>,
  { skipYou = false }: { skipYou?: boolean } = {},
): string {
  const names = ids.flatMap((id) => {
    if (skipYou && id === view.you.id) {
      return [];
    }

    const seat = view.players.find((p) => p.id === id);
    const name = nameFor(view, id);

    return [seat && !seat.connected ? `${name} (away)` : name];
  });

  return names.length > 0 ? `Waiting for ${joinNames(names)}.` : "";
}

/**
 * The tab's title while it is hidden and it is your turn, or null. Built
 * from public facts only (the phase, the leader, the team), never a role.
 */
export function turnTitle(view: GameView): string | null {
  const { phase } = view;

  switch (phase.name) {
    case "role_reveal":
      return phase.youConfirmed ? null : "Your role · Avalon";
    case "team_building":
      return view.leaderId === view.you.id
        ? "Your team to choose · Avalon"
        : null;
    case "team_vote":
      return phase.yourVote === null ? "Your vote · Avalon" : null;
    case "quest":
      return phase.onTeam && !phase.playedIds.includes(view.you.id)
        ? "Your quest card · Avalon"
        : null;
    case "lady":
    case "assassination":
    case "game_over":
      return null;
  }
}
