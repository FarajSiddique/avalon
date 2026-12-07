import { useMemo } from "react";
import type { GameView } from "@/shared/views";
import type { TablePlayer } from "@/components/three/types";

/**
 * The players as the stage draws them, from the view: each seat's fixed
 * look, who is you, and who is away (their figure dims).
 */
export function useTablePlayers(view: GameView): Array<TablePlayer> {
  return useMemo(
    () =>
      view.players.map((p) => ({
        id: p.id,
        name: p.name,
        avatar: p.avatar,
        isHost: p.isHost,
        isYou: p.id === view.you.id,
        connected: p.connected,
        // Once the game is on, nobody is "not ready".
        ready: true,
      })),
    [view.players, view.you.id],
  );
}
