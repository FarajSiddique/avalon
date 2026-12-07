# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Groups of friends who play The Resistance: Avalon together, mostly remotely: they are on a voice or video call, and each player uses their own device (often a phone) as their private seat and secret card. Games have 5 to 10 players. Many tables include someone who has never played Avalon before.

## Product Purpose

A browser version of The Resistance: Avalon that lets a group play a full game with nothing but a shared room code. The app replaces the box, the cards and the moderator: it deals roles, runs the night phase, collects votes and quest cards, and reveals results. Success is a group that starts a game in under a minute, finishes it without anyone needing to explain the app, and wants to play again.

## Positioning

- **No moderator.** The app runs the night phase, roles and reveals, so every person at the table gets to play.
- **Nothing can leak.** Roles, votes and who played which quest card stay hidden until the reveal, and the server enforces it. A player's screen only ever shows what that player is allowed to know.
- **A beautiful table.** The painted, starlit 3D Star Table and the moments of drama (reveals, votes, the assassination) are part of the fun, not decoration.
- **Instant to start.** Share a room code. No accounts, no app install.

## Operating Context

- Players talk to each other over voice or video while they play; discussion, accusation and bluffing happen in that call, outside the app.
- Game nights are often in dim rooms at night: screens are read at low brightness.
- Each player holds secret information on their own screen, which must stay private even if someone glances at it (hold-to-reveal).
- A game has a fixed structure: lobby, role reveal, team proposals and votes, quests, up to five rounds, and the assassination.

## Capabilities and Constraints

- 5 to 10 players per room; one room per game, joined by code.
- Server-authoritative: all game state and rules live on the server. A client never receives another player's role before the game ends, any vote before all votes are in, or which player played which quest card.
- Votes and quest cards are revealed simultaneously, after everyone has acted.
- Optional roles and the Lady of the Lake are part of the game (see `.claude/rules/roles.md`).
- Mobile-first, checked at 390px and 1440px.
- Words for game concepts follow `GLOSSARY.md`.
- Open decision: the repository's docs (CLAUDE.md, docs/architecture.md) still describe players in the same room with an optional shared table screen. The owner now names remote play as the main situation; how far in-room play and the shared screen stay supported is undecided.

## Brand Commitments

- Name: Avalon. Theme: Arthurian, medieval, night-time.
- The Starlit Vale design system is final and binding: a painted storybook night (`docs/design-system.md`, `src/styles/tokens.css`). Future work extends it and does not replace it.
- Do not reproduce the art, card designs or trade dress of the published board game.

## Evidence on Hand

- Design system and screenshots: `docs/design-system.md`, `docs/design/screenshots`.
- Architecture and phase plan: `docs/architecture.md`, `docs/plans/`.
- No real player testimonials, usage numbers or press exist yet. Do not invent any.

## Product Principles

1. Secrets are sacred: no design may hint at hidden information early, by layout, timing, motion or sound.
2. Teach while playing: a first-timer follows each step from the screen itself, without a rules lecture.
3. The table is the stage: big moments get drama, routine steps stay fast.
4. One tap from link to seat: nothing stands between a shared code and playing.
5. Built for the dark: comfortable at night, at low brightness, in a long session.

## Accessibility & Inclusion

- WCAG 2.2 AA is a hard floor.
- Never signal meaning with colour alone: Good and Evil, Approve and Reject, Success and Fail each need a shape or icon and a text label.
- Touch targets at least 44 by 44 px.
- Respect reduced-motion preferences; every animated moment has a still alternative.
- Readable at low screen brightness without glare.
