import { ROLES } from "@/shared/roles";
import type { GameView, PlayerId } from "@/shared/views";

type Over = Extract<GameView["phase"], { name: "game_over" }>;

export function evilSeats(
  over: Over | null,
  turned: boolean,
): ReadonlyArray<PlayerId> {
  if (!over || !turned) {
    return [];
  }

  return Object.entries(over.roles)
    .filter(([, role]) => ROLES[role].alignment === "evil")
    .map(([id]) => id);
}
