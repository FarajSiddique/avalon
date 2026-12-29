import type { Result } from "@/shared/protocol";
import type { LobbyView, RoomView, WatchLobbyView } from "@/shared/views";

export type EndOutcome = "over" | "failed";

export function endOutcome(
  result: Result<null>,
  view: RoomView | null,
): EndOutcome {
  const over = view?.stage === "game" && view.phase.name === "game_over";

  return result.ok || over ? "over" : "failed";
}

export function earlyEndNotice(
  before: RoomView | null,
  after: RoomView,
): string | null {
  if (before?.stage !== "game" || after.stage !== "lobby") {
    return null;
  }

  const id = after.endedEarlyBy;

  if (id === null || id === after.you.id) {
    return null;
  }

  const name = [...after.players, ...before.players].find(
    (player) => player.id === id,
  )?.name;

  return name ? `${name} ended the game` : null;
}

export function earlyEndLine(view: LobbyView | WatchLobbyView): string | null {
  const id = view.endedEarlyBy;

  if (id === null) {
    return null;
  }

  if ("you" in view && view.you.id === id) {
    return "You ended the last game early.";
  }

  const name = view.players.find((player) => player.id === id)?.name;

  return name
    ? `${name} ended the last game early.`
    : "The last game was ended early.";
}
