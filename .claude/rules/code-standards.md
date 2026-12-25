---
paths:
  - "src/**/*"
  - "e2e/**/*"
  - "scripts/**/*"
---

# Code standards

Rules marked (oxlint) fail `pnpm lint`. The rest are checked in review.

- **Folders.** `src/routes` holds route files only: route config, head, and one
  screen component from `src/components`.
  `src/components/<area>/` is `ui` (primitives), `art` (large drawings,
  browser-only), `three` (the three.js Star Table scene, loaded on demand in
  the browser only), `stage` (the shared stage that hosts it), then one
  folder per screen area (`landing`, `lobby`, `table`, ...). `src/client` is
  browser-only code that draws nothing. `src/server/room` and `src/server/game` run only in the Worker.
  `src/shared` is pure. `src/functions` holds server functions. `src/styles`
  holds `app.css` (the entry), `fonts.css`, `tokens.css`, `components.css`
  and `motion.css`.
- **A folder is created with its first file.** No empty folders and no
  placeholder files.
- **Names.** Files are kebab-case (oxlint). Hooks are `use-*.ts`. One component
  per file, named as the file in PascalCase.
- **Exports.** Named exports only (oxlint). Default exports only where a tool
  demands one: config files and `src/server.ts`.
- **Barrels.** No `index.ts` re-export files, except `src/client/sound/index.ts`,
  which is that folder's public surface. (Route files named `index.tsx` are
  routes, not barrels.)
- **Tests.** Unit tests sit beside the source as `<name>.test.ts`. Browser tests
  are `e2e/*.e2e.ts`. Screenshot runs are `e2e/*.shots.ts`. In a browser test,
  open a player with `newPlayer` (`e2e/room-helpers.ts`) and close them with
  `closePlayers` in `afterEach` (oxlint: `browser.newContext` is an error in
  `e2e/*.e2e.ts`). Move a held clock with `clock.fastForward`, never
  `clock.runFor`, which draws every frame (oxlint: `e2e/no-clock-run-for`).
  Wait for the ack, the frame (`drawFrames` or `holdFrames` from `e2e/frames.ts`;
  ast-grep: `no-inlined-frame-wait`), the observer read or the element. A promise that only
  resolves on a timer fails lint (oxlint: `e2e/no-timer-promise`);
  `page.waitForTimeout` is the same guess but is not linted yet, so add none.
- **Spec checks have tests.** A phase spec in `docs/plans` (`# Phase 5c spec: ...`)
  numbers its checks under `**Checks**`, and each check is named by the test
  that proves it: a Playwright tag `@5c-check-3`, the end of a Vitest title,
  or a step's log line in `scripts/restart-check.mjs`
  (`scripts/lib/spec-checks.test.mjs`).
- **Dependency direction.** Routes use components; components use client and
  shared; server uses shared; functions use server and shared. oxlint enforces
  the forbidden directions (`no-restricted-imports` in `oxlint.config.ts`).
- **Randomness.** No `Math.random` in `src/server` or `src/shared` (oxlint).
- **Logging.** `console.error` and `console.warn` only, and only for things a
  person must act on (oxlint).
- **No comments** (oxlint, `scripts/lint/comments-plugin.mjs`, and
  `pnpm comments:check` for CSS, YAML, JSONC and the git hook). Decisions go in
  `docs/adr/`, hacks in GitHub issues. Leftovers are counted per file in
  `comments-baseline.json`, which only goes down (`pnpm comments:ratchet`).
- **Lint exceptions.** An `oxlint-disable` comment, the one kind of comment
  allowed, always names the rule and carries a reason after `--`.
- **Structural rules.** `rules/*.yml` are ast-grep rules (`pnpm lint:structure`).
  Use one when the mistake is a shape in the syntax tree. A plain string ban
  stays an oxlint rule or a Vitest source scan.
- **Commits and pull requests.** Conventional commit subjects. Every pull
  request uses `.github/pull_request_template.md` and fills in Evidence.
- **Evidence by change.** A UI change (`src/components`, `src/routes`,
  `src/styles`) shows Playwright screenshots at 390px and 1440px of every
  changed screen and state, and a video when motion, a flow or a reveal is
  the change. An HTTP change (server functions, `/api` routes, the socket
  upgrade in `src/server.ts`) shows `pnpm test:api` output and adds or
  updates a `.bru` request per endpoint (`bru run` skips WebSockets). A
  socket or room change (`src/server/room`, `src/shared/protocol.ts`) shows
  an e2e or raw-socket test sending the event. A row that does not apply
  says "n/a" and why. CI shows the screenshots and clips inline in a comment.
- **Before you push.** `pnpm check` runs every gate CI runs. The pre-commit
  hook (`.githooks/pre-commit`, turned on by `pnpm install`) checks format and
  lint on staged files.
