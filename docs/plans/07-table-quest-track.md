# Table quest track: quest moons and the rejection track on the Star Table (15 December 2026)

Status: agreed design, ready to turn into a build. Built on `main` at `a206142`. Settled in a grilling session with the owner. Terms are in `GLOSSARY.md` (Quest, Quest track, Quest moon, Rejection track). Sources: `GameView` in `src/shared/views.ts`, `src/server/game/engine.ts` (where `rejections` changes), `src/components/table/table-screen.tsx` (the held-back `quests` and `rejections` the panel reads), `src/components/table/timelines.ts`, `src/components/table/use-table-reveal.ts`, `src/components/three/scenes/table-play.ts`, `table-shots.ts`, `round-table.ts`, `ending-view.ts`, ADR 0008 and ADR 0009.

Goal: during a game the table shows the game's public history, not just the campfire. The five **quest moons** and the **rejection track** sit on the tabletop, and a quest's cards fly into its moon when it resolves, so the table takes part in the game. The side panel's quest track stays as it is and remains the accessible source of truth.

## What the view gives us

Everything needed is already public and already on the client. **No server, protocol or projection change.**

- `view.quests[i]`: `teamSize`, `failsRequired` (1 or 2), `status` (`upcoming`, `current`, `success`, `fail`), `failCount` once decided.
- `view.rejections`: 0 to 5. It goes up when a team is voted down **and** when a leader runs out of time (`team_building` timeout in `engine.ts`), and resets to 0 when a team is approved.
- The scene must be fed the **held-back** values `TableScreen` already computes for the panel (`quests` / `rejections` around `table-screen.tsx:631`, driven by `reveal.settled`, `reveal.pipped`, `reveal.tallied`), never raw `view.quests` or `view.rejections`. Otherwise a moon lights before its cards flip, or a pip fills before the vote is shown.

## Layout on the table

Each phone draws its own camera from behind its own seat. The moons are placed **per phone**, relative to that phone's `youAzimuth()`, the same way the card arc already is.

| Thing                      | Where                                                                                                                                                     | Starting values (tune in captures)   |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| Fire                       | Centre, stones at about r 0.8                                                                                                                             | existing                             |
| Wait ring                  | r 1.25                                                                                                                                                    | existing                             |
| Quest card arc (your side) | r 1.4 to 2.7, centred on `youAzimuth()`                                                                                                                   | existing                             |
| **Rejection track**        | Five small stones in a short row on the **far** side, between the fire and the moons, centred on `youAzimuth() + π`                                       | about r 1.7                          |
| **Quest moons**            | Shallow arc on the **far** side, centred on `youAzimuth() + π`, Quest 1 to 5 reading left to right from your camera, each disc turned to face your camera | about r 2.35, disc radius about 0.28 |
| Inlay ring, tabletop rim   | r 2.86, r 3.59                                                                                                                                            | existing                             |

Why the far side: on a phone your own figure and the bottom sheet hide the near rim, and the card arc already uses your side. Nothing on the far side competes with the cards, and the moons lie flat, so they never hide a figure.

## Quest moon states

On a 390px phone the table is about 150 to 250px wide, so a moon is about 15 to 25px. Shape and glow must carry the meaning; small text only adds to it. Meaning never rests on colour alone (design-system rule).

| State                    | Look                                                                         |
| ------------------------ | ---------------------------------------------------------------------------- |
| To come (`upcoming`)     | Dim disc, team size engraved as a numeral                                    |
| Now (`current`)          | Same disc lit brighter, numeral lit. **Static**, no pulse                    |
| Success                  | Gold disc with a check sigil (numeral gives way to the sigil)                |
| Fail                     | Red disc, cracked, with a cross sigil                                        |
| Needs two fails          | Double rim, in every state, on the quest where `failsRequired === 2`         |
| Never played (game over) | Sinks to a dark, empty disc with no numeral, so the decided quests stand out |

Fail counts are **not** drawn on the table. They stay in the panel.

**Finishes.** The moon's rim uses the current finish's inlay metal (Starfall gold, Moonwell silver, Briarwood walnut) and follows the Gold inlay setting. The success and fail colours and sigils are the same on every finish, so results read the same on every phone. Colours come from palette tokens (`--success`, `--fail`, `--art-*`), not raw values.

## Rejection track states

Five hollow stones. Filled is a shape (an ember in the stone), not just a colour.

| Moment                 | Look                                                                                  |
| ---------------------- | ------------------------------------------------------------------------------------- |
| 0 to 3 filled          | Hollow stones, filled ones hold an ember                                              |
| 4 filled               | The 5th, empty stone is lit as a warning. **Static**                                  |
| Rejected vote          | The next stone fills on the vote reveal's `pip` mark (`REVEAL_TIMELINE.pip`, 1.35s)   |
| Leader ran out of time | The next stone fills when the lead notice shows                                       |
| Team approved          | All stones clear (on `tallied`, when the panel's count clears)                        |
| Five-rejection loss    | The 5th stone fills with the usual pip motion, then the ending plays as it does today |

## The resolution moment (quest reveal)

Today, in `RESULT_TIMELINE`, cards turn by 1.70s, `outcome` is at 2.05s (the panel's moon settles), `score` at 2.20s, `end` at 2.95s, and the camera holds the `cards` shot for the whole reveal. From the cards shot, the far-side moon is out of frame.

New behaviour, with **the same total length and every #195 sound cue on its existing mark**:

1. At `outcome` (2.05s) the shot changes from `cards` to `table`, so the camera eases back while the cards rise.
2. From `outcome`, the face-up cards lift, gather and fly across the fire into the current quest's moon.
3. At a new mark `landed` (about 2.75s, before `end`), the cards are gone and the moon lights gold or cracks red.

The panel still settles at `outcome` as today. The table moon lands about 0.7s later because the cards have to get there. The table only follows the panel and never runs ahead of it.

## Lifecycle

- **Lobby:** no moons, no stones.
- **Game start:** the moons and stones rise out of the tabletop when the game view first arrives (from the role reveal onward).
- **During play:** always on the table in every game shot. They may be partly out of frame in close shots (`team`, `named`, `merlin`), which is fine.
- **Game over:** they stay through the end screen as the final record. Unplayed quests go dark. No extra ending beat: the existing ending, Merlin close-up and eclipse keep the spotlight.
- **Play again:** they sink back into the table as the room returns to the lobby.
- **Direct load or reconnect mid-game:** draw the current state at once. No rise, no sweep, no pip fill (same rule as the other reveals, ADR 0008 and ADR 0009).

## Motion

Motion only on change: rise, card sweep, light up or crack, pip fill, clear, sink. Nothing loops, so the moons and stones add no ambient frames and stay compatible with #214 (draw only when the scene changes). Under `prefers-reduced-motion` and on the lite tier, every change cuts straight to its end state. Each new animated input must follow ADR 0008's "stable inputs" rule: key the play on values (quest statuses, rejection count), not on fresh arrays, so a room message that changes nothing does not redraw.

## Interaction and accessibility

- **Look only.** No tap or hover on moons or stones: at phone size they are far below the 44px target, and hit areas near the fire would clash with picking players for a team.
- The scene stays decorative. The panel's quest track and the existing reveal text say everything the moons show, so no new screen-reader text is added.

## Sound

No new sounds. The existing quest and vote cues stay on their marks.

## Build notes

- `TablePlay` (`src/components/three/types.ts`) gains the held-back track: per quest `{ teamSize, failsRequired, status }`, the rejection count, whether the game is over, and the `landed` progress of a running sweep. Keep it value-keyed.
- `TablePlayView` (`table-play.ts`) or a sibling view in `src/components/three/scenes/` owns the moons and stones, placed from `youAzimuth() + π` and re-placed when your seat angle changes. Card faces already exist; the sweep reuses the face-up card meshes.
- `TableScreen` passes `shot: "table"` once `reveal.settled` is reached during a quest reveal, instead of holding `cards` to the end.
- Add `landed` to `RESULT_TIMELINE` and to the reveal clock's marks without moving `outcome`, `score` or `end`.
- Unit tests beside the source: moon state from a `QuestView` (including the two-fail rim and the unplayed-at-end case), rejection stone states, the arc's angles from a seat angle.

## Acceptance

- In a 5-seat and a 10-seat game, at 390px and 1440px, on all three finishes: the moons and stones are readable past the fire's glow and bloom in the `table` shot. **This is the main risk.** Prove it with captures first; if the far arc washes out, raise it before building the rest.
- A quest reveal shows the cards flying into the moon with the camera pulling back, and the moon lights at `landed`, never before the cards flip.
- A rejected vote fills a stone on `pip`. A lead timeout fills one. An approved team clears them. A five-rejection loss fills the 5th before the ending.
- Reduced motion: every change cuts, no flight. A reconnect mid-game shows the current state without motion.
- `pnpm check` passes, including the restart check.

## Evidence for the build PR

Playwright captures at 390px and 1440px of: game start, team building with 0 and 4 rejections, a success and a fail resolved, a two-fail quest, game over by three successes, by three fails and by five rejections. A short recording of a quest reveal sweep and of a rejection pip filling.

## Out of scope

- Who went on each quest, and fail counts, on the table (they stay in the panel).
- Tapping moons.
- Any change to the side panel.
- New sounds.
