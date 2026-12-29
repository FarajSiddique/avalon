---
paths:
  - "src/server/**/*"
  - "src/shared/**/*"
---

# Game Rules

The tables below are implemented in `src/shared/constants.ts`. Keep the two in sync.

## Objective

- **Good wins** by completing 3 quests, if the Assassin then fails to name Merlin.
- **Evil wins** if 3 quests fail, OR 5 team proposals in a row are rejected, OR the
  Assassin correctly names Merlin after Good completes 3 quests.

## Player counts

| Players | Good | Evil |
| ------- | ---- | ---- |
| 5       | 3    | 2    |
| 6       | 4    | 2    |
| 7       | 4    | 3    |
| 8       | 5    | 3    |
| 9       | 6    | 3    |
| 10      | 6    | 4    |

## Quest team sizes

| Quest | 5p  | 6p  | 7p  | 8p  | 9p  | 10p |
| ----- | --- | --- | --- | --- | --- | --- |
| 1st   | 2   | 2   | 2   | 3   | 3   | 3   |
| 2nd   | 3   | 3   | 3   | 4   | 4   | 4   |
| 3rd   | 2   | 4   | 3   | 4   | 4   | 4   |
| 4th   | 3   | 3   | 4   | 5   | 5   | 5   |
| 5th   | 3   | 4   | 4   | 5   | 5   | 5   |

> **Special rule:** the 4th quest in games with 7 or more players needs **at least
> 2 Fail cards** to fail (`failsRequired`).

## Phases

The engine is a typed reducer (`src/server/game/engine.ts`), called by the room's
Durable Object, which saves the result after every action. The phase is a
discriminated union, `Phase`, mirrored for clients as `PhaseView` in
`src/shared/views.ts`.

```
lobby (no game state)
  → role_reveal            every player confirms they have seen their role
  → team_building          the leader drafts and proposes a team
  → team_vote
      → rejected, fewer than 5 in a row → team_building (leader moves clockwise)
      → 5th rejection in a row          → game_over (Evil wins)
      → approved                        → quest
  → quest                  team members play Success or Fail
      → 3 failed quests                 → game_over (Evil wins)
      → 3 successful quests             → assassination
      → otherwise                       → lady (if enabled, after quests 2, 3, 4) → team_building
  → assassination          the Assassin names Merlin → game_over
```

From any phase before `game_over` the host can end the game early (`room:end`):
the room returns to the lobby, nobody wins and no role is shown (ADR 0017).
At `game_over` the way back is `room:reset`.

There are no separate "reveal" phases. A finished vote is a
`ProposalRecord` in `proposals`; a finished quest is an entry in `quests`. Clients
animate the reveal when those lists grow. The only server timer is the optional
turn timer below, a stored deadline run by the room's alarm.

## Team building

1. The leader proposes a team of the required size (they may include themselves).
2. All players vote Approve or Reject at the same time.
3. A strict majority of Approve sends the team on the quest. A tie or a majority of
   Reject fails the proposal.
4. The leader moves one seat clockwise after every vote, approved or not.
5. Track `rejections` (in a row, for the current quest). Reset to 0 on approval.
   The 5th rejection in a row means Evil wins at once.

## Quest

1. Each team member secretly plays Success or Fail.
2. Good players **must** play Success: the server refuses a Fail from a Good player.
   Evil players may play either.
3. When the last card is in, the server counts the Fail cards, keeps only the count
   and discards who played what. Clients are sent the count.
4. The quest fails if `failCount >= failsRequired`.

## Turn timer (optional)

- The host picks Off (default), 30, 60, 90 or 120 seconds (`settings.turnTimer`,
  `TURN_TIMER_SECONDS`).
- Timed: the leader's pick (`team_building`), the vote (`team_vote`), the quest
  cards (`quest`) and the Lady's pick (`lady`). Untimed: role reveal and the
  assassination.
- Each timed phase stores an absolute deadline when it opens. A draft keeps it. A
  phase that opens behind a vote or quest reveal gets 8 s more (`REVEAL_GRACE_MS`).
- On timeout: a missing vote counts as Approve; a missing quest card counts as
  Success; a slow leader's lead passes to the next seat and counts as one
  rejection (the 5th in a row means Evil wins); a slow Lady's holder has a random
  eligible player examined for them (from the injected `Rng`), sees the answer
  as usual, and the token passes.
- Every timeout goes in the public `timeouts` log. A quest timeout records only the
  quest, never who or how many.
- With the timer on, quest progress is sent as a count only (`playedCount`), never
  who has played. With it off, `playedIds` is sent as before.
- The deadline is in storage and the room's single alarm covers it, so it survives
  a restart. See `docs/adr/0014-turn-timer.md`.

## Assassination

After Good completes 3 quests, Evil may talk it over out loud. The Assassin names
one player as Merlin. Correct: Evil wins. Wrong: Good wins. The candidates offered
to the Assassin are every player except the Assassin and the allies the Assassin
already knows (do not exclude Oberon, that would reveal him).

## Optional: Lady of the Lake

- Starts with the player to the first leader's right.
- After the 2nd, 3rd and 4th quest, the holder examines one other player's
  alignment (Good or Evil, not the role). Only the holder learns the result.
- The token passes to the examined player. A player who has held it cannot be
  examined. Used exactly 3 times per game. Best with 7 or more players: it is
  allowed with fewer, and the host settings show a settings hint, never a
  blocker.

## Protocol

Defined and typed in `src/shared/protocol.ts`, validated in
`src/shared/schemas.ts`. See "Protocol" in `docs/architecture.md` for the full
table.

- Creating a room is a server function, `createRoom` (`src/functions/rooms.ts`).
- Everything else is a request on the room's WebSocket (`/api/socket/CODE`):
  `room:join`, `room:resume`, `room:watch`, `screen:admit`, `room:leave`,
  `lobby:ready`, `lobby:settings`, `lobby:kick`, `lobby:start`, `game:action`,
  `room:reset`, `room:end`. Each is
  `{ id, event, payload }` and is answered by one `{ type: "ack", id, result }`.
- `game:action` carries a `GameAction`: `confirm_role`, `draft_team`,
  `propose_team`, `vote`, `play_card`, `lady_examine`, `assassinate`.
- The room pushes `{ type: "state", view }` (a full `RoomView` for that one player,
  or the one public `WatchView` to an admitted big screen) and
  `{ type: "closed", reason }`. There are no partial updates, and the watch view is
  the only message sent to more than one socket (ADR 0016).
