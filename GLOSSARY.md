# Avalon

An online version of the hidden-role party game, played on phones around one physical table. Each phone shows only what its player is allowed to know.

## Room and lobby

**Room**:
One table of players, found by a four-letter code. It holds the lobby and, once started, the game.
_Avoid_: Game (for the room itself), session, party

**Seat**:
A player's place in a room, held by a seat token in their browser. There are no accounts; a player is a seat.
_Avoid_: User, account, connection

**Host**:
The seat that controls the lobby: settings, kicks and Start, and End game during a game or Back to lobby after it. Passes to another seat by a hand-over.
_Avoid_: Owner, admin, creator

**Hand-over**:
The host role passing to another seat: at once when the host leaves, or when the host has been away for 60 seconds and another seat is connected. It never passes back to the old host.
_Avoid_: Transfer, promotion, migration

**Lobby**:
The room before a game starts (and again after play again or end game), where seats gather, ready up and the host picks settings.
_Avoid_: Waiting room

**Ready**:
A non-host seat's declaration that it is happy to start with the current table and settings. Only the seat itself changes it, except that play again and end game clear it for everyone. The host has no ready: pressing Start is the host's ready.
_Avoid_: Confirmed, set

**Away**:
A seat with no open connection right now, for example a phone that went to sleep. The seat is kept and its ready is kept.
_Avoid_: Disconnected, offline, gone, left

**Leave**:
A seat giving itself up, in the lobby or at game over. The seat is removed, unlike Away; the finished game's end screen still shows it, as away, until Play again. A host who leaves passes host on at once. When the last seat leaves, the room ends.
_Avoid_: Quit, disconnect

**Kick**:
The host removing another seat, connected or away, in the lobby. Nothing is remembered: the same person may join again as a new seat, under any name.
_Avoid_: Ban, remove

**Message budget**:
How many messages one connection may send: a burst of 20, then 5 a second. A request over it is refused with "too fast"; the connection stays open.
_Avoid_: Rate limit (for the rule; `RATE_LIMITED` is only its error code), throttle

**Settings**:
The host's choices for the next game: which optional roles are in, and whether Lady of the Lake is used. Any mix can be saved; whether it can start depends on the seats at the moment of Start.
_Avoid_: Config, options

**Start blocker**:
A reason the host cannot start yet, shown next to Start: too few seats, a seat not ready, a seat away, or more Evil roles than the seats have Evil places for.
_Avoid_: Error, validation

**Settings hint**:
Advice about the settings that never stops Start, for example Lady of the Lake with fewer than 7 seats, or Percival without Morgana. Unlike a start blocker, the table may play on knowingly.
_Avoid_: Warning, soft blocker

**Play again**:
The host returning a finished game's room to the lobby (the Back to lobby button), only at game over. Seats, looks, host and settings stay, away seats included; every ready and the game are cleared.
_Avoid_: Restart, new game

**End game**:
The host stopping a game before game over. Everyone goes back to the lobby with the same seats, looks, host and settings, nobody wins and roles stay secret. The lobby says who ended it until the next Start.
_Avoid_: Abort, cancel, quit, reset

**Game menu**:
What the Menu button opens during a game: the room link, sound, "Show the table here", Rules and, for the host, End game.
_Avoid_: Settings, options

**Look**:
A seat's figure at the table: body, skin, cloak, headwear and emblem from fixed lists. Chosen in the lobby, public, fixed once the game starts. Two seats may share a look.
_Avoid_: Avatar (for the domain term; `Avatar` is only its type), skin, character

**3D gate**:
The landing page and the room link refusing to create or join a room in a browser that cannot draw the Star Table (no WebGL2). The player is told how to turn 3D on; there is no flat version.
_Avoid_: Fallback, compatibility mode

**Big screen**:
A laptop or TV the host has admitted to show the table to everyone in the room. It has no seat, takes no part in the game and shows nothing secret.
_Avoid_: TV, watcher, spectator, shared table screen

**Controller**:
What a phone shows during a game while a big screen is attached: the player's own action and nothing of the table. The lobby is never a controller. A player who cannot see the big screen turns on "Show the table here" to keep the table on their phone.
_Avoid_: Remote, gamepad

**Group play**:
A game played by people in one room around a big screen, each with a phone as a controller. It is a way of playing, not a kind of room or a setting: any room becomes one when the host admits a big screen.
_Avoid_: TV mode, party mode, in-person mode

## Game

**Quest**:
One of the five missions of a game, each with a fixed team size for the seat count. It succeeds or fails by the Fail cards its team plays; the fourth quest with seven or more seats needs two.
_Avoid_: Mission, round

**Quest track**:
The five quests in order with their outcomes so far: the game's public history.
_Avoid_: Quest history, progress

**Quest moon**:
How one quest of the quest track is shown, in the panel and on the table: its team size, whether it is to come or now, and its outcome once decided.
_Avoid_: Seal, stone, token, marker

**Rejection track**:
How many times in a row the current quest's crown has passed without an approved team, out of five: a rejected team or a leader who ran out of time each adds one. It clears when a team is approved; the fifth wins the game for Evil.
_Avoid_: Vote track, failed votes, rejection counter
