# Phase 4 spec: the end of the game (Guinevere, 6 December 2026)

Status: proposal for Merlin and the owner to turn into a build issue for Percival. Built on `main` at `97e7e47`, with `GameView` from `src/shared/views.ts`, `docs/architecture.md` ("Phase 4" and "Back to lobby" under Player identity), `.claude/rules/game-rules.md` ("Assassination"), `docs/design-system.md` (End of game moments, cues), and PRODUCT.md. It uses the same rules as the Phase 3 spec (`2026-12-06-phase-3-game-screens-spec.md`): the view drives everything, the reveal layer, waiting names, the turn line, away markers and accessibility.

Goal: every game ends on screen. The Assassin names a player, every role is revealed, and the host takes everyone back to the lobby. After this lands, the Phase 3 holding panel and the Starlit prototype are deleted.

## The remote-play question: how does Evil confer without outing themselves?

**My answer: they don't need to stay hidden, and the app should say so.** Once Good has won three quests, nobody has a move left except the Assassin. Being known as Evil costs Evil nothing at this point. The rules expect it ("Evil may talk it over out loud", `game-rules.md`). The only secret that still matters is Merlin, and the real risk on a call is Merlin giving himself away by arguing or reacting.

So the design:

1. **Everyone's waiting screen invites open talk,** with the same words on every phone: "Evil may now talk it over out loud. The Assassin has the final say." Evil players can say "I'm Evil" on the call, and the Assassin can say who they are. Allies know each other (`allyIds`) but not which ally is the Assassin, so the Assassin speaking up is the natural first move.
2. **The app itself still reveals nothing.** Non-Assassin phones get `{ name: "assassination" }`, with no Assassin, no candidates and no seat highlighted. The server is right to keep that private: the view contract says no role reaches a client before game over, and a player choosing to speak is different from the app telling. A Good player's screen and an Evil ally's screen are identical.
3. **No Evil-only chat, back channel or "confer" button.** It isn't needed (the call is the channel). It would also leak who is Evil through presence, typing or timing, which breaks principle 1, "Secrets are sacred".
4. **One fairness line for Good,** on the same screen: "Good, keep a straight face." Merlin's poker face is the whole point of this moment, and first-timers may not know it (principle 2, teach while playing).

Groups that want more secrecy can confer however they like outside the app. The app doesn't need to support that for launch.

---

## Screens and states

### 1. The assassination

| Viewer                      | State                                                                                                                                                                                       | Reads                                                                      |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| The Assassin, nobody picked | The step panel holds the Candidates list: one 44px row for each `candidateIds` player, with their name and look. Tapping a figure or tag also selects                                       | `phase.assassinId === you.id`, `phase.candidateIds`, `players`             |
| The Assassin, one picked    | That row is marked "Named" with a target icon, and the dashed coral ring sits on their figure on this phone only. The button reads "Name Kay as Merlin". Tapping another row moves the pick | local `pickId`                                                             |
| The Assassin, confirming    | The button needs a press-and-hold of 1 second (a ring fills), which then sends `assassinate`. The wording is the confirmation. There is no dialog                                           | `useHoldToReveal` or the same press pattern; keyboard: hold Space or Enter |
| The Assassin, sent          | "Your guess is in." The next view is game over                                                                                                                                              | `ack`, then `phase.name === "game_over"`                                   |
| Everyone else               | The waiting screen, identical for Good and Evil: no seat highlighted, no names, a slow waiting ring on the fire. "Your role" stays available behind its hold                                | `phase.name === "assassination"` and no `assassinId`                       |
| Anyone, Assassin away       | Nothing extra. The game waits, and the Assassin's seat gets the usual away marker. No name is singled out                                                                                   | `players[].connected`                                                      |

**Why hold to confirm.** The guess decides the game and can't be undone. A stray tap in a dim room shouldn't end it. The hold matches the role card's gesture, so it doesn't need explaining.

**Privacy notes**

- The aim ring is drawn only on the Assassin's phone, from local state. Nothing is sent until the confirm.
- The candidates include Oberon (`game-rules.md`). The list is shown as sent, never filtered on the client.
- The tab title is the same for every viewer ("The Assassin is choosing · Avalon"). The Assassin gets no "your turn" title: that would put their role in the tab bar of a shared screen. This is the one exception to the Phase 3 remote-play point 4.

### 2. Game over

| State                                                      | What it shows                                                                                                                                                                                                                                                               | Reads                                           |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| Verdict                                                    | The ending plays (dawn for Good, eclipse for Evil). Then the title "Good wins" (shield) or "Evil wins" (dagger), and one line explaining why (copy below)                                                                                                                   | `phase.winner`, `phase.reason`                  |
| Assassin's strike (only for the two assassination reasons) | The ring snaps solid on the named seat before the verdict                                                                                                                                                                                                                   | `phase.assassinTargetId`                        |
| Roles revealed                                             | Every tag gets its role name with a shield or dagger and the word Good or Evil. The step panel lists the roles by side: "Good: Wren (Merlin), Ansel, Mira." / "Evil: Kay (Assassin), Tobias." Loyal Servants and Minions are shown by name only, under their side's heading | `phase.roles`, `players`, the `ROLES` catalogue |
| Your line                                                  | "You were Merlin. Good wins." or "You were the Assassin. Evil wins."                                                                                                                                                                                                        | `you.role`, `phase.winner`                      |
| Quest track                                                | Stays as it ended, with the score                                                                                                                                                                                                                                           | `quests`, `score`                               |
| Vote history                                               | Stays available, so the table can go back over the game together                                                                                                                                                                                                            | `proposals`                                     |
| Host                                                       | The "Back to lobby" button (primary)                                                                                                                                                                                                                                        | `you.isHost`                                    |
| Guest                                                      | "Waiting for Wren to take everyone back to the lobby." The secondary button is "Leave room"                                                                                                                                                                                 | `players` (host's name), `room:leave`           |
| Host away                                                  | The existing hand-over runs (after 60s). The existing notice says "You are now the host" or "Sam is now the host", and the button moves to the new host                                                                                                                     | `players[].isHost`                              |
| Reset refused                                              | Shows the refusal message the way a refused kick does. The next view puts the screen right                                                                                                                                                                                  | `ack` error (`NOT_HOST`, `NOT_ALLOWED`)         |

The roles are no longer secret, so there is no hold: `game_over` is the only phase where `roles` is sent.

**Reveal layer.** Game over is always reached through a reveal from Phase 3 or from the strike:

- After three fails, the quest reveal card plays, its "Continue" closes it, and then the ending plays.
- After five rejections, the vote reveal plays first in the same way.
- After the assassination, the strike plays, then the ending.

A phone that loads or reconnects into `game_over` shows the end state: verdict, roles and score, with no ending animation.

### 3. Play again (`room:reset`)

| Step                         | What happens                                                                                                                                | Reads                                      |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| Host presses "Back to lobby" | Sends `room:reset`. A single tap: the game is already over, and nothing is lost that the table can't see on the screen first                | `you.isHost`, `phase.name === "game_over"` |
| Every phone                  | Moves to the lobby with the next view. Seats, names, looks, order, host and settings are kept. Every ready is cleared. Away seats stay away | the next `LobbyView`                       |
| Camera                       | Flies from the table to the lobby framing (1.2s). Under reduced motion or on a direct load it cuts                                          |                                            |
| Lobby                        | Exactly the Phase 1 lobby. The waiting line reads "Waiting for Ansel, Kay… to ready up." "Your look" can be changed again                   | `LobbyView`                                |

The architecture has no "last game" recap, and I agree. The table talks it over on the game-over screen before the host presses the button, and the copy nudges that.

### 4. Removals when this lands

- The Phase 3 holding panel for `assassination` and `game_over`.
- The `lady` phase is never entered by the engine until Phase 5 (`finishQuest` goes straight to `team_building`). Keep one neutral fallback for it, the same for every viewer, with no seat or name, so the type stays exhaustive. Phase 5 replaces it.
- The Starlit prototype, as listed under Phase 4 in the architecture (`src/routes/design`, `src/design`, `e2e/design.shots.ts`, the prototype tests in `e2e/game.e2e.ts`, `docs/design/screenshots/starlit`). Before deleting, move anything Phase 3 or 4 still imports from it into `src/components`.

---

## Copy

**Assassination: everyone except the Assassin**

- Eyebrow: "The last chance". Title: "The Assassin is choosing".
- Body: "Good completed three quests. Now the Assassin gets one guess at Merlin. Name him, and Evil wins."
- Note: "Evil may now talk it over out loud. The Assassin has the final say. Good, keep a straight face."
- Status: "Waiting for the Assassin." No name is shown.

**Assassination: the Assassin**

- Eyebrow: "For your eyes only". Title: "Name Merlin".
- Body: "Good completed three quests. Guess who Merlin is. Get it right and Evil wins."
- Note: "Talk it over with your allies on the call first. You have the final say."
- List label: "Candidates". The chip on the picked row: "Named".
- Button: "Name Kay as Merlin". Hint: "Press and hold to confirm." Before a pick, the button is disabled and reads "Choose a player".
- After sending: "Your guess is in."

**Game over: verdict lines**

| `winner` and `reason`       | Title     | Line                                                         |
| --------------------------- | --------- | ------------------------------------------------------------ |
| good, `merlin_survived`     | Good wins | "The Assassin named Kay. Merlin was Wren, and stays hidden." |
| evil, `merlin_assassinated` | Evil wins | "The Assassin named Wren, and Wren was Merlin."              |
| evil, `three_quests_failed` | Evil wins | "Three quests failed."                                       |
| evil, `five_rejections`     | Evil wins | "Five teams were rejected in a row."                         |

- Your line: "You were {role}. {Good / Evil} wins." For example, "You were a Loyal Servant of Arthur. Good wins."
- Roles heading: "Every role".
- Host button: "Back to lobby". Hint: "Same seats. Everyone readies up again."
- Guest: "Waiting for Wren to take everyone back to the lobby." Secondary button: "Leave room".
- Tab title: "Good wins · Avalon" or "Evil wins · Avalon".

---

## Motion and sound (design system "End of game" moments and cues)

| Moment                  | Who sees it                                               | What moves                                                                                            | Cue                      | Reduced-motion still                                   |
| ----------------------- | --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ------------------------ | ------------------------------------------------------ |
| The assassination opens | Everyone                                                  | The camera rises to an even view of the whole table (1.2s). The waiting ring breathes on the fire     | none (keeps the silence) | Cut. Ring still                                        |
| The Assassin choosing   | Assassin only                                             | The dashed coral ring moves to the picked seat (320ms)                                                | `assassin-aim`           | Ring on the picked seat                                |
| The confirm hold        | Assassin only                                             | The ring fills over 1s on the button                                                                  | none                     | A filled-state label "Hold…" with the progress as text |
| The strike              | Everyone, at game over, for the two assassination reasons | The ring appears on `assassinTargetId` and snaps solid (420ms)                                        | `assassin-strike`        | The ring solid on the named seat                       |
| Good wins               | Everyone                                                  | Dawn rises (1.8s), the stars pale, a few falling stars, the verdict at 1.2s                           | `good-wins`              | Dawn and title shown                                   |
| Evil wins               | Everyone                                                  | The stars go out (600ms, 14ms apart), the eclipse (1.1s), the coral ring at 1.2s, the verdict at 1.3s | `evil-wins`              | Eclipse and title shown                                |
| Roles turn over         | Everyone                                                  | All tags turn in the same frame after the verdict (160ms out, 240ms in)                               | `votes-turn` (reused)    | Roles shown                                            |
| Back to the lobby       | Everyone                                                  | The camera flies to the lobby, and the ready rings appear                                             | none                     | Cut                                                    |

- Rings are coral only alongside the target icon and the word "Named". Colour is never the only signal.
- A tap anywhere skips the ending on that phone only.
- The ending is under 3 seconds, and no input is blocked.

---

## Done when (evidence)

**Screenshots at 390×844 and 1440×900**, plus reduced-motion stills of each, 400ms after open:

1. The assassination as the Assassin: nothing picked, one picked, mid-hold.
2. The assassination as a Good player and as an Evil ally (fixed seed). These two must be pixel-identical apart from the figures' idle sway.
3. Game over for each of the four reasons, as host and as guest.
4. Game over after a reload, at the end state.
5. The host-away hand-over notice at game over.
6. The lobby after reset, with seats kept and readies cleared.

**Videos at 390px**

- The assassin's pick and confirm hold, then the strike and the Evil win, from the Assassin's phone and from a Good phone side by side.
- A Good win, from the last quest reveal through the assassination's wrong guess to the dawn.
- An Evil win by three fails.
- Back to lobby from the host's phone, with a guest phone following.

**Checks (e2e)**

- Good and Evil wins (from the architecture): a five-player game with a fixed seed that reaches `merlin_survived`, and one that reaches `three_quests_failed` or `merlin_assassinated`.
- During the assassination, no non-Assassin page's DOM contains the Assassin's name in any role context, a candidate list, or a "Named" chip. The DOM of a Good phone and an Evil ally's phone is identical except for player-specific "Your role" content, which is unmounted.
- The tab title during the assassination is the same on every phone.
- `room:reset` from a guest is refused (`NOT_HOST`). From the host, every phone shows the lobby with the same seat order and no one ready.
- After the prototype is deleted, `/design/starlit` is not found, and `pnpm build` and every e2e still pass.

---

## Cut for launch

- A "last game" recap or stats in the lobby (the architecture already says none).
- Per-role end-game art (constellations on the verdict): tags with the role name and icon are enough.
- Any Evil-only chat or confer tool (see the remote-play answer).
- An Assassin time limit or turn timer.
- Spectator or shared-screen versions of the endings (Phase 6, after launch).
- A confirmation dialog for "Back to lobby" (the game is over, and nothing is lost).
- The Lady of the Lake result in the game-over summary (Phase 5).
- A replay of the ending for late phones (they land on the end state).

## Open questions for the owner

1. The remote-play answer: the app invites Evil to talk openly on the call, with no in-app back channel. Agree?
2. A 1-second hold to confirm the Assassin's guess, rather than a single tap. Agree?
3. "Good, keep a straight face": keep this nudge, or leave table etiquette to the group?
