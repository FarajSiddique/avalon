# Ending a game early

The host can end a game that is still going and take everyone back to the lobby (issue 279, part of 269). This replaces "no mid-game abort" from issue 22: a game stuck on someone gone for good could only be escaped by opening a new room.

## Decisions

- **A separate request.** `room:end` works only while a game is in progress, and `room:reset` still works only at `game_over`. One request for both would let an End press that crosses the last vote wipe the finale before anyone saw it, and let a late Back to lobby kill a game that has just started. Both share the step back to the lobby. `src/server/room/state.ts` (`endRoomGame`, `resetRoom`, `backToLobby`), `src/server/room/room-object.ts` (`endGame`).
- **Host only.** A guest gets `NOT_HOST`, and a big screen `NOT_ALLOWED` as for any request it may not send (ADR 0016).
- **Roles stay secret.** The game is dropped and nobody wins. If ending early showed the roles, a host could end a game just to look.
- **The lobby names who ended it.** `endedEarlyBy` is a player id, or null, on the room and both lobby views. It makes quitting a lost game visible. The next Start clears it, and rooms saved before it load with null. The id stays when that player leaves, so a client must allow for an id that matches no seat; the leaver's name is not kept, since seats leave only in the lobby or at game over and `departed` belongs to a finished game. `src/shared/views.ts` (`LobbyView`, `WatchLobbyView`), `src/server/room/state.ts` (`upgradeRoom`, `startRoomGame`).
- **The big screen's hold on the host stays.** With a big screen attached mid-game the 60 second hand-over does not run (ADR 0016). If the host is gone for good, the group closes the big screen, waits 60 seconds, and the new host ends the game. Letting any player end the game when the host is away was the other choice; it would put the power in every hand for a rare case.
