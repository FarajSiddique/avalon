# Avalon

Web-based real-time multiplayer version of The Resistance: Avalon (5 to 10 players).
Hidden loyalty, Good vs Evil across five quests. Players are mostly remote, on a
voice or video call, each on their own device (often a phone), so the app is mobile
first. Medieval, night-time look.

The stack, the folder layout and the reasons behind them are in
`docs/architecture.md`. Read it before changing structure, and before adding a
library: XState, TanStack Query, shadcn/ui and a second database were each ruled out.

TanStack Start reached 1.0 in October 2026 and Cloudflare's tooling moves fast.
Both are newer than most training data: check the current docs (Context7 or the
official sites) before using an API you are not sure about.

## Commands

```
pnpm dev           # app and rooms in Cloudflare's local runtime, http://localhost:3000
pnpm build         # production build into dist/
pnpm start         # serve the production build locally (run pnpm build first)
pnpm lint          # wrangler types + oxlint (fails on any warning) + comment ratchet
pnpm lint:fix      # oxlint autofixes (blank lines, braces, ...), then run pnpm format
pnpm typecheck     # wrangler types + tsc --noEmit
pnpm test          # vitest
pnpm test:e2e      # playwright against the production build (run pnpm build first)
pnpm test:e2e:shard 1/4  # one CI shard, balanced by e2e/durations.json (--list prints the plan)
pnpm test:restart  # proves a room survives a server restart (run pnpm build first)
pnpm test:api      # bruno collection (server must be running on :3000)
pnpm test:api:prod # bruno collection against https://avalononline.app
pnpm screenshots   # regenerate docs/design/screenshots (run pnpm build first)
pnpm format        # prettier
pnpm check         # every gate CI runs: format, lint, types, unit, build, e2e, restart
pnpm test:cpu      # Worker CPU time per path on a live site (wrangler tail)
```

Two files are generated. `worker-configuration.d.ts` (by `wrangler types`, which
`pnpm typecheck` runs) is not committed. `src/routeTree.gen.ts` (by the dev
server or build) is committed, as TanStack recommends, so a fresh clone
typechecks. Never edit it by hand: after adding, moving or removing a route, run
`pnpm build` or `pnpm dev` and commit the result. CI fails if it is stale.

Agents never run `pnpm run deploy`, `wrangler deploy` or `wrangler preview` by
hand. A merge to `main` deploys, and every pull request gets a preview, through
the GitHub workflows (see Deployment in `docs/architecture.md`).

## Rules that must not be broken

**Server-authoritative.** All game state and logic live in the room's Durable
Object. Clients send intents and render what they are sent.

- Never trust the client for role assignment, votes or quest cards. Validate every
  action in the reducer against the full state.
- The only code that may turn room state into something sent to a client is
  `projectView` and `projectWatchView` in `src/server/room/project-view.ts`.
  `projectView` builds one `RoomView` per player. `projectWatchView` builds the
  one `WatchView` sent to every admitted big screen: it is the only view sent to
  more than one socket, because it carries nothing private (ADR 0016). Never send
  any other message to every socket, and never send a `RoomState` or `GameState`.
- A client must never receive: another player's role before the game ends, a vote
  before every vote is in, or which player played which quest card.
- Simultaneous reveals: collect every vote and every quest card in the room, then
  reveal all at once.
- Quest cards: keep and send only the count of Fail cards. Discard who played what
  as soon as the quest resolves.
- Randomness in game logic comes from the injected `Rng`, never `Math.random`.

**The room object forgets.** A Durable Object sleeps whenever it is idle and loses
its memory. In `src/server/room/room-object.ts`:

- Save the room to storage after every change. Fields on the class are only a cache.
- A socket's seat lives in its attachment. Who is connected is read from the live
  sockets, never stored.
- Anything that must happen later is an alarm. Never `setTimeout` or `setInterval`.
- Keep rules out of this file. They are pure functions in `state.ts` and
  `src/server/game`, tested in plain Node.
- `pnpm test:restart` must keep passing.

**No effects** (enforced by oxlint). `useEffect`, `useLayoutEffect` and
`useInsertionEffect` are banned. Subscribe with `useSyncExternalStore` (or a
Zustand store), do element set-up in a ref callback that returns a clean-up, and
react to the user in event handlers. See "Effects" in `docs/architecture.md`.

**Import boundaries** are enforced by oxlint, except one: keep
`src/shared/protocol.ts` free of runtime dependencies, so zod stays out of the
browser. See "Import rules" in `docs/architecture.md`.

## Conventions

Folders, names, exports, tests and pull requests: `.claude/rules/code-standards.md`.
Colours, fonts, touch targets, contrast and hiding secret information on screen:
`.claude/rules/design-system.md`.
Run `pnpm check` before pushing; a pre-commit hook checks format and lint on
staged files.

- **No comments** (oxlint plus `pnpm comments:check`). Say it in code: names,
  types, tests. A non-obvious decision goes in `docs/adr/`, a known hack in a
  GitHub issue. Only tool directives stay, and an `oxlint-disable-next-line`
  names the rule and gives a reason after `--`. `comments-baseline.json`
  ratchets the comments left over: never raise it, and run
  `pnpm comments:ratchet` after deleting some. `/delete-comment` does the
  clean-up. See `docs/adr/0001-no-code-comments.md`.
- Every Zustand store is made with `createDevStore(name, ...)` from
  `src/client/dev-store.ts`, never `createStore` directly. In development each
  store shows in the Redux DevTools extension and on `window.__AVALON_STORES__`
  (state plus recent history). To check state, run `pnpm dev`, then
  `pnpm stores /some/path` (add `--history` for every change), or read the
  registry from Playwright with `page.evaluate`. Production builds list nothing.
- Links use the router's typed `Link` (`to="/room/$code"` with `params`).
- Forms read their fields at submit time and keep submit buttons disabled until
  `useHydrated()` is true, so input typed before the page is interactive is not lost.
- In browser tests, the address changes before the new screen is drawn. Wait for an
  element of the new screen, not for the URL.

## Agent skills

### Issue tracker

Issues live in this repo's GitHub Issues, via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default labels: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root, created lazily. See `docs/agents/domain.md`.
