## Summary

<!-- One or two sentences: what this changes and why. -->

## What changed

-

## Evidence

| Check         | Command             | Result |
| ------------- | ------------------- | ------ |
| Format        | `pnpm format:check` |        |
| Lint          | `pnpm lint`         |        |
| Types         | `pnpm typecheck`    |        |
| Unit tests    | `pnpm test`         |        |
| Build         | `pnpm build`        |        |
| Browser tests | `pnpm test:e2e`     |        |
| Restart check | `pnpm test:restart` |        |

Required evidence. Every row is filled in; a row that does not apply says
"n/a" and why. CI shows this pull request's screenshots and short clips
inline in a comment ("Evidence"); link the ones that show your change.

| Change                                                                        | Evidence                                                                                                                                                                                  | Result |
| ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| UI (`src/components`, `src/routes`, `src/styles`)                             | Playwright screenshots at 390px and 1440px of every changed screen and state. A video too when motion, a flow or a reveal is the change. Key videos: .webm pasted inline in a PR comment. |        |
| HTTP (server functions, `/api` routes, the socket upgrade in `src/server.ts`) | `pnpm test:api` (Bruno CLI) output, and a new or updated `.bru` request for each changed endpoint. `bru run` skips WebSocket requests, so a socket change also needs the row below.       |        |
| Socket and room (`src/server/room`, `src/shared/protocol.ts`)                 | Output of an e2e or raw-socket test that sends the new or changed event.                                                                                                                  |        |

## Not verified

<!-- What you did not check, and why. "Nothing" is a valid answer. -->
