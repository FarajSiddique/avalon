# Phase 5c spec: the Lady of the Lake screens (Guinevere, 8 December 2026)

Status: proposal for Merlin and the owner to turn into a build issue for Percival. Built on `main` at `2930a09`. Sources: `GameView` in `src/shared/views.ts`, `lady_examine` in `src/server/game/engine.ts`, `src/server/room/project-view.ts`, `.claude/rules/game-rules.md` ("Optional: Lady of the Lake"), `docs/architecture.md` ("Phase 5"), `docs/design-system.md` (`--accent-cool` is the Lady's colour) and PRODUCT.md. It keeps the rules of the Phase 3 and Phase 4 specs: the view drives everything, the reveal layer, waiting names, away markers and accessibility.

Prototype: one HTML file shared with the team, not in the repo. It opens offline. It has every state below at 390px and 1440px, plus a Good/Evil switch so you can check that the non-holder screens don't change.

Goal: a full game with the Lady on can be played on screen. The holder picks a player, holds to see the answer, and the token moves on. Everyone else sees who examined whom and never the answer. After this lands, `lady-fallback.tsx` is deleted.

## What the engine gives us (and the one thing it forces)

- `phase: { name: "lady"; holderId; eligibleIds }` goes to **every** viewer. The holder and the eligible list are public.
- `you.ladyResults` holds only this viewer's own findings. `ladyHolderId` and `ladyLog` are public.
- **`lady_examine` moves the game straight to `team_building`.** There is no "result" phase. So, just like the quest and vote reveals, the answer reaches the screen as a **reveal layer**, worked out on the client from what changed:
  - **Holder:** `you.ladyResults` got longer, so open the answer layer for the newest entry.
  - **Everyone (holder included):** `ladyLog` got longer, so show the public line for the newest entry.
  - A phone that loads or reconnects after the examination gets no layer. It goes straight to the end state, and the findings and record sections (below) keep everything within reach.

## The remote-play question: does the holder share the answer?

**That's up to the holder, out loud on the call, and the app says so.** Telling the truth, keeping quiet or lying are all fair play, and that's the point of the Lady. The app never shows the answer to anyone but the holder, and it offers no "share" button: a share button would turn a claim into proof. The note on the holder's answer layer reads: "You can tell the table, keep it to yourself, or bluff."

---

## Screens and states

### 1. The Lady's turn (`phase.name === "lady"`)

| Viewer                 | State                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Reads                                                                                                           |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| Holder, nothing picked | The step panel shows the list "Who will you examine?", with one row of at least 48px for **every seat** in seat order, so the table looks the same each time. Eligible rows show the name and look and can be picked. Ineligible rows are dimmed to 60% with a lock icon and the reason on their own line, they have `aria-disabled="true"`, and tapping them does nothing. The holder's own row is ineligible too and reads "You · You hold the Lady" | `phase.holderId === you.id`, `phase.eligibleIds`, `players`, `ladyLog` (to tell "held before" from "holds now") |
| Holder, one picked     | The row is marked "Chosen" with an eye icon, and a dashed pink ring sits on that figure **on this phone only** (local state). The button reads "Examine Kay". Tapping another row moves the pick                                                                                                                                                                                                                                                       | local `pickId`                                                                                                  |
| Holder, confirming     | The button needs a press-and-hold of 1 second (`useHoldConfirm`, same as "Name Kay as Merlin"). Keyboard: hold Space or Enter. Letting go early cancels, and nothing is sent                                                                                                                                                                                                                                                                           | `useHoldConfirm`                                                                                                |
| Holder, sent           | The button reads "The Lady is looking…" and is disabled until the next view arrives (`team_building`), which opens the answer layer                                                                                                                                                                                                                                                                                                                    | `ack`, then the change in `you.ladyResults`                                                                     |
| Holder, refused        | The refusal text is shown inline, the way a refused kick is (for example "You cannot examine that player."). The pick is cleared                                                                                                                                                                                                                                                                                                                       | `ack` error                                                                                                     |
| Everyone else          | A waiting panel, **word-for-word and pixel-for-pixel the same for Good and Evil**: "Wren holds the Lady of the Lake and is choosing who to examine." The holder's seat has the Lady tag. Nothing else is highlighted. The "Your role" hold stays available                                                                                                                                                                                             | `phase.holderId`, `players`                                                                                     |
| Holder away            | Nothing extra. The game waits, and the holder's seat gets the usual away marker                                                                                                                                                                                                                                                                                                                                                                        | `players[].connected`                                                                                           |

**Why ineligible players are listed and not hidden.** A list that changes length gives nothing away (the eligible list is public), but players need to see why someone is missing. Two reasons cover every case:

- the current holder: "You hold the Lady";
- a past holder: "Held the Lady before. Can't be examined."

**Why hold to confirm.** It can't be undone, the token moves, and the Lady is used only three times a game. It's the same gesture as the Assassin's guess, so it doesn't need teaching twice.

### 2. The answer layer (holder only, opens on the change in `you.ladyResults`)

| State    | What it shows                                                                                                                                                                                                                                                                                                                |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Covered  | A card titled "The Lady's answer", reading "Press and hold to see Kay's loyalty." It uses `useHoldToReveal`. **The answer isn't in the DOM until the hold starts**: mount it on hold, unmount it on release                                                                                                                  |
| Held     | A shield icon, the word "Good" and "Kay is Good." on a `--good` tint, or a dagger icon, the word "Evil" and "Kay is Evil." on a `--evil` tint. Icon, word and sentence are always there together, so the answer never rests on colour alone. Same card size, same layout, same 160ms crossfade, and no cue for either answer |
| Released | Covered again                                                                                                                                                                                                                                                                                                                |
| Footer   | "Only you know this. You can tell the table, keep it to yourself, or bluff." Then "The Lady passes to Kay." Button: "Continue" (closes the layer on this phone only)                                                                                                                                                         |

The layer sits over `team_building`. It doesn't block anyone: a holder who is also the new leader can close it and build the team. Because it shows **alignment, not role**, a Merlin, Percival or Servant all read the same "Good", and Oberon, Mordred and Morgana all read "Evil". The copy mustn't hint at a role.

### 3. The public line (everyone, opens on the change in `ladyLog`)

It's a small reveal card at the top of the step panel, the same for every viewer, the holder included:

- "Wren examined Kay." / "The Lady passes to Kay. Only Wren knows the answer."
- On the new holder's phone only (this depends on the seat, not on alignment): "You hold the Lady now. You examine after the next quest." After the third use: "The Lady's work is done for this game."
- "Continue" closes it. It also closes by itself when the leader's draft first changes, so it never hides the team.
- On the holder's phone, the public line comes **after** the answer layer is closed, so the two never stack.

### 4. Always on during the game (when `ladyHolderId !== null`)

| Element                       | Who                                            | What                                                                                                                                                                                                                              | Reads                                  |
| ----------------------------- | ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| Lady tag on the holder's seat | Everyone                                       | A pink `--accent-cool` pill with a hand-mirror icon and the word "Lady" next to the name tag. It's not a ring, so it doesn't clash with the leader crown or the team marks. Screen-reader name: "Wren holds the Lady of the Lake" | `ladyHolderId`                         |
| "The Lady's record"           | Everyone                                       | A collapsible section under Vote history, closed by default, with one row per use: "After quest 2 · Wren examined Kay". It holds no answers. When empty it reads "The Lady is used after quests 2, 3 and 4."                      | `ladyLog` (row i is after quest i + 2) |
| "Your findings"               | Only viewers with `you.ladyResults.length > 0` | A collapsible section behind `useHoldToReveal`: "Press and hold to see what the Lady showed you." While held it lists one row per result, for example "Kay · shield · Good". Nothing is mounted until the hold                    | `you.ladyResults`, `players`           |

The tab title during `lady` is **"The Lady of the Lake · Avalon" on every phone**, the holder included. A "Your turn" title would be harmless here, because the holder is public. The rule is one title for all, for consistency with the assassination, and so that a shared screen never shows a turn signal. `turnTitle` in `game-words.ts` returns it for `case "lady"`. Outside the `lady` phase, the Lady adds nothing to the title.

### 5. Reconnect and reload

| Moment of reload                       | Lands on                                                                                                                                                              |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| During `lady`, holder                  | Holder, nothing picked (a local pick is lost on purpose)                                                                                                              |
| During `lady`, anyone else             | The waiting panel                                                                                                                                                     |
| After an examination (any later phase) | The end state. There's no answer layer and no public line. "Your findings" (hold) and "The Lady's record" sit in their sections, and the tag is on the current holder |
| `game_over`                            | Every role is shown, so "Your findings" isn't needed. Keep "The Lady's record" closed in the end panel                                                                |

### 6. Removals when this lands

- Delete `src/components/table/lady-fallback.tsx`, and the `<LadyFallback />` branch at `end-screen.tsx:318`.
- In `e2e/evidence-map.ts`, take `lady-fallback` out of `@4c-end`, add `@5c-lady`, and add it to `GAME_GROUPS`.

---

## Copy

**Holder, picking**

- Eyebrow: "For your eyes only". Title: "The Lady of the Lake".
- Body: "Choose one player. The Lady will show you if they are Good or Evil, but not their role. Then she passes to them."
- List label: "Who will you examine?" The chip on the picked row: "Chosen".
- Reasons on ineligible rows: "You hold the Lady" (own row) and "Held the Lady before. Can't be examined."
- Button before a pick: "Choose a player" (disabled). After a pick: "Examine Kay". Hint: "Press and hold to confirm."
- After sending: "The Lady is looking…"

**Everyone else**

- Eyebrow: "After quest 2" (then 3, then 4). Title: "The Lady of the Lake".
- Body: "Wren holds the Lady and is choosing who to examine. Only Wren will see the answer."
- Status: "Waiting for Wren."

**Answer layer (holder)**

- Title: "The Lady's answer". Covered: "Press and hold to see Kay's loyalty."
- Shown: "Kay is Good." or "Kay is Evil.", with the icon and the word.
- Footer: "Only you know this. You can tell the table, keep it to yourself, or bluff." / "The Lady passes to Kay." Button: "Continue".

**Public line**: "Wren examined Kay." / "The Lady passes to Kay. Only Wren knows the answer."

- New holder only: "You hold the Lady now. You examine after the next quest." After the third use: "The Lady's work is done for this game."

**Sections**

- "The Lady's record": rows "After quest 2 · Wren examined Kay". Empty: "The Lady is used after quests 2, 3 and 4."
- "Your findings": "Press and hold to see what the Lady showed you."

**Tab title**: "The Lady of the Lake · Avalon" for everyone during `lady`.

---

## Motion and sound

**Hard rule: nothing that moves or plays may depend on the answer.** The answer layer has one duration, one crossfade and no cue, whether the answer is Good or Evil. Only the icon, the word and the tint change, and only while held, on the holder's phone.

| Moment                | Who sees it                  | What moves                                                                                                                        | Cue                                            | Reduced-motion still                       |
| --------------------- | ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- | ------------------------------------------ |
| The Lady's turn opens | Everyone                     | The Lady tag glows once (600ms)                                                                                                   | none                                           | Tag shown, no glow                         |
| The holder picks      | Holder only                  | The dashed pink ring moves to the picked seat (320ms)                                                                             | none                                           | Ring on the picked seat                    |
| The confirm hold      | Holder only                  | The ring fills over 1s on the button                                                                                              | none                                           | Label "Hold…", with progress shown as text |
| The answer, held      | Holder only                  | Crossfade 160ms, **the same for Good and Evil**                                                                                   | none                                           | The answer shown                           |
| The token passes      | Everyone, at the same moment | The tag slides from the old holder's seat to the new one (480ms). This starts when `ladyLog` grows, so every phone moves together | `crown-pass` (reused; the same on every phone) | The tag on the new seat                    |

- The `crown-pass` cue is triggered by the `ladyLog` change on every phone. The holder's phone plays it at the same time as everyone else's, never on the hold. Nobody listening on the call can hear a difference between "Good" and "Evil".
- A tap skips any of this on that phone only.

---

## Done when (evidence)

**Screenshots** for the `@5c-lady` tag (`e2e/lady.shots.ts`, with `test.describe(\`lady ${viewport.width}\`, { tag: "@5c-lady" }, …)`), at 390×844 and 1440×900. Each also gets a reduced-motion still, taken 400ms after opening. Use a 7-player game with a fixed seed and the Lady on:

1. `lady-holder-pick`: the holder, nothing picked, with at least one ineligible row showing its reason (so use the second or third Lady turn).
2. `lady-holder-picked`: one row "Chosen", the ring on the seat.
3. `lady-holder-confirm`: mid-hold, about 50%.
4. `lady-answer-covered`: the answer layer, not held.
5. `lady-answer-good` and `lady-answer-evil`: held, one for each answer, from two seeds.
6. `lady-wait-good` and `lady-wait-evil`: a Good non-holder and an Evil non-holder. These two must be pixel-identical apart from the figures' idle sway.
7. `lady-public-line`: a non-holder; and `lady-public-line-new-holder`: the target.
8. `lady-record-open`: "The Lady's record" with three rows, at quest 5.
9. `lady-findings-held`: "Your findings" held, after a reload.
10. `lady-reload-holder`: the holder reloads during `lady`.
11. `lady-holder-away`: the waiting panel with the holder's away marker.

**Videos at 390px**

- The holder's pick, the hold, the answer held, Continue, then the public line, side by side with a non-holder phone.
- A Good and an Evil answer, back to back: the timing and the (absent) cue must match.

**Checks (e2e and unit)**

1. **One full game with the Lady on**: 7 players with a fixed seed play to `game_over`, with exactly three `lady_examine` actions, after quests 2, 3 and 4, through the UI.
2. **No leak to non-holders**: during `lady` and after each examination, no non-holder page's DOM contains the target's alignment as an answer (no "is Good" or "is Evil", and no findings rows). A Good non-holder's DOM and an Evil non-holder's DOM are identical, apart from the "Your role" content, which is unmounted.
3. **No leak before the hold**: the holder's DOM doesn't contain "is Good" or "is Evil" until the hold starts, and loses it again on release.
4. **Same tab title**: `document.title` is "The Lady of the Lake · Avalon" on every phone during `lady`.
5. **Ineligible means unpickable**: rows not in `eligibleIds` have `aria-disabled="true"` and the visible reason. Clicking them sends nothing (assert no `game:action` frame).
6. **The hold is required**: a tap or a release before 1s sends nothing. A full hold sends exactly one `lady_examine`.
7. **Reconnect**: the holder reloads after an examination, gets no answer layer, and holding "Your findings" lists every past result. "The Lady's record" lists every row on every phone.
8. **Not by result**: unit-test the answer layer component. The Good and Evil renders have the same element tree and classes apart from the icon, the label text and the tint token, and neither calls the sound engine.
9. **Targets**: every interactive Lady element is at least 44×44px (measured with `boundingBox`).
10. **Lady off**: no tag, no record, no findings, and `lady-fallback` is gone (the file is deleted and the build passes).

---

## Cut for launch

- A per-use Lady icon on the quest track (the record section covers it).
- A "claim" or "share result" button, or showing a holder's claim to the table (see the remote-play answer).
- A new sound cue for the Lady (`crown-pass` is reused).
- A Lady-specific 3D prop on the table: the tag on the seat is enough.
- A time limit for the holder.
- The Lady's findings in the game-over summary: every role is shown there anyway.
- A shared-screen or spectator version (Phase 6).
- An "eligible to examine" list on non-holder screens. It's public, but not needed for play: the holder decides, and the table can talk.

## Open questions for the owner

1. The same tab title for everyone ("The Lady of the Lake · Avalon"), with no "Your turn" title for the holder. Agree?
2. A 1-second hold to confirm the examination, as for the Assassin. Agree?
3. The bluff line ("…keep it to yourself, or bluff."): keep it as a teaching nudge, or drop it?
