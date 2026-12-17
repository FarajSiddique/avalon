# Phase 7 spec: setting, countdown and timeout notices (Guinevere, 8 December 2026)

Status: spec for #142, ready to commit as `docs/plans/07-turn-timer.md`. Percival builds #144 from it, on top of Galahad's #143. Built on `main` at `f909f3b`. Sources: the owner's decisions in #142, the server plan in #143, `GameView` and `GameSettings` in `src/shared/views.ts`, `host-settings.tsx` and `summaries.ts` (lobby), and `game-words.ts`, `table-screen.tsx` and the reveal cards (table). It keeps the Phase 3 rules: the view drives everything, reveal layers, waiting names, away markers and accessibility.

Prototype: `/Users/faraj/OpenBot/Shared/avalon-ux/turn-timer/index.html`. One file that opens offline, with a 390/1440 toggle and every state below. A live countdown runs in it, and a "skip to 10s" control jumps to the end.

Goal: a stalled table keeps moving. The host chooses a time limit, everyone can see how long the current turn has left and who still has to act, and when time runs out the table is told plainly what the game did on that player's behalf.

## Owner decisions this spec follows (from #142)

- **Timed:** the leader's team pick, team votes, and quest cards. **Untimed:** the role reveal, the Lady, and the assassination.
- **Changed 15 December 2026 by the owner:** the Lady's pick is timed too. When it runs out, the server examines a random eligible player; the holder still gets the answer and the token passes as usual. See ADR 0014.
- **On timeout:**
  - a missing vote counts as Approve;
  - a missing quest card counts as Success;
  - a slow leader's lead passes to the next seat, which counts as one rejection (a 5th in a row means Evil wins, as now).
- **Choices:** Off, 30s, 60s, 90s or 2 min. Off by default.

## Three things #143 must carry, or the screens can't be built safely

These are screen needs, not server design. Galahad owns the names.

1. **`settings.turnTimer: null | 30 | 60 | 90 | 120`**, on both `LobbyView` and `GameView` (already in #143).
2. **The deadline as server time plus the server's clock**, for example `turn: { endsAt: number; serverNow: number } | null` on `GameView`. It is `null` in untimed phases and when the timer is off (already in #143).
3. **A public timeout log** (passed to #143), so the notices and Vote history can say what happened, survive a reload, and fire on the change:
   ```
   timeouts: Array<
     | { kind: "vote"; questIndex: number; playerIds: PlayerId[] }  // counted as Approve
     | { kind: "quest"; questIndex: number }                        // no names, no count
     | { kind: "lead"; questIndex: number; fromId: PlayerId; toId: PlayerId }
   >
   ```
   - The quest entry carries **no player ids and no count**. #143 already says that who timed out is not recorded or sent.

### Privacy gap (decided: count only when the timer is on)

**Who has played a quest card is public today.** `phase.playedIds` goes to every viewer, and every seat shows "played" or "waiting". With a timer, that breaks the quest-card rule:

- anyone watching sees who was still "waiting" at the deadline;
- so they know that player's card was the automatic **Success**;
- which narrows down who played the Fail cards.

That is partly "which player played which quest card", which a client must never receive.

**Fix (my recommendation, shown in the prototype):** when `turnTimer` is on, the quest phase shows **only a count**, never who: "2 of 3 cards played". The server should send that count, not `playedIds` (#143 or a small follow-up). Hiding names only on the client isn't enough, because the view would still carry them. When the timer is off, nothing changes. Votes don't have this problem, because every vote is revealed by name anyway.

---

## Screens and states

### 1. Lobby setting

| Viewer | What it shows                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Reads                                        |
| ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| Host   | A new row in Host settings, below the Lady: the label "Turn timer", a clock icon, and the line "How long each leader, vote and quest card gets." Under it is a **segmented radio group** with five options: Off · 30s · 60s · 90s · 2 min. Each option is at least 48px tall and they share the row equally; at 390px each is about 62px wide. The selected option is filled with `--accent` **and** shows a check icon, so selection isn't shown by colour alone. A short rule sits under the group whenever the timer is on: "When time runs out, votes count as Approve, cards count as Success, and the lead passes on." | `settings.turnTimer`, sends `lobby:settings` |
| Guest  | The read-only `Setting` row: "Turn timer" with "60 seconds" (check icon) or "Off" (ring icon), plus the same rule line when it's on                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | `settings.turnTimer`                         |
| Hint   | None. Every value is allowed with any player count                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |                                              |

**Summary line** (`settingsSummary`): add `"{label} turns"` when the timer is on, for example "Percival, Morgana, Lady of the Lake, 60s turns" or "No extra roles, 2 min turns". Add nothing when it's off. The labels are 30s, 60s, 90s and 2 min.

Native radios: `<fieldset>` with `<legend>Turn timer</legend>`, so the arrow keys move between options. The choice is sent on change, like the switches.

### 2. The countdown (timed phases only, when `turn !== null`)

**Clock.** On each view, the client stores `offset = serverNow - Date.now()`. Time left is `max(0, endsAt - (Date.now() + offset))`, rounded up to whole seconds. A small `useNow()` store (a `useSyncExternalStore` ticker, running only while there is a deadline, 4 ticks a second) drives it, with no effects. The client never ends a turn itself: at 0 it only shows "Time's up" and waits for the server's next view.

**Where it shows.**

- **390px:** a timer bar fixed at the top of the step panel's sheet, so it's visible in both the peek and open states.
- **1440px:** the same bar at the top of the step panel.

**Bar anatomy** (one component, `TurnTimer`):

- an hourglass icon;
- the time "0:42" in tabular figures, at the display size;
- an action label;
- a thin track that empties from right to left in proportion to the time left.

The track is decoration only: the number and the label carry the meaning.

| Phase           | You must act                          | Label for you              | Label for everyone else    | Still to act                                                |
| --------------- | ------------------------------------- | -------------------------- | -------------------------- | ----------------------------------------------------------- |
| `team_building` | You're the leader                     | "left to choose your team" | "for Kay to choose a team" | "Waiting for Kay." (the existing line)                      |
| `team_vote`     | You haven't voted                     | "left to vote"             | "until votes close"        | The existing "Waiting for Bors, Kay."                       |
| `team_vote`     | You've voted                          |                            | "until votes close"        | The same line                                               |
| `quest`         | You're on the team and haven't played | "left to play your card"   | "until the quest closes"   | **"Waiting for 1 card."** (count only, see the privacy gap) |

**The last 10 seconds** (signalled several ways, never by colour alone):

- The bar switches to the warning style: a `--warning` border at 2px, and a filled hourglass icon instead of the outline one.
- The label becomes "**Last 10 seconds**", followed by the action, for example "Last 10 seconds · vote now". For players who have already acted, or aren't acting, the label becomes "Last 10 seconds".
- The number gets bold.
- One soft pulse of the bar each second (none under reduced motion).
- Screen readers get **one** polite announcement at 10s, for example "10 seconds left to vote." Never one per second: the bar has `role="timer"` and `aria-live="off"`, and a separate live region speaks once.
- Seats still to act show a small hourglass next to their existing "waiting" mark, on every phone. Quest seats are left out when the timer is on.
- **The tab title** for a player who still has to act shows the countdown: "0:09 · Your vote · Avalon". It updates once a second only while the tab is hidden, using the existing `useTurnTitle`. Other players' titles don't change. That's the same split as today, where only players with something to do get a "Your…" title.

**At zero:** the label reads "Time's up" with an outline hourglass, and the number reads "0:00". The quest hand, the vote buttons and the leader's Propose button are disabled with the hint "Time's up. Counting…" until the next view arrives. If a player's action raced the deadline and the server refused it, show the refusal inline, the way other refusals are shown.

**During reveal layers.** A new phase's deadline starts on the server while the vote or quest reveal card is still playing. The bar stays visible **above** the reveal layer, so nobody loses time without seeing it. #143 adds 5s of grace to deadlines that follow a reveal (decided).

**Away players.** The timer still runs. That is what the timer is for. Their seat keeps its away marker, and the timeout notice treats them like anyone else.

**Reduced motion.** The track jumps once a second with no easing, there's no pulse, and nothing else moves. The countdown number still changes, because it's information, not animation.

### 3. Timeout notices (on the change in `timeouts`)

| Kind                  | Where                                                                              | Copy                                                                                                | Extra                                                                                                                                             |
| --------------------- | ---------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `vote`                | Inside the vote reveal card, above the votes                                       | "Time ran out: Bors and Kay counted as Approve."                                                    | In the turned votes, those seats read "Approve" with the approve icon **plus** a small hourglass and "timed out". Vote history keeps that mark    |
| `quest`               | Inside the quest reveal card, above the cards                                      | "Time ran out: the quest cards not played counted as Success."                                      | No names, no count. The played cards look the same as usual                                                                                       |
| `lead`                | A notice card at the top of the step panel, with an hourglass icon, on every phone | "Time ran out: Kay's lead passed to Bors." On the next line: "That counts as a rejection (3 of 5)." | Vote history gets a row: "Quest 2 · Kay ran out of time · counted as rejected". The rejection pips on the quest track move as for a rejected vote |
| `lead`, 5th rejection | The notice, then game over                                                         | "Time ran out: Kay's lead passed to Bors. That was the fifth rejection."                            | The game-over line stays "Five teams were rejected in a row."                                                                                     |

Name rules for the notices:

- "Bors", "Bors and Kay", "Bors, Kay and Mira".
- The viewer is "you": "Time ran out: you and Kay counted as Approve." / "Kay's lead passed to you."

The notice closes with "Continue" or with the next phase change. A reload gets no notice, but Vote history keeps the record.

### 4. Reconnect and reload

- **Mid-turn:** the bar comes back from the new view's `endsAt` and `serverNow`, so it's correct even if the phone's clock is wrong.
- **After a timeout:** no notice. Vote history shows the marks and the lead row.

---

## Copy

- Lobby label: "Turn timer". Line: "How long each leader, vote and quest card gets." Options: "Off", "30s", "60s", "90s", "2 min".
- Rule (timer on): "When time runs out, votes count as Approve, cards count as Success, and the lead passes on."
- Guest value: "Off", "30 seconds", "60 seconds", "90 seconds", "2 minutes".
- Summary addition: "60s turns".
- Bar labels: "left to choose your team" / "for Kay to choose a team" / "left to vote" / "until votes close" / "left to play your card" / "until the quest closes".
- Last 10s: "Last 10 seconds · choose now" / "· vote now" / "· play now", or "Last 10 seconds" for everyone else.
- At zero: "Time's up". Disabled-action hint: "Time's up. Counting…"
- Quest waiting line (timer on): "Waiting for 1 card." / "Waiting for 2 cards." with "2 of 3 cards played" under the team list.
- Notices:
  - "Time ran out: Bors and Kay counted as Approve."
  - "Time ran out: the quest cards not played counted as Success."
  - "Time ran out: Kay's lead passed to Bors." / "That counts as a rejection (3 of 5)."
- Vote history marks: "timed out" (a vote) and "Kay ran out of time · counted as rejected" (a lead row).
- Screen-reader line at 10s: "10 seconds left to choose your team." / "…to vote." / "…to play your card." / "10 seconds left." for everyone else.
- Tab title, last 10s, for players still to act: "0:09 · Your team to choose · Avalon", "0:09 · Your vote · Avalon", "0:09 · Your quest card · Avalon".

---

## Motion and sound

| Moment               | Who      | What moves                                                     | Cue                               | Reduced-motion still      |
| -------------------- | -------- | -------------------------------------------------------------- | --------------------------------- | ------------------------- |
| A timed phase starts | Everyone | The bar fades in (200ms), and the track starts full            | none                              | The bar shown, full       |
| Counting             | Everyone | The track empties continuously (linear)                        | none                              | Track steps once a second |
| Last 10 seconds      | Everyone | Warning style; one 600ms pulse per second                      | none                              | Warning style, no pulse   |
| Time's up            | Everyone | The track is empty and the label changes                       | none                              | The same                  |
| Timeout notice       | Everyone | It opens with the reveal card or as a notice (existing motion) | none (the reveal's own cue plays) | Shown                     |

No new sound. Sound is off by default, and a ticking clock on a voice call is stress the table doesn't need. Cut for launch: a last-10s cue (see below).

---

## Done when (evidence for #144)

**Screenshots** under the `@7-timer` tag (`e2e/timer.shots.ts`), at 390×844 and 1440×900. Each also gets a reduced-motion still. Use Playwright's page clock to pin the time.

1. `timer-lobby-host-off`, `timer-lobby-host-60`, `timer-lobby-guest-60`, and the summary line with the timer on.
2. `timer-lead-you` (leader, 0:42) and `timer-lead-other`.
3. `timer-vote-you` (not voted) and `timer-vote-done` (voted, waiting names).
4. `timer-quest-you` (on the team) and `timer-quest-other` (count only, "2 of 3 cards played").
5. `timer-last10-vote-you` and `timer-last10-other`.
6. `timer-zero` (Time's up, actions disabled).
7. `timer-notice-vote` (inside the reveal, with the hourglass marks), `timer-notice-quest`, `timer-notice-lead`, `timer-notice-lead-you`.
8. `timer-history` (Vote history with a timed-out vote and a lead row).

**Video at 390px:** a 30s vote counting down through the last 10 seconds to the notice. Use the page clock to fast-forward.

**Checks**

1. **The vote times out** (from #144): with a 30s timer and the page clock, one player doesn't vote. Every phone shows "Time ran out: {name} counted as Approve." and the hourglass mark in the reveal.
2. **The lead times out:** the notice names both leaders, the rejection count goes up by one, and Vote history has the row.
3. **No quest leak:** with the timer on, during `quest`, no page's DOM contains a per-seat played or waiting mark for team members, and the view has no `playedIds`. The quest timeout notice contains no player name and no number.
4. **Clock skew:** with the page clock 90s ahead of `serverNow`, the bar still shows the server's time left (within 1s).
5. **One announcement:** at 10s the live region announces once, and the `role="timer"` element is `aria-live="off"`.
6. **Not colour alone:** the last-10s bar differs from the normal bar in icon and label text, not just border colour (DOM assertion). The selected lobby option has the check icon and `aria-checked`.
7. **Targets:** every lobby option and notice button is at least 44×44px.
8. **Untimed phases:** no timer bar during `role_reveal`, `assassination` or `game_over`, or anywhere when the timer is off.
9. **Reload mid-turn** puts the bar back from the view within 1s.
10. **The Lady times out:** the holder and the table see the bar on the Lady's turn. When it runs out, the server examines a random eligible player, only the holder gets the answer, and the table is told the pick was random.

---

## Cut for launch

- A sound cue for the last 10 seconds, or a tick.
- Pausing the timer (by the host, or while a player is away).
- Per-phase times (a longer limit for the leader than for votes).
- A countdown ring on the 3D table. The bar is enough, and it's spoken in text.
- Adding time ("+30s") during play.
- Any notice that names who timed out on a quest.

## Decided by the owner (8 December 2026)

1. **Privacy:** with the timer on, quest progress shows as a count only ("2 of 3 cards played"), and the server sends the count, not who. Passed to #143.
2. **Reveal grace:** a phase that opens behind a vote or quest reveal gets 5s of grace on its deadline. Passed to #143.
3. **Tab title countdown:** kept, in the last 10 seconds, only for players who still have to act.
