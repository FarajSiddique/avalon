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
    // Once the game is on, nobody is "not ready".
    ready: true,
  }));
}

/**
 * The players as the stage draws them, from the view: each seat's fixed
 * look, who is you, and who is away (their figure dims).
 *
 * The same array until one of those changes. Every message from the room
 * is a new object, but most (a vote, a played card) change nothing the
 * stage draws, and a new array makes the scene draw again. With reduced
 * motion it draws at once rather than once per frame, so a run of votes
 * would queue a software redraw per message on every phone.
 */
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
