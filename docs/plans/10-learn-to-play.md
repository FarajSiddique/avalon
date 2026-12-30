# Learn to play: the guide, role tips and a practice table (21 December 2026)

Status: build order decided with the owner on 21 December 2026. Nothing here is built. The guide and the role tips stand alone. The practice table needs [Bots at the table](09-bots.md). Sources: `src/shared/roles.ts`, `src/shared/constants.ts`, `.claude/rules/game-rules.md`, `start-form.tsx`, `lobby-screen.tsx`, `role-peek.tsx`, `role-face.tsx`, ADR 0002 (secrecy).

The title avoids "Phase 10 spec" until the last slice, for the reason given in the bots spec.

Goal: someone who has never played can open a friend's link, understand the game in about two minutes, and not hold up the table. Someone alone can play a whole game before game night.

**Practice table**: a room where every other seat is a bot. It is a way of using a room, not a kind of room or a setting. _Avoid_: tutorial mode, single player. (Goes into `GLOSSARY.md` with slice 10c.)

## Why three parts

| Part           | When it helps                        | What it answers                   |
| -------------- | ------------------------------------ | --------------------------------- |
| The guide      | Before a game, or waiting in a lobby | How does this game work?          |
| Role tips      | During a game, on your own phone     | I'm Percival. What do I do now?   |
| Practice table | Alone, before game night             | What does a real round feel like? |

There is no scripted walkthrough with fixed roles and moves. It would need a second, fake game flow to maintain, and a real game against bots teaches the same thing.

## Decisions

The owner decided the order on 21 December 2026: the guide and role tips before launch, then practice after bots. The guide and tips are small and need no server work.

These three are this spec's own choices. The owner confirmed choice 3 on 29 December 2026. The owner has not been asked about the other two separately, so check them when the build issues are written.

| #   | Question                          | Choice                                                                                                                        |
| --- | --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| 1   | Does practice start in the lobby? | Yes, with four bots seated and Start ready. One more tap, but no special path, and it teaches the lobby                       |
| 2   | Can a learner pick their role?    | Not at first. It means rigging the deal, which must never be possible with friends at the table                               |
| 3   | Are role tips on in real games?   | Yes, for everyone, inside the held role card. Nobody else can tell who reads them. Confirmed by the owner on 29 December 2026 |

## Part 1: the guide

### Where it is

- **`/how-to-play`**, a page of its own, so it can be linked in a group chat. Plain text and icons, rendered on the server and readable without WebGL. It must stay inside the 10 ms CPU budget, so it has no 3D and no large drawings.
- **The landing page:** a "How to play" link under the title.
- **The lobby:** a "How to play" row under "Your look", for host and guests. It opens the same guide in a sheet, so nobody leaves the room.
- **During a game:** a "Rules" row in the game menu, for every player, on the table, the role screen and the controller. It sits directly above "End game", or above the line that names the host, and stays when the ending is shown. It closes the menu and opens the guide; closing the guide gives focus back to Menu. Nothing is sent to the server, and nobody can see that someone opened it.

### What it says

One scrolling page with six short sections. The copy below is the starting text.

1. **The idea.** "Good and Evil sit at the same table. Good wins by completing three quests. Evil wins by sinking three. Evil players know each other. Most Good players know nothing."
2. **A round.** "The leader picks a team. Everyone votes on it at the same time. If it passes, the team goes on the quest. Then the lead moves to the next player."
3. **The vote.** "More than half must approve. A tie fails. Five rejected teams in a row and Evil wins, so don't reject forever."
4. **The quest.** "Each player on the team secretly plays Success or Fail. Good must play Success. Evil may play either. One Fail sinks the quest. You see how many Fails were played, never who played them." With 7 or more players it adds: "Quest 4 needs two Fails to sink."
5. **The roles.** One row per role: name, Good or Evil (icon and word), and its `summary` and `knowledge` from `ROLES`.
6. **The last twist.** "Merlin knows who is Evil. If Good completes three quests, the Assassin gets one guess at who Merlin is. If they are right, Evil wins after all. So Merlin has to help without being noticed."

Then a table of team sizes, and a short "Talk!" note: "Everything you say is allowed, including lies. Just don't show anyone your screen."

- **Numbers come from code.** Team sizes, Good and Evil counts and the two-Fail quest are read from `src/shared/constants.ts`, and roles from `ROLES`. No number is typed into the copy where a constant exists.
- **Inside a room it fits the room.** The sheet shows only the current player count's row and only the roles in `settings`, and adds the Lady and the turn timer only when they are on. On `/how-to-play` it shows everything, with optional rules marked "optional".
- The room's version reads only `players.length` and `settings`, which are public. It never reads `you`, so it looks the same for everyone at the table.

## Part 2: role tips

One line inside the "Your role" card, **only while it is held**, saying what this role could do in this phase.

| Role          | Picking or voting on a team                                        | On a quest                                  | Assassination                                       |
| ------------- | ------------------------------------------------------------------ | ------------------------------------------- | --------------------------------------------------- |
| Merlin        | "Steer the table away from Evil, but don't be right every time."   | "Play Success."                             | "Stay calm. Don't react to the names they mention." |
| Percival      | "Watch your two names. The one who helps Good is probably Merlin." | "Play Success."                             | "Act like you could be Merlin."                     |
| Loyal Servant | "Look at who was on failed quests, and who approved those teams."  | "Play Success."                             | "Act like you could be Merlin."                     |
| Assassin      | "Get Evil onto the team. Notice who seems to know too much."       | "Fail sinks the quest. Success buys trust." | "Who kept avoiding Evil without saying why?"        |
| Minion        | "Get Evil onto the team without looking eager."                    | "Fail sinks the quest. Success buys trust." | "Tell the Assassin who you suspect."                |
| Mordred       | "Merlin can't see you. Act like a loyal knight."                   | "Fail sinks the quest. Success buys trust." | "Tell the Assassin who you suspect."                |
| Morgana       | "Percival thinks you may be Merlin. Act like it."                  | "Fail sinks the quest. Success buys trust." | "Tell the Assassin who you suspect."                |
| Oberon        | "You're Evil, but alone. Work out who else is."                    | "Fail sinks the quest. Success buys trust." | "Tell the Assassin who you suspect."                |

- When the quest needs two Fails, the Evil quest tip becomes "This quest needs two Fails. Yours alone won't sink it."
- A player who is not on the quest gets no quest tip.
- During the Lady, the holder gets "Pick someone you're unsure about. Only you see the answer, and you can lie about it." Nobody else gets one.
- Morgana's tip shows only when Percival is in the game. Otherwise she gets the Minion's.
- Percival's team tip changes when Morgana is not in the game, because he then sees only Merlin: "You know who Merlin is. Follow their lead without pointing at them."
- **Secrecy.** `roleTip(view)` is a pure function whose result is mounted only inside the revealed `RoleFace`, so it follows the existing hold, blur and phone-lock rules. The "Your role" button never changes: no badge, dot or "new tip" mark, because a neighbour could read it. Nothing is announced by a live region.
- Tips are fixed text by role and phase. They never point at a player.

## Part 3: the practice table

### Getting in

The landing page has a second action under "Create a room": **"Practice with bots"**, with the line "Play a full game on your own. About 10 minutes." (Time it in slice 10c, and correct the line.)

- It uses the same name field and the same `createRoom` server function, with `practice: true`. The room is created with `MIN_PLAYERS - 1` bots already seated.
- The player lands in the ordinary lobby as host, with Start ready.
- The flag is not stored. From here it is a normal room: a friend can join before Start, the host can add bots or roles, and play again returns to the same table.

### What is different at a practice table

A client-side check: every other seat has `isBot`. The server does not know or care.

- **Coach notes.** The first time each phase comes up, the step panel opens with one short note above it. Each shows once per device (`avalon:coach-seen`) and closes with "Got it" or when the phase changes.

  | First time at      | Note                                                                                                        |
  | ------------------ | ----------------------------------------------------------------------------------------------------------- |
  | Role reveal        | "Hold the card to see your role. It hides when you let go, so nobody can peek."                             |
  | You lead           | "You're the leader. Tap players to build a team, then propose it."                                          |
  | Someone else leads | "The crown shows who leads. They pick this team."                                                           |
  | Vote               | "Would you trust this team? Everyone's vote is shown at once."                                              |
  | Vote result        | "Now you know how everyone voted. It's your best clue."                                                     |
  | Your quest card    | "Play a card in secret. Only the number of Fails is shown."                                                 |
  | Quest result       | "One of this team played Fail. Remember who was on it." or "No Fails. That doesn't prove they're all Good." |
  | Assassination      | "Good finished three quests. Now the Assassin guesses who Merlin is."                                       |

- **Notes are the same for every role.** They use only public facts, so a learner who shares their screen gives nothing away. Anything about the player's own role is in the held role card.
- The Fail line uses the real count: "Two of this team played Fail."
- A "Show tips again" button in the table's sheet clears `avalon:coach-seen`.
- **At game over**, a practice table adds: "Ready for the real thing? Create a room and send your friends the link."

Everything else is the real game: the same screens, reveals, timings and rules.

## Accessibility

- The guide uses real headings and tables, and works at 390px and 200% zoom with no sideways scroll.
- The sheet takes focus on opening and gives it back on closing. Escape closes it.
- Coach notes are ordinary text before the step's controls in reading order. They never take focus or cover a button, and are announced once, politely.
- Good and Evil always have an icon and a word. Touch targets are at least 44 by 44 px.

## Tests

**Checks**

1. **The guide matches the rules** (unit, 10a): every number in the rendered guide equals its constant, for 5 to 10 players, and every role in `ROLES` has a row.
2. **It fits the room** (unit, 10a): with 7 players, Percival and Morgana, the sheet shows only those roles and the 7-player row, and is identical for every seat.
3. **It opens everywhere** (e2e, 10a): from the landing page, the lobby and mid-game, the guide opens, closes and returns focus, and the room socket sends nothing.
4. **Tips only while held** (e2e, 10b): no tip is in the page at rest, it shows while held, and it is gone on release, on blur and when the tab is hidden.
5. **Every role has its tips** (unit, 10b): every role has a tip in each phase the table above gives it, the two-Fail quest swaps the Evil tip, and no tip contains a player's name.
6. **The button gives nothing away** (unit, 10b): the "Your role" button's markup at rest is the same for every role and phase.
7. **One tap to a table** (e2e, 10c): "Practice with bots" lands in a lobby with four bots and Start enabled.
8. **A whole game alone** (e2e, 10c): one phone and four bots play from the landing page to `game_over`.
9. **Notes once, and only in practice** (e2e, 10c): each coach note shows once, a reload does not repeat it, and a game with a second person shows none.
10. **Notes are public** (unit, 10c): the note for a phase is identical for every role.

Also: screenshots at 390px and 1440px of the guide (page and sheet), a tip while held, each coach note, and the landing page. CPU for `/how-to-play` on a preview, with its 90th percentile at 10 ms or less.

## Slices

| Slice | Work                                                                         | Depends on |
| ----- | ---------------------------------------------------------------------------- | ---------- |
| 10a   | The guide: `/how-to-play`, the sheet in the lobby and game, the landing link |            |
| 10b   | Role tips in the held role card                                              |            |
| 10c   | "Practice with bots", coach notes, the game-over line. The title rename      | 9d         |

## Not in this phase

- Choosing your role in practice. The most likely next step, since Merlin and the Assassin are the hardest to learn. It would need the server to refuse it whenever a second person is seated.
- A coach that judges moves ("that was a risky vote"). Bots' own reasoning could feed one later.
- Video, voice-over or translated guides.
- Saved practice results or progress. There are no accounts.
