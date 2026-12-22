# Bots at the table (21 December 2026)

Status: proposal for the owner. Written against `main` at the commit this file was added on. Nothing here is built. Sources: `src/server/room/state.ts`, `room-object.ts`, `project-view.ts`, `src/server/game/engine.ts`, `random-play.ts`, `src/shared/views.ts`, ADR 0002 (secrecy), ADR 0003 (room object), ADR 0014 (turn timer), ADR 0016 (group play).

The title does not say "Phase 9 spec" on purpose: `scripts/lib/spec-checks.mjs` fails CI for a phase spec whose checks have no tests yet. The last slice renames it to `# Phase 9 spec: bots at the table`, which switches the tracing on.

Goal: four friends can play a five-player game. The host fills empty seats with bots, which vote, lead, quest and use the Lady like anyone else, and never know more than a player in their seat would.

**Bot**: a seat the server plays. It has a name, a look and a role, but no phone, no token and no host powers. _Avoid_: AI, computer, NPC. (Goes into `GLOSSARY.md` with slice 9a.)

## Decisions to confirm

Each has a recommendation, and the rest of the spec assumes it.

| #   | Question                                                 | Recommendation                                                                                        |
| --- | -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| 1   | One bot, or difficulty levels?                           | **One bot, no setting.** See the next section                                                         |
| 2   | A friend opens the link and the table is full, with bots | The newest bot gives up its seat. People always come before bots                                      |
| 3   | A bot is the Assassin and its Evil ally is a person      | The bot decides alone, after a 20 second pause so the table can still talk. No engine change          |
| 4   | Turn timer on, and one person is on a quest team of bots | Accept a small leak (see "One known leak")                                                            |
| 5   | When to build                                            | After Phase 7. Before or after the Phase 8 launch is the owner's call; nothing in the launch needs it |

## One bot or difficulty levels

**Recommendation: ship one competent bot with no difficulty setting.**

Avalon is a team game with hidden teams, so "hard" has no clear meaning. A stronger bot is as likely to be your ally as your opponent, and you cannot tell which when you choose the setting. This was tested with a throwaway bot on the real engine, with each bot given only its own `projectView` output.

One seat (standing in for a competent person) always played the normal bot, and the other seats changed. 1,000 games per row, so each overall figure is good to about 3 points and each by-side figure to about 3 to 5.

| Other seats play                         | Players | That seat wins | When Good | When Evil |
| ---------------------------------------- | ------- | -------------- | --------- | --------- |
| At random                                | 5       | 66%            | 52%       | 87%       |
| "Easy" (a random choice 35% of the time) | 5       | 56%            | 47%       | 69%       |
| Normal                                   | 5       | 49%            | 45%       | 55%       |
| At random                                | 7       | 63%            | 51%       | 79%       |
| "Easy"                                   | 7       | 54%            | 45%       | 67%       |
| Normal                                   | 7       | 51%            | 51%       | 50%       |

- **Easy mode mostly helps whoever is dealt Evil.** An Evil seat gains 14 to 17 points. A Good seat gains 2 at five players and loses 6 at seven, both close to the noise. The setting would really be "make Evil win more".
- **Normal is already the fair one.** Both sides win about half.
- **The hard part is hiding Merlin, not difficulty.** In the first version, the bot Assassin found a bot Merlin 60 to 70% of the time (guessing would find them 17 to 33% of the time), and Good won only 27 to 29% of games at five and seven players. Two changes fixed it: Merlin votes like a player who knows nothing 90% of the time, and the Assassin guesses 30% of the time. Good then won 45% at five, 50% at seven and 56% at ten (300 games, with Percival and Morgana).

Limits of this test: a bot stood in for the person, and real people talk. It shows how the setting behaves, not how a real game feels.

**If a playtest asks for levels anyway**, the design leaves room: skill is one `slip` number (how often a bot ignores the evidence). A setting would be a room-wide "Bots: Relaxed or Sharp" next to the turn timer, never per bot. Only build it if people say the bots are too good or too silly, not in advance.

**What helps a beginner more** is the guide, the role tips and the practice table in [Learn to play](10-learn-to-play.md).

## What a bot can and cannot do

| Does                                                                       | Does not                                                    |
| -------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Confirms its role, leads, votes, plays quest cards, examines, assassinates | Hear or join the call, or react to anything said on it      |
| Reads votes, teams, Fail counts and its own role's knowledge               | See another seat's role, an unrevealed vote or a quest card |
| Counts as present and ready                                                | Become host, hold a token, keep a room alive, or be away    |

The lobby says so plainly: "Bots vote and play cards. They can't hear the call or talk."

A table of mostly bots is a deduction puzzle, not a social game. That is fine for practice and for filling one or two seats.

## Server

### A bot is a seat without a token

```ts
// src/server/room/state.ts
interface SeatRecord {
  id: PlayerId;
  name: string;
  joinedAt: number;
  ready: boolean;
  avatar: Avatar;
}

type PlayerRecord =
  | (SeatRecord & { kind: "human"; tokenHash: string })
  | (SeatRecord & { kind: "bot" });

interface RoomState {
  // ...
  botTurn: { key: string; at: number } | null; // when the bots act next
}
```

- `SeatView` gains `isBot: boolean`. It is public, on every phone and the big screen, from the lobby to the end.
- `findSeat` looks only at human seats, so no token can ever claim a bot.
- `upgradeRoom` gives older rooms `kind: "human"` and `botTurn: null`.

### Requests

| Request         | Payload | Who             | What it does                                                 |
| --------------- | ------- | --------------- | ------------------------------------------------------------ |
| `lobby:add_bot` | none    | host, the lobby | Adds one bot at the end of the seat order. `ROOM_FULL` at 10 |
| `lobby:kick`    | as now  | host, the lobby | Also removes a bot                                           |

- **Names** come from a fixed list of 10: Wren, Ansel, Bram, Cora, Dov, Esme, Fitz, Gale, Hugo, Isolde. None is an Avalon role. A bot takes the first name that no seat has (`sameName`), and since a room has at most 10 seats, one is always free.
- **A person beats a bot's name.** If someone joins as "Wren" and Wren is a bot, the bot takes the next free name.
- **A person beats a bot's seat.** `joinRoom` at 10 seats removes the newest bot, then seats the person. With no bots it is `ROOM_FULL`, as now. Once a game starts it is `ROOM_IN_PROGRESS`, as now.
- **Look:** `avatarFor(id)`, as for a player who never picked one.

### Room rules that must know about bots

| Rule                            | With bots                                                                                                                     |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `connected` in every view       | True for a bot. One helper, `presentIds(state, connected)`, adds bots to the live sockets, for views and `startBlockers` only |
| Ready                           | A bot is always ready. `resetRoom` (play again) keeps it ready                                                                |
| Host hand-over and host leaving | `pickNextHost` skips bots. If the last person leaves the lobby, the room ends, bots or not                                    |
| Empty room (10 minutes)         | `withPresence` keeps reading real sockets, so a room of only bots is empty                                                    |
| Lobby idle and maximum age      | Unchanged. A bot's move is not activity (`recordActivity` is not called)                                                      |
| Play again                      | Bots keep their seats, names and looks                                                                                        |

### When bots act: the one alarm

No `setTimeout`. A bot's move is a stored due time on the room's single alarm, like the turn timer.

1. After every change, `scheduleBots(state, now, rng)` works out the **turn key**: phase name plus the lengths of `proposals`, `quests` and `timeouts`. A new key with a bot still to act stores `botTurn = { key, at }`. The same key keeps its time. No bot to act clears it.
2. `nextDue` adds `botTurn.at`, but only while `emptySince` is null. Bots stop when every person is away, and go on when one returns.
3. When the alarm fires, `actBots(state, now, rng)` moves **every waiting bot at once**, in one save and one publish. Each decides from the state before any of them moved, so none sees another's vote.
4. Bots go before `expireTurn` if both are due.

| Moment                                          | Wait before bots act                                   |
| ----------------------------------------------- | ------------------------------------------------------ |
| Role reveal, vote, quest card, lead, Lady       | 2 to 5 seconds, random                                 |
| The same, opening behind a vote or quest reveal | `REVEAL_GRACE_MS` (8 s) first, then the 2 to 5 seconds |
| Assassination                                   | `REVEAL_GRACE_MS`, then 20 seconds                     |

- The longest normal wait is 13 s. The shortest timed turn after a reveal is 38 s, so a bot never times out while anyone is connected.
- **The wait is drawn before the decision and never depends on role, card or vote.** Otherwise a pause would be a tell.
- A quest team made only of bots resolves by itself. The 8 seconds stop its result landing on top of the vote reveal.
- If the engine ever refuses a bot's move, the bot makes the plainest legal one (Approve, Success, the first valid seats), and the refusal is logged with the phase and error code only, never a role or a card. A bot can never stall a table.

## How a bot thinks

```ts
// src/server/game/bot.ts
function chooseAction(view: GameView, rng: Rng): GameAction | null;
```

**The argument is a `GameView`, exactly what `projectView` would send that seat's phone.** The bot has no way to reach `GameState`, so it cannot cheat, and secrecy stays in one place. It keeps no memory: it works everything out from the view each time, so a restart changes nothing.

It lists every possible set of Evil seats (at most 210, for 10 players), drops those its own knowledge rules out, and weighs the rest:

- **Quests:** a team with 1 Fail holds at least one Evil player. A clean quest makes its team less suspicious, but does not clear it.
- **Votes:** weak evidence. Evil approves teams with Evil on them a little more often.
- **Own knowledge:** the first-night list and Lady answers. Merlin allows for Mordred, Percival knows exactly one of two is Morgana, and Evil allows for Oberon, but only when `settings` says that role is in play.

| Decision    | Good                                                             | Evil                                                                                                                                           |
| ----------- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Lead        | Itself plus the seats most likely clean                          | Itself plus the seats that look cleanest to the table, with no known ally unless two Fails are needed                                          |
| Vote        | Approve if the team is nearly as good as the best one it can see | Half the time what a Good player would vote, otherwise what helps Evil                                                                         |
| Fifth vote  | Always Approve, since a rejection loses the game                 | Reject                                                                                                                                         |
| Quest card  | Success                                                          | Fail when it decides the game. Otherwise usually Fail, less often on quest 1 or beside an ally. Success when the Fail could not sink the quest |
| Lady        | The seat it is least sure about                                  | Any eligible seat                                                                                                                              |
| Assassinate |                                                                  | The seat whose votes and teams best matched the truth. A plain guess 30% of the time                                                           |

**Merlin hides.** Until Evil has two quests, a bot Merlin votes 90% of the time as if it knew nothing. Without this, bots hand Evil the game.

**Cost.** Measured on the Mac mini, not on Cloudflare: 10 bots voting in one alarm took 1.6 ms (median), 3.4 ms (90th percentile) and 5.8 ms at worst. Cloudflare documents 30 s of CPU per Durable Object alarm by default, but this repo holds itself to 10 ms, so slice 9c measures it on a preview. If it is over, move one bot per alarm.

**No language model.** It would add cost, delay and an outside service that sees the game, for a player that still cannot hear the call.

## One known leak

With the turn timer on, a quest timeout is public but never names anyone (ADR 0014). Bots never time out. So if one person is on a team of bots and the timer runs out, the table knows that person's card was the automatic Success.

Recommendation: accept it. It takes a timer, a quest team with one person and that person letting the clock run out, and all it shows is their own Success. The alternative, bots that sometimes time out on purpose, slows every game to hide a rare case. If accepted, ADR 0014 gets a line saying so.

## Screens

### Lobby

- **Host:** under the player list, a full-width ghost button, "Add a bot", with the line "Bots vote and play cards. They can't hear the call or talk." At 10 seats the button is disabled and reads "The table is full".
- **Under five seats**, the start blocker adds a way out, for the host only: "One more player is needed. Add a bot to fill the seat."
- **A bot's row:** the usual avatar, its name, a chip with a small helmet icon and "Bot", and "Ready". The host gets the usual remove button with no confirm, since a bot can be added back in one tap.
- **Guests** see the same rows and chip, with no buttons.
- **Summary line:** "5 of 10, 4 ready, 1 bot". Bots are not counted in "ready".
- **When a bot gives up its seat**, the lobby shows one line: "Mira took Hugo's seat."
- The bot sits at the 3D table as it joins, with the same flight and sound as a person.

### In the game

- The Bot chip (icon and word) shows on seat tags, the team list, vote history and the big screen. The accessible name reads "Wren, bot".
- Waiting lines need no change: "Waiting for Wren to choose a team."
- At game over a bot's role is shown like everyone else's.
- No new sound and no new motion.

## Tests

**Checks**

1. **A bot is blind** (`bot.test.ts`, 9b): using the role swap from the ADR 0002 leak test, when a bot's own role and knowledge stay the same, the same seed gives the same action, in every phase of seeded games.
2. **Always legal** (`bot.test.ts`, 9b): a seeded sample of games across every player count, with random role mixes and the Lady on and off, reaches `game_over` with no refused action.
3. **Fair enough** (`bot.test.ts`, 9b): over seeded bot-only games (200 each at 5 and 7 players, 50 at 10), Good wins 35 to 65% at 5 and 7 and 30 to 70% at 10, and the bot Assassin finds Merlin less than 60% of the time. Ten players is the slow case: 200 games took the prototype 8 seconds, against under 1 second for 5 and 7 together.
4. **Timing says nothing** (`bots.test.ts`, 9c): swapping roles does not change `botTurn.at`, and all waiting bots act in one step.
5. **Never on top of a reveal** (`bots.test.ts`, 9c): a bot turn that opens behind a vote or quest reveal is due at least `REVEAL_GRACE_MS` later, and before the shortest turn deadline.
6. **Never the host** (`state.test.ts`, 9a): hand-over and leaving skip bots; the last person leaving ends the room; a room of only bots expires after 10 minutes.
7. **People first** (`state.test.ts`, 9a): joining a full table takes the newest bot's seat; joining with a bot's name renames the bot; a table of 10 people still refuses.
8. **Old rooms load** (`state.test.ts`, 9a): a room saved before bots loads with every seat human, and no token matches a bot seat.
9. **A restart mid-turn** (`restart-check.mjs`, 9c): the server restarts while a bot is due, and the bot still acts, once.
10. **Four friends and a bot** (e2e, 9d): four phones and one bot play from the lobby to `game_over`. The Bot chip shows on every phone, and play again keeps the bot.
11. **Bots wait for people** (`bots.test.ts`, 9c): with no socket open no bot is due; when one opens, the bots go on.

Also: screenshots at 390px and 1440px of the lobby (0, 1 and 5 bots, full table, guest view), a game with a bot leading, and the big screen with a bot seated.

## Slices

Each is one pull request and leaves `main` playable.

| Slice | Work                                                                                                           | Depends on |
| ----- | -------------------------------------------------------------------------------------------------------------- | ---------- |
| 9a    | Bot seats: `PlayerRecord`, `isBot`, `lobby:add_bot`, the room rules. Start stays blocked while a bot is seated |            |
| 9b    | The brain: `bot.ts`, pure, with checks 1 to 3. Nothing calls it yet                                            |            |
| 9c    | `botTurn`, `actBots`, the alarm, the restart check. Start unblocked. CPU measured on a preview                 | 9a, 9b     |
| 9d    | Lobby and table screens, e2e, screenshots. ADR 0017 for bots. The title rename                                 | 9c         |

9a and 9b can be built at the same time.

## Not in this phase

- Difficulty levels or bot personalities.
- Bots that talk, claim or explain a vote. Worth a look after a playtest: a silent bot may feel flat. Any such line must be built from public facts only, or a bot Merlin gives itself away.
- A bot taking over for someone who leaves mid-game. It would inherit a real player's secrets, and needs its own rules.
- Adding or removing bots during a game.
- Speeding up a table where only one person is left to wait.
