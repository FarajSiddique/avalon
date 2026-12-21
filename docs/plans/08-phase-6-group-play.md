# Group play on a big screen: the Phase 6 plan (15 December 2026)

Status: spec, decided with the owner in a planning session on 15 December 2026. Nothing is built. Written against `main` at `b90643078`. Sources: `docs/architecture.md` ("Phase 6", "Room and session state", "Player identity and reconnection", "Turn timer"), ADR 0002 (secrecy and projection), ADR 0009 (motion and reveal), ADR 0014 (turn timer), ADR 0015 (ending script), `src/shared/views.ts`, `src/shared/constants.ts`, `src/components/table/timelines.ts`, and the Notion page "Group play: a shared TV with phones as controllers (Phase 6)", which holds the prototype.

Prototype: one HTML file and a 73 second video on that Notion page, not in the repo. It walks one round (lobby, roles, team pick, vote, reveal, quest, result) with a mock TV, five phones and a close-up of one phone.

Goal: friends in one room play around a TV. The **big screen** shows the table, plays every reveal and all the sound. Each phone is a **controller**: the player's own action and nothing else. A player who cannot see the big screen keeps today's table on their phone, in the same game.

Words (now in `GLOSSARY.md`): **big screen**, **controller**, **group play**. "Watcher" survives only in code names (`room:watch`, `WatchView`).

## Owner decisions this spec follows

| #   | Question                 | Answer                                                                                                                                                         |
| --- | ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Who creates the room     | A phone, as today. The big screen attaches to a room that already has a host. No seatless or hostless room                                                     |
| 2a  | Turn timer in group play | Off by default, as today. Every phone holds a screen wake lock during a game, in every room                                                                    |
| 2b  | Host hand-over           | Paused while a game is in progress and a big screen is attached. Lobby and game over keep 60 seconds                                                           |
| 3   | Reveal pacing            | One fixed, shared timeline. No new message. `REVEAL_GRACE_MS` goes from 5 s to 8 s in every room                                                               |
| 4   | The phone                | A controller, automatically, while a big screen is attached. Back to today's table if it drops. A per-phone "Show the table here" switch                       |
| 5   | Empty-room rule          | An attached big screen holds off the 10 minute rule while a game is in progress. Nothing else changes                                                          |
| 6   | Getting onto the TV      | A laptop on HDMI, or a cast or mirrored browser tab, is supported. Smart TV browsers are best effort. The big screen's lobby leads with the code and a QR code |
| 7   | Who may attach           | The host admits each big screen, in this phase. An admitted screen holds a screen token. The `Origin` check and per-address limits stay in Phase 7             |
| 8   | Order                    | Phase 6 moves ahead of the Phase 8 launch: #212 and #213 first, then Phase 6, then Phase 7                                                                     |
| 9   | First playtest           | Adds a laptop on the TV. Its checklist is at the end of this spec                                                                                              |

Not in this phase: a room created on the TV (it needs a nullable `hostId`, a seatless room, a new expiry rule and a "first seat becomes host" rule; revisit after real group games), a D-pad layout for smart TVs, and a QR code in the phone lobby.

## Prerequisites

- **#212** (the heartbeat closes a healthy socket when the main thread stalls) and **#213** (a seat that reconnects at the game's end loses its last quest result card). In person, phones are pocketed, locked and woken all evening, so both fire far more often than in remote play. Fix both before the first Phase 6 slice. They are separate issues and are not part of this spec.
- The first playtest with a laptop on the TV (see the checklist). It may change the hold lengths and text sizes below. It does not block the server slices.

## The spec conflict this settles

Phase 6 in `docs/architecture.md` said the watch view carries "who has voted or played so far". ADR 0014 allows only `playedCount` with the timer on, because who was still to play at the deadline tells whose card was the automatic Success.

**The watch view never carries `playedIds`, timer on or off.** The big screen always shows a count ("1 of 2 cards played"). One rule is simpler than two, and a screen the whole room stares at is the worst place to show who is slow with a card. `votedIds` stays: every vote is revealed by name anyway.

The watch view also carries `turn` and `timeouts` (the countdown and the timeout notices), and its `assassination` phase is the bare `{ name: "assassination" }` with no `assassinId` and no candidates.

## Server

### Big screens and screen tokens

A big screen is admitted by the host and then remembered, the way a seat is.

```ts
// src/server/room/state.ts
interface RoomState {
  // ...
  screens: ScreenRecord[]; // admitted big screens, at most MAX_SCREENS (4)
}

interface ScreenRecord {
  id: ScreenId; // two digits, shown on the screen and in the host's prompt
  tokenHash: string; // SHA-256 of the screen secret, hex
  admittedAt: number;
}
```

| Request        | Payload               | Who             | What it does                                                                                                                                                                                                                             |
| -------------- | --------------------- | --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `room:watch`   | `{ token? }`          | anyone, no seat | With a token that matches a `ScreenRecord`: the socket is attached and gets the watch view. Otherwise the room makes a screen id and secret, keeps them in the socket's attachment only, and acks `{ screenId, token, admitted: false }` |
| `screen:admit` | `{ screenId, allow }` | host, any stage | `allow: true` on a waiting screen stores its `ScreenRecord` and sends it the watch view. `allow: false` on a waiting or admitted screen removes the record and closes its sockets with `closed`, reason `refused`                        |

- A waiting screen is sent nothing but its ack. It never receives a view.
- A waiting screen lives only in its socket's attachment (`{ playerId: null, screen: { id, tokenHash, admitted } }`). Nothing about a stranger's request is written to storage.
- At most `MAX_SCREENS` (4) admitted screens per room; waiting screens do not count, and a matching token always resumes. At most `MAX_SCREEN_REQUESTS` (4) screens wait at once; one more replaces the oldest waiting one. Only the host is sent a new state when a waiting screen comes or goes. A waiting screen that is neither admitted nor refused can be refused by the host, or goes when its socket closes.
- The big screen stores its token in `localStorage` under `avalon:screen:CODE` and sends it on every socket open, so a laptop that sleeps, reloads or loses the network comes back without asking the host again.
- Screens survive `room:reset` (play again keeps the big screen). They go with the room.
- The host's view lists waiting screens (`screenRequests: ScreenId[]`, in `you`, host only). Every seat's view gets `bigScreen: boolean`: true while at least one admitted screen socket is open. It is read from the live sockets on every `publish`, never stored.
- `upgradeRoom` gives older rooms `screens: []`.

**Why the host admits.** An attached big screen now changes what every phone shows and two room rules. With about 130,000 room codes, an open `room:watch` would let a stranger who guesses a code turn a remote game's phones into controllers with nothing to look at. The watch view itself is still public data only; admission protects the side effects, not the data.

### The watch view

`projectWatchView(state, connected, now)` sits next to `projectView` in `src/server/room/project-view.ts`. `publish` sends its one result to every attached screen socket. It is the only view sent to more than one socket, which is safe because nothing in it is private. `CLAUDE.md`'s rule becomes: only the output of `projectView` and `projectWatchView` may be sent.

`PhaseView` is split into a public part both views use and the private fields only `GameView` adds.

| Stage or phase  | The watch view carries                                                                                                | It never carries                              |
| --------------- | --------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| Every stage     | `stage: "watch"`, `code`, `players` (`SeatView`), `settings`, `game: null` in the lobby                               | `you`, any token, `screenRequests`            |
| Lobby           | `startBlockers`                                                                                                       |                                               |
| Game, always    | `quests`, `questIndex`, `leaderId`, `rejections`, `score`, `proposals`, `ladyHolderId`, `ladyLog`, `turn`, `timeouts` | `knowledge`, `ladyResults`, roles, alignments |
| `role_reveal`   | `confirmedIds`                                                                                                        | `youConfirmed`                                |
| `team_building` | `teamSize`, `draftIds`                                                                                                |                                               |
| `team_vote`     | `teamIds`, `votedIds`                                                                                                 | `yourVote`, any vote before the reveal        |
| `quest`         | `teamIds`, `playedCount`                                                                                              | `playedIds`, `onTeam`, `yourCard`, any card   |
| `lady`          | `holderId`, `eligibleIds`                                                                                             | the answer                                    |
| `assassination` | nothing but the name                                                                                                  | `assassinId`, `candidateIds`                  |
| `game_over`     | `winner`, `reason`, `roles`, `assassinTargetId`                                                                       |                                               |

### Rules that read "a big screen is attached"

"Attached" always means an admitted screen socket is open right now. It is passed in from the live sockets, like `connected`. "A game is in progress" means `game` is not null and its phase is not `game_over`.

- **Host hand-over.** While a game is in progress and a big screen is attached, the 60 second clock does not run and `nextDue` leaves the hand-over deadline out. When either stops being true and the host is still away, `hostAwaySince` is set to that moment, so the host gets a full 60 seconds from then and never loses the role the instant a laptop lid closes. Lobby and game over are unchanged.
- **Empty room.** While a game is in progress and a big screen is attached, the 10 minute rule does not run. When the last screen socket closes with no seat connected, `emptySince` is set to that moment. The 30 minute idle rule (lobby and game over, where `room:watch` and `screen:admit` do not count as activity) and the 12 hour maximum are unchanged.
- **Reveal grace.** `REVEAL_GRACE_MS` becomes `8000` for every room. The engine stays unaware of big screens.

All three are pure functions in `state.ts` and the engine, tested in plain Node with `screenAttached` as an argument. `pnpm test:restart` must keep passing: a restart drops every socket, so for a moment no screen is attached, both clocks start, and both are cancelled when the phones and the screen resume.

## The big screen

### Getting there

| Step | What happens                                                                                                                                                                                            |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | A player creates the room on a phone, as today. The phone lobby gets one line under the share buttons: "Playing in one room? Open avalononline.app on a laptop and choose Show a room on a big screen." |
| 2    | On the laptop, the landing page has a third action, "Show a room on a big screen", next to create and join. It asks for the room code and goes to `/room/$code/watch`                                   |
| 3    | The watch page shows one button, "Start the big screen". The press is the gesture that switches sound on, takes a wake lock and sends `room:watch`. Pressing F for fullscreen is offered beside it      |
| 4    | Waiting: "Big screen 47. Ask the host to allow it on their phone." The host's phone, in any stage, shows a sheet: "Big screen 47 wants to show this table." with Allow and Refuse                       |
| 5    | Admitted: the watch view arrives and the big screen draws the lobby or the game in progress. A screen that is refused says so and offers "Back to home"                                                 |

- The 3D gate applies to the watch page as it does to the room link.
- A room that does not exist, or has expired, gets the same `not_found` page as a phone.
- The watch page has no controls after Start except fullscreen and the sound switch. It never sends a game request.

### What it shows

Desktop first, from the 1440px table, drawn for a room: every line of text must read from 3 m (the playtest sets the sizes).

| Stage or phase  | The big screen                                                                                                                                                                                                        |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lobby           | Leads with "Join at avalononline.app", the room code in the display face, and a QR code of the join link (`/room/CODE`). The Star Table fills as seats arrive. Start blockers in words ("Waiting for 2 more players") |
| `role_reveal`   | "Look at your phone." and "3 of 5 ready", with a mark on each seat that has confirmed                                                                                                                                 |
| `team_building` | "Kay is choosing a team of 3." The draft shows on the seats as the leader picks                                                                                                                                       |
| `team_vote`     | The team, and who has voted (a mark per seat). No vote is shown before the reveal                                                                                                                                     |
| Vote reveal     | Every vote turns at once, then the tally and the crown. Auto-advances                                                                                                                                                 |
| `quest`         | The team, and "1 of 2 cards played". Never who                                                                                                                                                                        |
| Quest reveal    | The shuffle and the cards, then the outcome and the quest moon. Auto-advances                                                                                                                                         |
| `lady`          | "Wren holds the Lady of the Lake and is choosing who to examine." Then the public line: "Wren examined Kay. Only Wren knows the answer."                                                                              |
| `assassination` | "The Assassin is choosing." No name                                                                                                                                                                                   |
| `game_over`     | The ending script (ADR 0015) in full, then every role                                                                                                                                                                 |
| Any timed phase | The countdown and the timeout notices from the turn timer spec, at the top of the screen                                                                                                                              |
| A seat is away  | The usual away marker, and the waiting line names them: "Waiting for Kay (away)"                                                                                                                                      |

- The QR code is an SVG drawn in the browser from the join link, with one small dependency loaded only on the watch page.
- Sound: the big screen plays every cue and the ambience. It is on from the Start press, with the usual switch to turn it off.
- A big screen's first view, and the first view on a new socket, shows no reveal and lands on the end state, like a phone (ADR 0009).

### Reveal pacing

The big screen has nobody to tap Continue, so each reveal plays, holds and moves on by itself.

```ts
// src/components/table/timelines.ts
export const BIG_SCREEN_REVEAL = {
  vote: 6000, // REVEAL_TIMELINE.end (2300) plus a hold
  quest: 7000, // RESULT_TIMELINE.end (2950) plus a hold
} as const;
```

- Both must stay under `REVEAL_GRACE_MS` (8 s). A unit test compares them, so a longer hold cannot quietly eat a timed turn.
- A controller that receives the same result waits the same length before it shows its next step (see below). Nothing is sent between the big screen and the phones: both start their clock when the view arrives.
- A lead that times out has no reveal and no hold. The Lady's public line is a notice, not a reveal: it holds nothing.
- The ending keeps its own script and length. Controllers wait for the script's end.
- Reduced motion on the big screen shows each end state at once but keeps the hold and the sound.

## The phone

### When a phone is a controller

A phone draws the controller when all of these are true: the view is a `GameView`, `bigScreen` is true, and "Show the table here" is off on this phone. Otherwise it draws today's table, unchanged.

- **The lobby is never a controller.** Players need the look picker, ready and the host's settings, and the lobby is where the host admits the big screen.
- **It heals itself.** If the big screen drops (a lid closes, a cast ends), `bigScreen` turns false in the next view and every phone goes back to the full table, with its own reveals. When the screen resumes, they become controllers again. A reveal that has started finishes on the layout it started in.
- **"Show the table here"** is a switch on the controller and in the table's menu, saved per device under `avalon:table-here`. It is for a player joining from elsewhere on a call, and for anyone who cannot see the screen. With it on, that phone behaves exactly as in remote play: full table, its own reveals and Continue, its own sound switch.
- The controller mounts no 3D scene. That is what pays for the wake lock.

### The controller, phase by phase

One screen: the room code and the player's name at the top, one action in the middle, "Your role" (hold to reveal, as today) and "Show the table here" at the bottom. Touch targets, labels and the colour rule are today's: Approve and Reject, Success and Fail each carry an icon and a word.

| Phase           | A phone that must act                                                                                  | Every other phone                                          |
| --------------- | ------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------- |
| `role_reveal`   | "Press and hold to see your role", then "I'm ready" (`confirm_role`)                                   | After confirming: "Eyes on the big screen."                |
| `team_building` | The leader: the seat list as a picker and "Propose this team", as in the Team list today               | "Eyes on the big screen. Kay is choosing a team."          |
| `team_vote`     | Two large buttons, Approve and Reject. Once sent: "Vote locked." with the player's own vote shown      | The same (everyone votes)                                  |
| `quest`         | On the team: the quest cards, with today's rules for who may play Fail. Once sent: "Card played."      | "Eyes on the big screen."                                  |
| `lady`          | The holder: the picker and hold to confirm, then the answer behind hold to reveal, as in the Lady spec | "Eyes on the big screen."                                  |
| `assassination` | The Assassin: the picker and hold to confirm, as today                                                 | "Eyes on the big screen." The same words for Good and Evil |
| `game_over`     | The host, after the ending: "Back to lobby"                                                            | "Eyes on the big screen.", then the winner in one line     |

- **During a reveal** every controller shows "Eyes on the big screen." for `BIG_SCREEN_REVEAL` (or the ending script's length), then one line of result ("Team approved, 3 to 2", "Quest failed, 1 Fail") above its next step. A controller never shows a result early and plays no reveal.
- **The countdown** shows on a controller only while that phone must act, with the labels from the turn timer spec. The big screen has it for everyone.
- **Sound.** A controller plays no cues and no ambience. The existing your-turn buzz and tab title stay.
- **The physical tell.** In `assassination` one player is tapping while the rest sit still, so the room can see who the Assassin is. That matches the tabletop game, where the Assassin acts in the open, and no view carries it. Votes and quest cards have no such tell: everyone who acts is already public.
- **First view and reconnect.** A controller that loads or reconnects lands on the current step with no hold.

### Wake lock

- Every phone holds a screen wake lock while its view is a `GameView` that is not at `game_over`, in every room, with or without a big screen. The big screen holds one from its Start press.
- The browser releases a wake lock when the page is hidden. It is taken again when the page is visible. Set-up lives in a ref callback or a store with a clean-up, with no effect.
- A browser without the Wake Lock API does nothing. A phone that is locked by hand or pocketed still goes away: the big screen names who the table is waiting for, and the game waits as it does today.

## Tests

**Checks**

1. **The watch view leaks nothing** (`project-view`, slice 6b): for every phase, with the timer on and off, the serialised watch view never contains a role or alignment before `game_over`, a vote before the reveal, a quest card, `playedIds`, `assassinId`, `candidateIds`, a Lady answer, `you` or a token.
2. **Admission** (`state.test.ts` and a raw socket, 6b): a waiting screen gets no view; the host admits, refuses and removes; a seated non-host gets `NOT_HOST`; an admitted screen resumes and a new screen still reaches the host while every waiting place is taken; a screen token resumes without asking; a wrong token waits again; `upgradeRoom` loads a room saved before screens.
3. **Hand-over pauses** (`state.test.ts`, 6c): with a game in progress and a big screen attached the host keeps the role past 60 seconds; when either ends, the host gets a fresh 60 seconds; the lobby and game over are unchanged.
4. **The empty-room clock holds** (`state.test.ts`, 6c): with a game in progress and a big screen attached the room outlives 10 minutes with no seat connected; the clock starts when the last screen socket closes; the lobby, game over, the idle rule and the maximum age are unchanged.
5. **Eight seconds of grace** (engine, 6a): a phase that opens behind a vote or quest reveal gets 8 s; a timed-out lead gets none.
6. **The hold fits the grace** (timelines, 6e): each `BIG_SCREEN_REVEAL` value is under `REVEAL_GRACE_MS` and over the reveal it wraps.
7. **One round on a big screen** (e2e, 6f): a big screen context beside five phone contexts plays one round. The phones are controllers, and no phone shows a vote or quest result before the big screen's hold ends.
8. **It heals itself** (e2e, 6f): closing the big screen returns every phone to the table; opening it again makes them controllers; a phone with "Show the table here" keeps the table throughout.
9. **The big screen has no controls** (e2e, 6e): after Start, the watch page sends no request but `room:watch` and pings, in every phase.
10. **A restart with a big screen** (restart check, 6c): a game in progress with a big screen attached survives a restart, and the screen resumes with its token.
11. **Wake lock** (unit, 6a): a phone asks for a wake lock when its game starts, again when the page becomes visible, and releases it at `game_over`; a browser without the API does nothing.

Until the build is done this file's title does not read "# Phase 6 spec: ...", so `scripts/lib/spec-checks.mjs` does not trace it: a spec cannot land before the tests it asks for. Each slice tags its tests `@6-check-N` as it adds them, and the last slice (6f) restores the title, which turns the gate on for all eleven.

Also, outside the numbered checks:

- **Screenshots**: the big screen at 1440px and 1920px, the controller at 390px, every phase.
- **Manual, on a real TV**: the checklist below, repeated on the built watch page.

## Slices

Each is one pull request and leaves `main` playable.

| Slice | Work                                                                                                                                         | Depends on |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| 6a    | Wake lock on phones in a game. `REVEAL_GRACE_MS` to 8 s (ADR 0014 and the architecture's "Turn timer" updated in the same pull request)      | #212, #213 |
| 6b    | Server: `ScreenRecord`, `room:watch`, `screen:admit`, `projectWatchView`, the `PhaseView` split, `bigScreen`, leak tests, `CLAUDE.md`'s rule | 6a         |
| 6c    | Server: hand-over and empty-room rules read `screenAttached`. Restart check extended                                                         | 6b         |
| 6d    | The watch page: landing action, Start, waiting and admitted states, the host's Allow sheet, lobby with code and QR                           | 6b         |
| 6e    | The big screen's game: every phase, auto-advancing reveals, sound, the ending                                                                | 6d         |
| 6f    | The controller: every phase, the reveal hold, "Show the table here"                                                                          | 6b, 6e     |

An ADR for group play (admission and screen tokens, layout by liveness, the fixed reveal timeline) is written with 6b and 6f, when there is code for it to cite.

## Playtest checklist (laptop on the TV, before the build)

Nothing of Phase 6 exists at the playtest, so the laptop joins as an ordinary seat, or mirrors one player's table.

| Question                    | What to do and note                                                                                                                                          | It can change                                   |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------- |
| How often do phones go away | Count away markers per game, and how long each reconnect takes. Note any lost result card (#213) or drop on a phone that was awake (#212)                    | Whether the wake lock is enough for decision 2a |
| Does the host keep the role | Note every "is now the host" notice mid-game                                                                                                                 | Confirms decision 2b                            |
| Is the table readable       | From the couch, at 3 m: seat names, the step panel, the quest track. Photograph the TV                                                                       | Big screen text sizes                           |
| Does 3D hold up             | Frame rate on the TV over HDMI at 1080p and at 4K, on the lite and high tiers, and again over a cast or mirrored tab                                         | The default tier on the watch page              |
| Cast lag                    | Over a cast tab, time the gap between a phone's reveal and the TV's                                                                                          | The hold lengths in `BIG_SCREEN_REVEAL`         |
| Are reveals rushed          | Do people react before the 2.3 s vote reveal and the 2.95 s quest reveal are over, or miss them                                                              | The hold lengths                                |
| Sound                       | Laptop sound through the TV: delay against the picture, level against a talking room                                                                         | Cue levels on the big screen                    |
| Edges                       | Overscan cutting the edges, the laptop or TV sleeping mid-game, a smart TV's own browser if one is at hand (does it pass the 3D gate, can it press a button) | Safe margins; the note on smart TVs             |
