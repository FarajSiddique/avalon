import { listNames } from "@/shared/copy";
import type { GameView, PlayerId } from "@/shared/views";

export function nameFor(view: GameView, id: PlayerId): string {
  if (id === view.you.id) {
    return "you";
  }

  return view.players.find((p) => p.id === id)?.name ?? "Unknown";
}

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

export function turnLine(view: GameView): string {
  const lead =
    view.leaderId === view.you.id
      ? "You lead."
      : `${nameFor(view, view.leaderId)} leads.`;
  const next = nextLeaderIds(view).map((id) => nameFor(view, id));

  return next.length > 0 ? `${lead} Next: ${next.join(", then ")}.` : lead;
}

function questWaiting(
  seats: ReadonlyArray<PlayerId>,
  team: ReadonlyArray<PlayerId>,
  played: ReadonlyArray<PlayerId> | undefined,
): Array<PlayerId> {
  if (played === undefined) {
    return [];
  }

  return seats.filter((id) => team.includes(id) && !played.includes(id));
}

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
      return questWaiting(seats, phase.teamIds, phase.playedIds);
    case "lady":
    case "assassination":
    case "game_over":
      return [];
  }
}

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

  return names.length > 0 ? `Waiting for ${listNames(names)}.` : "";
}

export function turnTitle(view: GameView, struck = true): string | null {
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
      return phase.onTeam && phase.yourCard === null
        ? "Your quest card · Avalon"
        : null;
    case "lady":
      return "The Lady of the Lake · Avalon";
    case "assassination":
      return "The Assassin is choosing · Avalon";
    case "game_over":
      return struck
        ? `${phase.winner === "good" ? "Good" : "Evil"} wins · Avalon`
        : "The game is over · Avalon";
  }
}
