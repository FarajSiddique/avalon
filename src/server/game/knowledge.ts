/**
 * What each role learns on the first night. Built on the server for one
 * viewer and sent to that viewer only, as `you.knowledge`. The matrix is in
 * `.claude/rules/roles.md`. Every list is in seat order, so its order says
 * nothing about roles.
 */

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
    // Every Evil player but Mordred. Oberon is seen.
    return {
      kind: "merlin",
      evilIds: seatsWith(
        state,
        (r) => ROLES[r].alignment === "evil" && r !== "mordred",
      ),
    };
  }

  if (role === "percival") {
    // Merlin and Morgana, not told apart.
    return {
      kind: "percival",
      merlinCandidateIds: seatsWith(
        state,
        (r) => r === "merlin" || r === "morgana",
      ),
    };
  }

  if (role && ROLES[role].alignment === "evil" && role !== "oberon") {
    // Fellow Evil players. Oberon is hidden from them.
    return {
      kind: "evil",
      allyIds: seatsWith(
        state,
        (r, id) =>
          ROLES[r].alignment === "evil" && r !== "oberon" && id !== viewerId,
      ),
    };
  }

  // Loyal Servants and Oberon learn nothing.
  return { kind: "none" };
}
