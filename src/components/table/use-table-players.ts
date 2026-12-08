import { useState } from "react";
import type { GameView } from "@/shared/views";
import type { TablePlayer } from "@/components/three/types";

function tablePlayers(view: GameView): Array<TablePlayer> {
  return view.players.map((p) => ({
    id: p.id,
    name: p.name,
    avatar: p.avatar,
    isHost: p.isHost,
    isYou: p.id === view.you.id,
    connected: p.connected,
    ready: true,
  }));
}

export function useTablePlayers(view: GameView): Array<TablePlayer> {
  const key = `${view.you.id}|${JSON.stringify(view.players)}`;
  const [held, setHeld] = useState(() => ({
    key,
    players: tablePlayers(view),
  }));

  if (held.key === key) {
    return held.players;
  }

  const next = { key, players: tablePlayers(view) };

  setHeld(next);

  return next.players;
}
