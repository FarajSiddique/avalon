# Game and lobby rules

The rules of a room and a game are pure functions over plain state, applied in the room object and shared with the prototypes where both need them. Each decision below is a rule choice the code alone cannot justify.

## Decisions

- **The host has no Ready.** Pressing Start is the host's ready: the lobby shows no Ready button for the host and lights the host's seat as set, `lobby:ready` is for other seats only, the host's stored ready stays false (cleared again on hand-over, for both old and new host), and only `setReady` changes a seat's ready. See [Player identity and reconnection](../architecture.md#player-identity-and-reconnection) (Ready). `src/components/lobby/lobby-actions.tsx` (`LobbyActions`), `src/components/lobby/lobby-screen.tsx` (`LobbyScreen`), `src/components/lobby/player-list.tsx` (`PlayerState`), `src/server/room/state.ts` (`setReady`, `handOver`), `src/shared/protocol.ts` (`lobby:ready`).
- **Settings are saved as given and checked on every view.** Any mix the schema allows is saved, because seats change after the host picks roles; the check runs against the seats at the time, shared so the prototype lobby and the room agree. See [Player identity and reconnection](../architecture.md#player-identity-and-reconnection) (Settings and start blockers). `src/server/room/state.ts` (`setSettings`), `src/server/game/setup.ts` (`settingsBlockers`), `src/shared/settings.ts` (`tooManyEvilRoles`).
- **A room always has a host while it has seats.** See [Player identity and reconnection](../architecture.md#player-identity-and-reconnection) (Host hand-over). `src/server/room/state.ts` (`pickNextHost`).
- **The Lady starts to the first leader's right.** The lead passes clockwise to the next seat in `playerIds`, so the right is the seat before. See [Game engine](../architecture.md#game-engine-a-plain-typed-reducer). `src/server/game/engine.ts` (`startGame`).
- **Lady holders are the examination log.** Each holder examined the next, so `pastHolderIds` in order is also the log of who examined whom, and no separate log is stored. `src/server/game/state.ts` (`GameState.lady`), `src/server/room/project-view.ts` (`ladyLog`).
- **Randomness is injected.** See [Game engine](../architecture.md#game-engine-a-plain-typed-reducer). `src/server/game/rng.ts` (`Rng`).
