import { startBlockerMessages } from "@/shared/copy";
import type { WatchLobbyView } from "@/shared/views";

export const JOIN_HOST = "avalononline.app";

export function joinLink(origin: string, code: string): string {
  return new URL(`/room/${code}`, origin).href;
}

export function waitingTitle(screenId: string): string {
  return `Big screen ${screenId}`;
}

export const WAITING_BODY = "Ask the host to allow it on their phone.";

function waitingForMore(needed: number): string {
  return needed === 1
    ? "Waiting for 1 more player."
    : `Waiting for ${needed} more players.`;
}

export function lobbyLines(view: WatchLobbyView): Array<string> {
  if (view.startBlockers.length === 0) {
    const host = view.players.find((p) => p.isHost)?.name ?? "The host";

    return [`Everyone is here and ready. ${host} can start the game.`];
  }

  return view.startBlockers.map((blocker) =>
    blocker.kind === "too_few_players"
      ? waitingForMore(blocker.needed)
      : (startBlockerMessages({ ...view, startBlockers: [blocker] })[0] ?? ""),
  );
}

export function unavailableTitle(code: string | null): string {
  return code === "SCREENS_FULL"
    ? "This room has enough big screens"
    : "This big screen cannot start";
}
