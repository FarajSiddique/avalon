import { ROLES, type Role } from "@/shared/roles";
import type { Knowledge, PlayerId } from "@/shared/views";
import type { GameState } from "./state";

function seatsWith(
  state: GameState,
  keep: (role: Role, id: PlayerId) => boolean,
): Array<PlayerId> {
  return state.playerIds.filter((id) => {
    const role = state.roles[id];

    return role !== undefined && keep(role, id);
  });
}

export function knowledgeFor(state: GameState, viewerId: PlayerId): Knowledge {
  const role = state.roles[viewerId];

  if (role === "merlin") {
    return {
      kind: "merlin",
      evilIds: seatsWith(
        state,
        (r) => ROLES[r].alignment === "evil" && r !== "mordred",
      ),
    };
  }

  if (role === "percival") {
    return {
      kind: "percival",
      merlinCandidateIds: seatsWith(
        state,
        (r) => r === "merlin" || r === "morgana",
      ),
    };
  }

  if (role && ROLES[role].alignment === "evil" && role !== "oberon") {
    return {
      kind: "evil",
      allyIds: seatsWith(
        state,
        (r, id) =>
          ROLES[r].alignment === "evil" && r !== "oberon" && id !== viewerId,
      ),
    };
  }

  return { kind: "none" };
}
