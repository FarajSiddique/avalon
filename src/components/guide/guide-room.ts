import type { GameSettings } from "@/shared/views";

export interface GuideRoom {
  playerCount: number;
  settings: GameSettings;
}

export function guideRoom(view: {
  players: ReadonlyArray<unknown>;
  settings: GameSettings;
}): GuideRoom {
  return { playerCount: view.players.length, settings: view.settings };
}
