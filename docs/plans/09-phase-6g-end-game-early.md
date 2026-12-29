# Phase 6g spec: the host ends a game early

**Status:** decided by the owner on 21 December 2026. Section 1 was replaced on 29 December 2026: the button moved into a game menu. The server part is issue 279, the client part issue 280.
**Issue:** #269. The checks trace to tests by the tags `@6g-check-N`.
**Prototype:** [Notion: End a game early](https://app.notion.com/p/43e5237bb57d8184b153c42d0f32bb8d). Press "Play it", or find the button and then switch "Who is looking".
**Code read:** at `a59d6e8`: `state.ts` (`resetRoom`, `withPresence`, `clocksHeld`), `room-screen.tsx`, `table-shell.tsx`, `role-screen.tsx`, `controller-screen.tsx`, `lobby-actions.tsx`, `watch-lobby.tsx`, `screen-request-sheet.tsx`, `host-notice.tsx`, `room-client.ts`, `copy.ts`.

## In one line

The host gets an "End game" row in the game menu. After a confirm, every seat goes back to the lobby of the same room, nobody wins, and no role is shown.

## `room:reset` does not do this

`resetRoom` refuses unless the phase is `game_over` and stays that way. Ending early is a **separate request**, `room:end`, for two reasons:

- An End press that crosses the last vote or card on the wire would wipe the finale before anyone saw it.
- A repeated "Back to lobby" that arrives late could kill a game that has just started.

## 1. Where the control lives

In a **game menu**, opened by one "Menu" button that every player has on every game screen. "End game" is the menu's last row, under a solid divider, with the door-and-arrow icon and the line "Takes everyone back to the lobby". Host only, at least 44px high, `aria-haspopup="dialog"`.

The first build put a button on each screen. It sat between the round's history and the turn action, looked like the disabled buttons beside it, and was in the host's face all game for something used rarely. The owner replaced it on 29 December 2026.

| Part            | Below 1024px                                         | From 1024px                                                                                    |
| --------------- | ---------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| The Menu button | 44px round icon button, top right                    | "Menu" pill beside the round panel. On a controller, the icon button at the column's top right |
| The menu        | A bottom sheet with a light scrim, so the turn shows | A small panel under the button, with no scrim                                                  |

| Row                                                           | Who sees it                                                    |
| ------------------------------------------------------------- | -------------------------------------------------------------- |
| Room code, with Copy link (Share link on a phone)             | Everyone                                                       |
| Sound: the switch and the volume                              | Everyone, except on a controller, which is always quiet        |
| Show the table here                                           | Anyone, while a big screen is attached or the switch is on     |
| Rules: opens the guide ([Learn to play](10-learn-to-play.md)) | Everyone                                                       |
| End game                                                      | The host                                                       |
| "Only the host, Wren, can end the game."                      | Everyone else. Players cannot leave a game that is still going |

- The menu replaces the floating Sound pill during a game. The pill stays on the landing page, in the lobby and on the big screen.
- The menu stays open when the phase changes. Escape, a press outside and its close button shut it, and focus goes back to Menu. Escape does not also skip a reveal.
- **Not red:** red already means Evil and Fail.
- **When the row shows:** from role reveal through assassination, including during vote and quest reveals. It goes when the ending takes the screen, where the host already has "Back to lobby". The line for other players goes at the same moment.
- **Secrecy trap:** hide the row on the ending the host is being _shown_, not on the raw view reaching `game_over`. If it vanished with the raw view, the host would learn the game was over before the last cards turned.

## 2. The confirm

The `ScreenRequestSheet` pattern: a bottom sheet on phones, centred from 640px. Mount it beside `ScreenRequestSheet` in `room-screen.tsx`, so a change of phase does not close it.

| Part                             | Exact words                                                                                                     |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Title                            | End this game?                                                                                                  |
| Body                             | Everyone goes back to the lobby and nobody wins. You keep the same room, seats and settings. Roles stay secret. |
| First button, primary, focused   | Keep playing                                                                                                    |
| Second button, ghost, door icon  | End game                                                                                                        |
| Second button while sending      | Ending… (both disabled)                                                                                         |
| If it could not be sent or saved | Couldn't end the game. Check your connection and try again.                                                     |

- Escape and a tap on the backdrop mean "Keep playing", except while sending. Focus goes back to Menu, or to the main heading once the game is gone.
- The game and its turn timer carry on behind the sheet. The words never change with the host's role or the score.
- The failure line is a `role="alert"` with an icon. The sheet stays open and both buttons come back.
- The sheet closes by itself, with no error, if the ending takes the screen or the host role moves. If the server refuses because the game is already over, the sheet stays on "Ending…" until the ending takes the screen: closing sooner would give the result away. Any other refusal is a failure, with the line above, and that line stays if the game then ends behind it.
- Not picked: press and hold for one second. The game uses that for secret moves, and two buttons work the same for thumb, keyboard and screen reader.

## 3. What everyone else sees

| Who                             | At once                                                                                         | Until the next Start                                             |
| ------------------------------- | ----------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Other players                   | The lobby, not ready, same seats. A 5 second notice through `HostNotice`: "Wren ended the game" | Line: "Wren ended the last game early."                          |
| The host                        | The lobby. No notice                                                                            | Line: "You ended the last game early."                           |
| A player who was Away           | Nothing; their seat is kept                                                                     | They come back to the lobby and the same line, with no notice    |
| Away until after the next Start | Nothing                                                                                         | They join the new game as they do today                          |
| Big screen                      | Its join screen. It stays admitted                                                              | "Wren ended the last game early." comes first in its status list |
| Phones used as controllers      | The normal lobby, as other players above                                                        | As other players                                                 |

- **The line** sits at the top of the lobby's pinned foot (`lobby-actions.tsx`), above the reasons Start is waiting: door icon, bold, dashed divider under it. If that player has since left the room: "The last game was ended early."
- Anything held open (role, card, the Lady's answer) closes. A reveal that is playing is cut short. No new sound and no added delay.
- An Away seat blocks Start, as it does today, and the existing copy already explains that.
- If the host role changes in the same update, the early-end notice wins.

## 4. Roles stay secret

**Decided: they stay secret.** Today no role leaves the server before a game ends. If ending early showed them, a host could end a game just to look. Showing them would also need a new screen, which is out of scope. Friends can still tell each other out loud. The prototype's "Listed" switch shows the other choice.

## 5. If the host is Away

- **No big screen:** the 60 second hand-over is enough. The new host gets the button with the role. No change.
- **Big screen in use:** the hand-over is paused on purpose (`clocksHeld`, ADR 0016), so if the host leaves for good, nobody can end the game. There is a way out: close the big screen, wait 60 seconds, the role passes, and the new host ends the game. **Decided: the rule stays as it is**, because the group is in one room and can usually just wake the host's phone.

## 6. Is it logged?

Only the lobby line, until the next Start. No win or loss, no history. Naming the host is on purpose: it is public, and it makes quitting a lost game visible.

This needs one small public field on the room and both lobby views, `endedEarlyBy: PlayerId | null`. An early end sets it, Start clears it, and rooms saved before this change read as `null`.

## Accessibility and motion

- 44px targets, icon plus words everywhere, tokens only (no new colours). The notice is the existing polite status region, so the lobby line is plain text and is not announced twice.
- The sheet and notice reuse their current motion and reduced-motion rules. Nothing new moves.

## Docs to change with the build

- `docs/architecture.md`: the lines that say a host cannot abort a game and that the lobby has no recap of the last one. The first also says players can `room:leave` mid-game, which the code refuses.
- `GLOSSARY.md`: add "End game"; "Play again" stays game-over only.
- `.claude/rules/game-rules.md`: the event list and phases.
- A short ADR, because this reverses the "no mid-game abort" decision in issue 22.

**Checks**

1. (server) The host's `room:end` during each of role reveal, team building, team vote, quest, lady and assassination returns the room to the lobby with the same code, seats, order, host, settings and admitted big screens, and every seat not ready.
2. (server) `room:end` from a guest or a big screen is refused, and the game carries on unchanged.
3. (server) `room:end` in the lobby or at `game_over` is refused and changes nothing. `room:reset` is still refused before `game_over`.
4. (server) After an early end, no message to any player or big screen holds another player's role, an unrevealed vote or a quest card.
5. (server) An early end sets `endedEarlyBy` in every lobby view and the watch lobby view. The next Start clears it, a normal "Back to lobby" leaves it `null`, and an older saved room loads with `null`.
6. (server) With a turn timer running, an early end removes the deadline and no timeout fires later. The lobby's idle clock starts from the early end.
7. (server) After a server restart, a room that was ended early is still in the lobby with its line (`restart-check.mjs`).
8. (server) With no big screen, a host who is Away for 60 seconds is replaced, the new host can end the game, and the old host is refused.
9. (client) At 390px and 1440px, on the table, the role screen and the controller, "End game" is in the host's menu and nowhere on the screen itself. No guest and no big screen ever has it; a guest's menu names the host instead.
10. (client) The Menu button and the "End game" row are in view without scrolling and at least 44 by 44 px at both widths. The close button, a press outside and Escape each shut the menu and return focus to Menu.
11. (client) "End game" opens the confirm with the exact words above and focus on "Keep playing". "Keep playing", Escape and the backdrop each close it, send nothing, and return focus.
12. (client) Confirming sends one request even on a double tap, shows "Ending…" with both buttons disabled, then the lobby with "You ended the last game early." and no notice.
13. (client) If the request fails, the sheet stays open with the failure line announced, and a second try works. If it was refused because the game is already over, check 15 applies instead.
14. (client) The confirm stays open across an ordinary phase change. It closes without an error when the ending takes the screen or the host role moves.
15. (client) When the last vote or card ends the game, "End game" and an open confirm, even one the server has refused, stay until the ending is shown, so they give nothing away before the reveal.
16. (client) Another player lands in the lobby with the notice "Wren ended the game", then the line, which stays after the notice goes and disappears at the next Start.
17. (client) A player who was Away comes back to the lobby with the line and no notice. If the named player has left, the line reads "The last game was ended early."
18. (client) With a big screen attached, it returns to its join screen still admitted, with the early-end line first, and controllers show the lobby.
19. (client) With reduced motion on, the sheet and the notice appear without sliding.

## Owner decisions

1. **Roles stay secret when a game is ended early.** Showing them was the other choice.
2. **With a big screen attached, the host rule in ADR 0016 stays as it is.** If the host is gone for good, the group closes the big screen, waits 60 seconds, and the new host ends the game. Letting any player end the game when the host is Away was the other choice.
3. **This replaces "no mid-game abort" from issue 22.** Recorded in ADR 0017.
