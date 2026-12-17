import type { RoomClosedReason } from "./protocol";
import { evilRoleCount, settingsHints, type SettingsHint } from "./settings";
import type {
  GameSettings,
  LobbyView,
  PlayerId,
  RoomView,
  SeatView,
  StartBlocker,
} from "./views";

interface BlockedLobby {
  players: Array<SeatView>;
  settings: GameSettings;
  startBlockers: Array<StartBlocker>;
  you?: { isHost: boolean };
}

export function listNames(names: ReadonlyArray<string>): string {
  if (names.length <= 1) {
    return names[0] ?? "";
  }

  if (names.length === 2) {
    return `${names[0]} and ${names[1]}`;
  }

  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

function describeBlocker(
  blocker: StartBlocker,
  view: BlockedLobby,
  nameOf: (id: PlayerId) => string,
): string {
  switch (blocker.kind) {
    case "too_few_players":
      return blocker.needed === 1
        ? "One more player is needed."
        : `${blocker.needed} more players are needed.`;

    case "not_ready": {
      const names = blocker.playerIds.map(nameOf);

      return `Waiting for ${listNames(names)} to ready up.`;
    }

    case "disconnected": {
      const names = blocker.playerIds.map(nameOf);

      const away = `${listNames(names)} ${names.length === 1 ? "is" : "are"} away.`;

      return view.you?.isHost
        ? `${away} Wait for them, or remove them to start.`
        : away;
    }

    case "too_many_evil_roles": {
      const over = evilRoleCount(view.settings) - blocker.allowed;

      return `Too many Evil roles. ${view.players.length} players have ${blocker.allowed} Evil seats and the Assassin takes one, so switch off ${over} Evil ${over === 1 ? "role" : "roles"}.`;
    }
  }
}

export function startBlockerMessages(view: BlockedLobby): Array<string> {
  const nameOf = (id: PlayerId): string =>
    view.players.find((p) => p.id === id)?.name ?? "A player";

  return view.startBlockers.map((blocker) =>
    describeBlocker(blocker, view, nameOf),
  );
}

function describeHint(hint: SettingsHint): string {
  switch (hint.kind) {
    case "percival_without_morgana":
      return "Percival without Morgana sees Merlin for certain. They work best together.";
    case "morgana_without_percival":
      return "Morgana without Percival has no one to fool. They work best together.";
    case "lady_few_players":
      return `The Lady of the Lake is best with ${hint.bestFrom} or more players.`;
  }
}

export function settingsHintMessages(view: LobbyView): Array<string> {
  return settingsHints(view.players.length, view.settings).map(describeHint);
}

export function settingsBlockerMessages(view: LobbyView): Array<string> {
  return view.startBlockers
    .filter((blocker) => blocker.kind === "too_many_evil_roles")
    .map((blocker) => describeBlocker(blocker, view, () => "A player"));
}

export function closedMessage(reason: RoomClosedReason | null): string {
  switch (reason) {
    case "kicked":
      return "The host removed you from this room.";
    case "left":
      return "You left the room.";
    case "refused":
      return "The host did not allow this big screen.";
    case "replaced":
      return "This big screen opened in another window.";
    case "expired":
    case "not_found":
    case null:
      return "This room does not exist or has ended.";
  }
}

export function hostChangeNotice(
  before: RoomView | null,
  after: RoomView,
): string | null {
  const was = before?.players.find((p) => p.isHost);
  const now = after.players.find((p) => p.isHost);

  if (!was || !now || was.id === now.id) {
    return null;
  }

  return now.id === after.you.id
    ? "You are now the host"
    : `${now.name} is now the host`;
}
