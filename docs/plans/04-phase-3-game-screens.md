# Phase 3 spec: the game screens (Guinevere, 6 December 2026)

Note: #96 removed the Starlit prototype, so its pages here under `/design/starlit` no longer exist.

Status: proposal for Merlin and the owner to turn into build issues. Built on `main` at `ac4541c`, with `GameView` from `src/shared/views.ts`, "Phase 3" and "Remote play" in `docs/architecture.md`, `docs/design-system.md`, PRODUCT.md (PR #56), and the prototype at `/design/starlit/role/*` and `/design/starlit/table/*`.

Goal: a full five-player game, played remotely on phones, from Start to the third quest result. Each phone shows only what that player may know.

## Rules for every slice

- **The view drives everything.** Each screen reads `GameView` and sends `game:action`. There is no client-side game state apart from the reveal layer (below) and the local "skip" flag.
- **Secrets.** Nothing on screen, in the DOM, in the tab title, in the motion or in the sound may differ by role, by vote or by card before the reveal. Two rules come out of this:
  - The role text is rendered from `you` only while the role is held. It is unmounted on release.
  - `phase.yourCard` and `phase.yourVote` are sent back to your own phone. `yourVote` may show on your own screen ("You voted Approve", as the design system says). `yourCard` is never rendered: after playing, the screen says only "Your card is played and locked."
- **Remote play.** All four points from the architecture's "Remote play" section are written into the slices below: waiting names, turn order in words, reveals that stay up, and the tab title.
- **Accessibility.** Targets are at least 44px. No meaning by colour alone (see the design system's shape-and-text table). The step panel's status line is `role="status" aria-live="polite"`. The keyboard can reach every action. Hold-to-reveal works with Space and Enter. Under reduced motion everything cuts to its end state, and sound still plays if it is on.
- **Layout.** At 390px: the 3D table on top, then the bottom sheet with the collapsible Quests and Vote history sections, then the step panel and action bar, which are always in view. At 1440px: the title top left and a right rail. As in the prototype, nothing scrolls sideways.

### Derived values (client, from `GameView` only)

| Name           | From                                                                                                                                              | Example copy                        |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| `leaderName`   | `players` and `leaderId`                                                                                                                          | "Kay"                               |
| `nextLeaders`  | the next 2 seats after the leader, clockwise in `players`                                                                                         | "Kay leads. Next: Mira, then Bram." |
| `waitingNames` | the players still to act in this phase, in seat order, with "(away)" added where `connected` is false                                             | "Waiting for Kay and Mira (away)."  |
| `isYourTurn`   | role_reveal and `!youConfirmed`; team_building and you lead; team_vote and `yourVote === null`; quest and `onTeam` and you are not in `playedIds` |                                     |
| `newReveal`    | the view changed so that `proposals.length` grew (vote reveal), or a quest went from `current` to `success` or `fail` (quest reveal)              |                                     |

### Away markers (all slices)

Read `players[].connected`. When a seat's player is away:

- the figure dims;
- the tag gets a crescent moon and the word "Away", and the edge turns dashed (as in the design system);
- they appear in `waitingNames` with "(away)" after their name.

The seat is kept, and the game waits for them. There is no kick in the game.

- Motion: a 420ms dim, and the label pops in over 250ms. Cues: `away` and `back`.
- Reduced motion: the state is shown at once.

### Tab title (remote play, point 4)

- While the tab is hidden and `isYourTurn` is true, the title is "Your role · Avalon", "Your team to choose · Avalon", "Your vote · Avalon" or "Your quest card · Avalon".
- The title goes back to "Avalon" when the tab is visible again or the turn is done.
- The words depend only on public facts (the phase, the leader, team membership), never on role.
- If sound is on, play the turn's existing cue once when the turn starts: `crown` when you become leader, `deal` when your quest cards arrive. Play nothing extra for the vote, because `propose` already plays when the vote opens.
- Add no new buzz.

### The reveal layer (remote play, point 3)

The engine moves straight to the next phase, and `GameView` has no "revealing" phase. So the client shows each reveal as a layer over the step that has already begun:

1. When `newReveal` is set, the step panel shows the reveal card (the vote tally, or the quest cards and outcome) on top of the new step. The table plays the sequence.
2. A tap anywhere on the table, or the Skip button, ends the motion on this phone only. The card stays.
3. The card stays until the player taps "Continue". This is the one place a reveal gets a button: everyone reacts on the call at a different moment.
4. If you are the new leader, picking still works underneath. Draft changes from the leader never close anyone's reveal card.
5. A phone that loads, reloads or reconnects after the change gets no reveal layer: there is nothing to compare its first view with. It shows the end state: the latest entry in Vote history and the quest track.

---

## Slice 3a: role reveal and the table shell

Builds the parts every later step sits in: the role card, the shell (tags, quest track, scoreboard, the Vote history section, the step panel, the action bar), the "Your role" control, away markers, the waiting line, the turn line, the tab title, and a holding panel for phases Phase 3 does not draw.

### Screens and states

| Screen              | State                                                                                                                                                 | Reads                                                                             |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Role card           | Closed: clouds, with "Press and hold to part the clouds"                                                                                              | `phase.name === "role_reveal"`                                                    |
|                     | Held: the constellation, the role name, Good or Evil with a shield or dagger, the one-line summary, and what you know with names                      | `you.role`, `you.alignment`, `you.knowledge`, `players` (names)                   |
|                     | Released after the first hold: "Continue to the table" unlocks                                                                                        | local `heldOnce`                                                                  |
|                     | Confirmed: "Waiting for Kay and Mira." Your pip lights                                                                                                | `phase.confirmedIds`, `phase.youConfirmed`, `players[].connected`                 |
| Table shell         | The tags and figures, the quest track (5 moons, team sizes), the score, the rejected-team pips, and the Vote history section (empty: "No votes yet.") | `players`, `quests`, `questIndex`, `score`, `rejections`, `proposals`, `leaderId` |
| "Your role" control | A small button on every table step. It holds to reveal the same card face, and unmounts on release                                                    | `you.*`                                                                           |
| Holding panel       | Shown in `lady`, both `assassination` shapes and `game_over`. It is the same for every viewer and shows no seat, role or name                         | `phase.name`                                                                      |

The camera moves from the lobby to the role card (1.6s), then from the role card to the table (1.2s). A direct load or reduced motion cuts.

### Copy

- Eyebrow: "For your eyes only". Title: "Your role".
- Notice: "Keep this screen to yourself. Look only when no one else can see, and stop sharing your screen on the call."
- Card instruction: "Press and hold to part the clouds".
- Screen reader label: "Your role. Press and hold to see it."
- The knowledge lines are as in `role-face.tsx` ("These players are Evil: …", "Your fellow Evil players", "One of these is Merlin", "You know no one", and the Mordred and Oberon notes).
- Button, disabled until the first hold: "Continue to the table". The hint next to it is "Hold the card first." Pressing it sends `confirm_role`.
- After confirming: "You're ready. Waiting for Kay and Mira." When everyone has confirmed, the table opens.
- Turn line, on every table step under the title: "Kay leads. Next: Mira, then Bram." When you lead: "You lead. Next: Mira, then Bram."
- Rejections, beside the pips: "Rejected 0 of 5".
- Holding panel: "This part of the game isn't ready yet. The next update finishes it."

### Motion and sound (design system "Moments")

| Moment                                                       | Cue                            | Reduced-motion still |
| ------------------------------------------------------------ | ------------------------------ | -------------------- |
| The game starting: the role card rises in (600ms after 80ms) | `start`                        | Card in place        |
| Clouds part: 560ms; the role rises after 90ms                | `clouds-part`, `constellation` | Opens at once        |
| Constellation draws                                          | `constellation`                | Whole figure shown   |
| Letting go: content unmounted at once, clouds close in 280ms | `clouds-close`                 | Closes at once       |
| Confirming: your pip lights in 520ms                         | `confirm`                      | Lit pip              |
| Others confirming                                            | `vote-in` each                 | Lit pips             |
| Away and back                                                | `away`, `back`                 | State shown          |

The card looks and sounds the same for Good and Evil.

Cut: the "Everyone confirmed" swell.

### Done when (evidence)

Screenshots at 390×844 and 1440×900:

- the closed card;
- the held card for Merlin and for the Assassin. Fixed seed, separate captures, never shown next to each other in a PR comment;
- after the first hold;
- confirmed and waiting, with one player away;
- the table shell with the turn line;
- "Your role" held on the table;
- the holding panel.

Reduced-motion screenshots of the same states, 400ms after open.

Video at 390px: hold, release, confirm, the table opening.

Checks:

- After release, `document.body.innerText` contains no role name.
- The tab title reads "Your role · Avalon" while the tab is hidden and the player has not confirmed.

---

## Slice 3b: team building, the vote and the vote reveal

### Screens and states

| Screen                            | State                                                                                                                                                                                                                                 | Reads                                                                |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| Team building, you lead           | The Team list: every player as a 44px row with name, check and "Chosen". Tapping a figure or tag also picks. Each change sends `draft_team`. "Propose this team" is enabled when the count equals `teamSize` and sends `propose_team` | `phase.teamSize`, `phase.draftIds`, `players`, `leaderId === you.id` |
| Team building, someone else leads | The same list, read-only, updating live                                                                                                                                                                                               | `phase.draftIds`                                                     |
| Team vote, not yet voted          | The proposed team in words, then Approve and Reject (`vote`)                                                                                                                                                                          | `phase.teamIds`, `phase.votedIds`, `phase.yourVote === null`         |
| Team vote, voted                  | "Your vote is locked: Approve." Waiting names                                                                                                                                                                                         | `phase.yourVote`, `phase.votedIds`                                   |
| Vote reveal: approved             | The reveal card shows every vote by name, with an icon and a word, and the tally. The new step underneath is the quest                                                                                                                | the latest entry in `proposals` (`votes`, `approved`, `team`)        |
| Vote reveal: rejected             | The same, plus the next rejected pip and the crown passing. The new step underneath is team building                                                                                                                                  | `proposals` (latest), `rejections`, `leaderId`                       |
| Vote history                      | A list by quest: leader, team, "Approved 4 to 1" or "Rejected 2 to 3", and every vote by name when the row is opened                                                                                                                  | `proposals`                                                          |

### Copy

**Team building**

- When you lead: title "Choose your team". Status "2 of 3 chosen". Help text: "Tap a player or their name. You may choose yourself." When the team is complete, the help text becomes "Tap someone again to take them off."
- When someone else leads: title "Kay is choosing". Body "Kay picks three players." Status "Waiting for Kay."
- Team list label: "Team". The chip on a picked row: "Chosen".
- Button: "Propose this team".

**Team vote**

- Title: "Vote on the team". Body: "Kay proposes Wren, Mira and Bram for quest 3."
- Note: "Votes stay hidden until everyone has voted, then all show at once."
- Status: "3 of 5 have voted. Waiting for Kay and Mira." Tags say "Voted" or "Waiting".
- Buttons: "Approve" (tick in a circle) and "Reject" (cross in a diamond).
- After voting: "Your vote is locked: Approve."

**Vote reveal**

- Before the turn: "The votes turn over together".
- Approved: "Approved 4 to 1. The team goes on the quest."
- Rejected: "Rejected 2 to 3. The crown passes to Mira. Rejected 2 of 5."
- When `rejections` is 4, add: "One more rejection and Evil wins."
- Button: "Continue".

### Motion and sound

| Moment                                                                                         | Cue                                       | Reduced-motion still  |
| ---------------------------------------------------------------------------------------------- | ----------------------------------------- | --------------------- |
| Crown arrives (600ms after 200ms)                                                              | `crown`                                   | Crown in place        |
| Pick: the star fills, rays turn out, and "Chosen" pops                                         | `pick` (a step higher each time)          | Lit                   |
| Unpick                                                                                         | `unpick`                                  | Unlit                 |
| Team complete: Propose wakes with one bloom                                                    | `team-complete`                           | Complete, no bloom    |
| Proposing                                                                                      | `propose`                                 | Shown                 |
| Locking your vote: the line rises and the shackle shuts. The motion is the same for both votes | `vote-lock` (+14ms buzz)                  | Locked line           |
| Votes arriving: each tag pops to "Voted"                                                       | `vote-in`                                 | All voted             |
| The wait: the ring turns on seats still to vote                                                | none                                      | Still                 |
| Reveal approved: the breath, every tag turning in one frame, then the tally                    | `suspense`, `votes-turn`, `approved`      | Votes and tally shown |
| Reveal rejected: the same turn, then the pip spins into a star and the crown flies             | `rejected`, `track-advance`, `crown-pass` | End state shown       |

### Done when (evidence)

Screenshots at 390 and 1440, plus reduced-motion stills:

- building as the leader with 0 picked, part picked and complete;
- building as someone else;
- the vote before voting, with one player away;
- the vote after voting;
- the approved reveal, and the rejected reveal at "Rejected 4 of 5";
- Vote history open.

Videos at 390px:

- the approved reveal;
- the rejected reveal;
- a reload during the reveal, which lands on the end state with no replay.

Checks:

- Before the last vote, no viewer's page holds another player's vote (DOM search for "Approve" or "Reject" in the tags).
- Skip on one phone leaves another phone's sequence running.

---

## Slice 3c: the quest, the quest reveal and the end of scope

### Screens and states

| Screen                         | State                                                                                                                                                                                                                                                                                    | Reads                                                                                                  |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Quest, on the team, not played | The hand is closed: "Show my cards", plus a note to check that nobody can see the screen. Open: Success and Fail, identical in size and motion. For a Good player Fail is disabled, with "Good players can only play Success" (see the decision below). Tapping a card sends `play_card` | `phase.onTeam`, `phase.playedIds`, `you.alignment`                                                     |
| Quest, on the team, played     | "Your card is played and locked." No card is shown. `yourCard` is ignored                                                                                                                                                                                                                | `phase.playedIds` includes `you.id`                                                                    |
| Quest, not on the team         | "The team is choosing." Waiting names                                                                                                                                                                                                                                                    | `phase.teamIds`, `phase.playedIds`                                                                     |
| Quest reveal                   | The reveal card: the face-down cards shuffled, turned one at a time, and the outcome. The moon fills, the score rolls, the crown passes. The new step underneath is team building, or the holding panel                                                                                  | `quests[i].status`, `quests[i].failCount`, `quests[i].teamSize`, `quests[i].team`, `score`, `leaderId` |
| End of scope                   | After three successes or three failures, the reveal card plays, then "Continue" goes to the holding panel                                                                                                                                                                                | `phase.name` in `assassination` or `game_over`                                                         |

**Decision to confirm (my pick).** The hand stays closed until the player taps "Show my cards". It closes when the tab is hidden or the card is played. A disabled Fail card reveals Good to anyone looking at the screen, which is a known gap in the design system. A closed hand means the only exposure is a deliberate open. On remote calls the risk that matters is screen sharing, and the notice covers it.

The alternative, two cards that both look enabled with the server refusing Fail from Good, breaks "teach while playing". It would also show a refusal message, which leaks the same fact.

### Copy

**Quest, on the team**

- Title: "Play your card in secret". Body: "On the quest: Wren, Mira and Bram. The cards are shuffled before they turn, so nobody learns whose was whose."
- Before the hand opens: "Show my cards". The hint beside it: "Make sure no one can see your screen."
- Card labels: "Success" (sun) and "Fail" (cracked moon). The disabled note: "Good players can only play Success."
- After playing: "Your card is played and locked."

**Quest, not on the team**

- Title: "The team is choosing". Status: "1 of 3 have played. Waiting for Mira and Bram (away)."

**Quest reveal**

- Before the turn: "The cards turn over".
- Success: "Quest succeeded. No Fail cards were played."
- Failure: "Quest failed. 1 Fail card was played." With 2 or more: "2 Fail cards were played."
- Score line: "Good 2, Evil 1".
- Button: "Continue".

### Motion and sound

| Moment                                                                                             | Cue                                                    | Reduced-motion still    |
| -------------------------------------------------------------------------------------------------- | ------------------------------------------------------ | ----------------------- |
| The quest opens: the camera draws in on the team (1.2s)                                            | none                                                   | Cut                     |
| Cards arriving: 380ms each, 90ms apart                                                             | `deal`                                                 | Cards in place          |
| Playing a card: both turn face down and merge, and the merged card rises. Identical for both cards | `card-play` (+16ms buzz)                               | Locked line, no cards   |
| Others' cards: the count pops                                                                      | `card-in`                                              | Count shown             |
| Shuffled and turned: 2.05s to the outcome, and a tap skips                                         | `shuffle`, `card-success` or `card-fail`, `quest-fail` | Faces and outcome shown |
| The outcome on the moon                                                                            | `quest-success` or `quest-fail`                        | Outcome shown           |
| The score rolls                                                                                    | `score`                                                | New score               |
| The crown passes (at 2.35s)                                                                        | `crown-pass`                                           | Crown on the new leader |

The card backs share one neutral design. The words fade in with the moon, never before the cards turn.

### Done when (evidence)

Screenshots at 390 and 1440, plus reduced-motion stills:

- the closed hand;
- the open hand as Good, and the open hand as Evil;
- played;
- not on the team, with one player away;
- the quest reveal, success and fail;
- the quest track after three results;
- the holding panel.

Videos at 390px:

- the full quest reveal;
- a reload mid-reveal, which lands on the end state.

E2E (from the architecture):

- a five-player game with a fixed seed, at 390px, up to three quest results, including one rejected vote;
- asserts no page ever renders `yourCard`;
- asserts the tab title in each turn while hidden.

---

## Cut (not needed for five players up to three quest results)

- The Lady of the Lake screens (Phase 5). The assassination and game-over screens, and play again (Phase 4). Both are covered by the holding panel.
- The shared table screen (Phase 6, after launch).
- Ambience (fire crackle and night bed), the shooting star, and the "Everyone confirmed" swell.
- The others'-cards pile drop. The count is enough.
- Tuning tag crowding for 8 to 10 players. It must not break, but it is checked at five and seven only.
- Push notifications, a "use headphones" line, emotes, turn timers, in-app voice.
- The share link in the lobby. It's a separate Phase 1 change that I proposed earlier.

## Open questions for the owner

1. The quest hand closed behind "Show my cards" (my pick), or always open?
2. The holding panel copy after the third result, until Phase 4 lands. Fine as written?
