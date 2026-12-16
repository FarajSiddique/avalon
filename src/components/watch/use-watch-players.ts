import { useState } from "react";
import type { SeatView } from "@/shared/views";
import type { TablePlayer } from "@/components/three/types";

function tablePlayers(
  seats: ReadonlyArray<SeatView>,
  inGame: boolean,
): Array<TablePlayer> {
  return seats.map((p) => ({
    id: p.id,
    name: p.name,
    avatar: p.avatar,
    isHost: p.isHost,
    isYou: false,
    connected: p.connected,
    ready: inGame || p.isHost || p.ready,
  }));
}

export function useWatchPlayers(
  seats: ReadonlyArray<SeatView> | null,
  inGame: boolean,
): ReadonlyArray<TablePlayer> {
  const key = `${inGame}|${JSON.stringify(seats ?? [])}`;
  const [held, setHeld] = useState(() => ({
    key,
    players: tablePlayers(seats ?? [], inGame),
  }));

  if (held.key === key) {
    return held.players;
  }

  const next = { key, players: tablePlayers(seats ?? [], inGame) };

  setHeld(next);

  return next.players;
}
