# Avalon architecture

Status: decided at checkpoint 1 (November 2026). The next run builds the full
game from the plan at the end of this document without reopening these
decisions. Answered and open points are listed in
[Owner decisions](#owner-decisions).

## Decisions at a glance

| Topic              | Decision                                                                                                           |
| ------------------ | ------------------------------------------------------------------------------------------------------------------ |
| App                | One TanStack Start app (React 19, TypeScript strict, Tailwind CSS v4, Vite), one `package.json`, pnpm.             |
| Hosting            | One Cloudflare Worker. It serves the pages and routes each room's WebSocket to that room's Durable Object.         |
| Real-time          | Plain WebSockets, one per browser tab, to the room's Durable Object. No Socket.IO.                                 |
| Game logic         | A plain typed reducer on the server. No XState.                                                                    |
| Room state         | One Durable Object per room, addressed by room code. The room is saved to the object's storage after every change. |
| Identity           | No accounts. A random seat token per player per room, kept in the browser's `localStorage`, hashed on the server.  |
| Hidden information | The room sends each player one full, filtered view (`RoomView`). Raw room state never leaves the room object.      |
| Client state       | The latest `RoomView`, in a Zustand vanilla store read with `useSyncExternalStore`. No client game logic.          |
| UI kit             | Hand-built components on design tokens. No shadcn/ui.                                                              |
| Tests              | Vitest for pure logic, Playwright for multi-browser flows against the built Worker, Bruno for the health check.    |

## How this was decided

Checkpoint 1 took three steps, and this document keeps the reasoning for each.

1. **First build: Next.js with a custom Node server and Socket.IO** (Option A
   below). It was built and proven in this repo, then replaced.
2. **The owner chose Cloudflare as the host** (15 November 2026), after the
   comparison below showed Durable Objects to be the best serverless fit.
3. **The framework changed from Next.js to TanStack Start**, because on
   Cloudflare Next.js runs through a beta or buggy adapter and this app uses
   almost none of what Next.js is good at. See
   [The framework decision](#the-framework-decision).

The app was ported and the same real-time round trip was proven again, this
time through a Durable Object in Cloudflare's local runtime. Nothing has been
deployed.

## The real-time and hosting decision

### The constraint, and what changed

The game needs a connection that stays open, and a server that owns the game
state and decides what each player may see.

The brief for this checkpoint assumed that Vercel functions cannot hold
WebSockets. **That is no longer true.** Vercel made WebSocket support in
Vercel Functions generally available on 20 October 2026. The comparison
therefore covers four options.

Facts in this section were checked against vendor pages on 15 November 2026.
Sources are listed at the end of the section. Prices and limits change, so
check them again before paying for anything.

### Option A: a custom Node server with Socket.IO, one always-on service

This is what checkpoint 1 built and proved first, on Next.js. `server.ts`
creates one Node HTTP server. Next.js handles normal requests.
Socket.IO handles the WebSocket upgrade on `/api/socket`. Both run in the same
process, so the socket handlers can keep every room in a plain `Map`.

- **Server-authoritative hidden information.** The process holds the full game
  state in memory. Nothing else has it. Clients send intents; the server
  validates them and changes state.
- **Per-player filtering.** After each change the server calls
  `projectView(room, playerId)` once per player and emits the result to that
  player's private Socket.IO channel. It is one function call and one emit.
- **Reconnection.** Socket.IO reconnects by itself. The client then sends its
  seat token (`room:resume`) and the server binds the new socket to the old
  seat and sends the current view. A full view on every change means there is
  no missed-event replay to build.
- **Room state storage.** Process memory. No database, no cache, nothing to
  keep in sync. State is lost when the process restarts, so every
  deploy ends the games in progress.
- **Cost.** One small service. Railway Hobby is 5 USD a month and includes
  5 USD of usage; a small Node process fits inside that. Fly.io's smallest
  machine (shared-cpu-1x, 256 MB) is 2.19 USD a month, though Next.js is more
  comfortable with 512 MB.
- **Costs of this option.** It cannot be deployed to Vercel (a custom server
  cannot run there), so no Vercel preview deployments. It must run as exactly
  one instance: two instances would each have their own rooms. A deploy drops
  live games. You run a server process, with a health check.

### Option B: Next.js on Vercel plus a managed real-time service

Vercel hosts the pages. A second service carries the live connection.

| Service                                 | What it is                                                              | Where the authoritative game logic would run                                                                                                                  | Hidden information and per-player filtering                                                                                                                                              | State storage                                                                                                             | Cost (hobby scale)                                                                                         |
| --------------------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| PartyKit, now PartyServer on Cloudflare | A small server per room, on Cloudflare Workers and Durable Objects.     | In the room's Durable Object. This is a real authoritative server and the closest match to Option A.                                                          | Good: the room object sends a different message to each connection.                                                                                                                      | The Durable Object's memory plus its built-in storage. Memory resets on hibernation, so state must be written to storage. | Free plan covers it (100,000 requests a day). Paid starts at 5 USD a month.                                |
| Ably                                    | Hosted publish and subscribe channels.                                  | Not in Ably: it does not run your code. Logic would run in Vercel functions, which are stateless, so state needs a database (for example Redis) with locking. | Possible with one private channel per player, restricted by token capabilities issued by your server. Every state change becomes up to ten publishes to ten channels.                    | A database you add (a third piece).                                                                                       | Free tier: 6 million messages a month, 500 concurrent connections. Paid starts at 35 USD a month.          |
| Liveblocks                              | Shared presence and conflict-free storage, changed directly by clients. | Not a fit. The model is "clients edit shared state". A backend can edit storage too, but the product is not built around a server that decides.               | Poor fit: storage permissions are per room, not per user, so one room cannot hide part of its state from one player. You would need a room per player and a server to copy state around. | Liveblocks storage, readable by everyone in the room.                                                                     | Free tier: 500 monthly active rooms, 10 simultaneous connections per room (exactly the 10-player maximum). |

Notes:

- The original hosted PartyKit platform shut down in October 2026. The
  successor is the `partyserver` library on your own Cloudflare account. So
  this option means a Cloudflare account, a second deploy target, a second
  runtime (Workers, not Node), and game code that lives outside the Next.js
  app. It breaks the "one Next.js app" goal most cleanly of all the options
  that would actually work well.
- Reconnection in Option B is handled by each vendor's client library. All of
  them reconnect on their own; resuming a seat is still our code.

### Option C: Next.js on Vercel with Vercel's own WebSockets (new)

Vercel Functions can now accept WebSockets on all plans (Fluid compute
required). In Next.js this needs `upgradeWebSocket()` from `@vercel/functions`,
because Next.js itself has no upgrade API.

- **It is the only option that is literally "one Next.js app on Vercel".**
- **Connections are cut at the function's maximum duration:** 300 seconds on
  Hobby, 800 seconds on Pro. Every phone would reconnect at least every five
  minutes on Hobby.
- **A reconnect can land on a different instance,** and Vercel's own guidance
  is to keep rooms and state in an external store such as Redis, not in
  memory. So state storage is Redis (a second service and account), every game
  action becomes a locked read-modify-write against Redis, and reaching the
  other players' sockets needs publish and subscribe between instances.
- **Hidden information and filtering** still work (the function sends each
  socket its own view), but the function holding a player's socket is not
  necessarily the one that processed the action, so views travel through the
  publish and subscribe layer. That layer then carries secret data and must be
  treated as such.
- **Socket.IO does not fit** inside a Next.js route handler there, so
  acknowledgements, reconnect and heartbeats would be hand-written on raw
  WebSockets. The API is Vercel-only, which changes local development.
- **Cost.** Vercel Hobby is free but limited to non-commercial use. Redis is
  extra (free tiers exist).

### Option D: Cloudflare Workers and Durable Objects (chosen)

One Worker serves the app and also exports a Durable Object class. Each room
is one Durable Object.

- **Server-authoritative hidden information.** A Durable Object is a small
  single-threaded server with its own storage, addressed by name (the room
  code). One object per room is exactly this game's shape: one authority per
  room, nothing shared between rooms.
- **Per-player filtering.** The room object holds every player's WebSocket
  and sends each one its own view, built by `projectView`.
- **Reconnection.** Sockets stay connected while the object sleeps
  ("hibernation"). The browser reconnects by itself after a drop and takes
  its seat back with its token.
- **Room state storage.** The object's memory is wiped whenever it sleeps
  (after about 10 seconds idle), so the room is written to the object's
  built-in storage after every change and loaded when it wakes. Timers
  become alarms.
- **Deploys and restarts.** The room is in storage, and since 30 October
  2026 a deploy no longer drops sleeping sockets. Games survive deploys.
  This was Option A's biggest weakness. It is proven locally here: a room
  survives a full restart of the server process, and both players reconnect
  and keep their seats without reloading the page.
- **Cost.** The free plan covers this game (100,000 requests a day; 20
  incoming WebSocket messages count as one request; sleeping time is not
  billed). Paid starts at 5 USD a month. Nothing is billed while nobody
  plays.

What it costs:

- **Socket.IO does not run on Workers.** The transport is plain WebSockets
  with a small request and answer layer of our own
  (`src/client/connection.ts`).
- **Nothing may live only in memory.** Every change is saved, each socket
  remembers its seat in its attachment, and anything that must happen later
  is an alarm. This is a discipline, kept by review and by the restart check.
- **Free-plan CPU is 10 ms per request.** Fine for the room object and the
  plain pages. Server-rendering the art-heavy Starlit screens measured about
  twice that on the live Worker, so the game screens must render in the
  browser. See the measurements under [Deployment](#deployment).

Cloudflare Containers (generally available, paid plan only) could have run
the Option A server unchanged, but containers sleep, lose their disk and are
reached through a Durable Object anyway. That is Option A with more parts.

### Comparison

|                                   | A: Node server, one service       | B: Vercel + PartyServer         | B: Vercel + Ably                         | C: Vercel WebSockets + Redis               | D: Cloudflare Worker + Durable Objects |
| --------------------------------- | --------------------------------- | ------------------------------- | ---------------------------------------- | ------------------------------------------ | -------------------------------------- |
| Pieces to deploy                  | 1                                 | 2                               | 3 (Vercel, Ably, database)               | 2 (Vercel, Redis)                          | 1                                      |
| One app, one deploy               | Yes                               | No                              | Code yes, services no                    | Code yes, plus one service                 | Yes                                    |
| Where game state lives            | Process memory                    | Durable Object                  | External database                        | Redis                                      | Durable Object storage                 |
| Authoritative logic               | In process                        | In the room object              | Stateless functions with locking         | Stateless functions with locking           | In the room object                     |
| Per-player filtering              | Function call, emit per player    | Send per connection             | One channel per player, token-restricted | Per socket, through publish and subscribe  | Function call, send per socket         |
| Reconnection                      | Socket.IO, then resume with token | Library, then resume with token | Library, then resume with token          | Hand-written; forced every 5 to 13 minutes | Small client, then resume with token   |
| Survives a deploy                 | No                                | Yes                             | Yes                                      | Yes                                        | Yes (proven locally)                   |
| Local development matches hosting | Yes                               | Two dev servers                 | Needs the service or a mock              | Needs Vercel's dev tooling and Redis       | Yes, same runtime                      |
| Monthly cost at hobby scale       | About 5 USD                       | 0 to 5 USD                      | 0 USD until limits, then 35 USD and up   | 0 USD on free tiers (non-commercial)       | 0 USD on the free plan                 |
| Accounts to create                | 1                                 | 2                               | 3                                        | 2                                          | 1                                      |

### Decision: Option D

Avalon's state is tiny, changes a few times a minute, and has two hard
requirements: one authority per room, and secrets that never reach the wrong
client. Options A and D both give exactly that, with filtering as one pure
function. D adds what A could not: games survive deploys, nothing runs or
bills while nobody plays, and there is no single process to keep alive.

What D costs is discipline about memory (above) and a host-specific server
entry. The game engine, `projectView`, the view and protocol types and every
screen do not know which host they run on.

### Sources (read 15 November 2026)

- Vercel WebSockets: <https://vercel.com/docs/functions/websockets>,
  <https://vercel.com/changelog/websocket-support-is-now-generally-available>
- Vercel function limits: <https://vercel.com/docs/functions/limitations>
- Vercel Hobby plan terms: <https://vercel.com/docs/plans/hobby>
- Next.js custom server: <https://nextjs.org/docs/app/guides/custom-server>
  (also in `node_modules/next/dist/docs/01-app/02-guides/custom-server.md`)
- Socket.IO with Next.js: <https://socket.io/how-to/use-with-nextjs>
- PartyKit shutdown and PartyServer:
  <https://docs.partykit.io/guides/migrate-to-partyserver/>
- Cloudflare Durable Objects pricing:
  <https://developers.cloudflare.com/durable-objects/platform/pricing/>
- Ably pricing and capabilities: <https://ably.com/docs/platform/pricing>,
  <https://ably.com/docs/auth/capabilities>
- Liveblocks pricing and permissions: <https://liveblocks.io/pricing>,
  <https://liveblocks.io/docs/products/sync/permissions>
- Railway pricing and deployments:
  <https://docs.railway.com/reference/pricing/plans>,
  <https://docs.railway.com/reference/deployments>
- Fly.io pricing and autostop: <https://docs.fly.io/about/pricing>,
  <https://docs.fly.io/reference/fly-proxy-autostop-autostart>
- Next.js on Cloudflare Workers:
  <https://developers.cloudflare.com/workers/framework-guides/web-apps/nextjs/>,
  <https://github.com/cloudflare/vinext>, <https://opennext.js.org/cloudflare>
- Durable Objects WebSockets, lifecycle, deploys and pricing:
  <https://developers.cloudflare.com/durable-objects/best-practices/websockets/>,
  <https://developers.cloudflare.com/changelog/post/2026-10-30-durable-objects-deferred-code-updates/>,
  <https://developers.cloudflare.com/durable-objects/platform/pricing/>
- PartyServer and partysocket:
  <https://github.com/cloudflare/partykit/tree/main/packages/partyserver>
- Cloudflare Containers: <https://developers.cloudflare.com/containers/faq/>

Not confirmed from a primary source: whether a Durable Object exported from
a custom server entry runs under every local dev flow. It does under
`vite dev` and `vite preview` with the Cloudflare Vite plugin, which is what
this repo uses and tests.

## The framework decision

With Cloudflare as the host, the choice was between Next.js 16 and TanStack
Start. Facts checked on 15 November 2026.

|                                | Next.js 16 on Cloudflare                                                                                                                                                   | TanStack Start on Cloudflare                                                               |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| How it runs on Workers         | Through `vinext` (beta, Cache Components incomplete) or OpenNext (open bugs with Cache Components on 16.4). Cloudflare's official Next.js adapter is still in development. | Official guides from Cloudflare and from TanStack. Cloudflare built the Vite integration.  |
| Local development              | Next.js runs in Node. The Worker runtime is only used in a preview step.                                                                                                   | `vite dev` runs the server code in Cloudflare's local runtime, the same one as production. |
| Where the room server plugs in | A custom worker entry wrapped around an adapter's output.                                                                                                                  | A documented custom server entry (`src/server.ts`) that exports the Durable Object class.  |
| What this app uses of it       | Very little: no Server Components, caching or image pipeline.                                                                                                              | Routes, typed links and params, one server function, the server entry.                     |
| Maturity                       | Very mature, but not on this host.                                                                                                                                         | 1.0 stable since 13 October 2026. Young, with frequent releases.                           |

**Decision: TanStack Start.** The app is a client-rendered game driven by a
socket. Next.js's strengths go unused here, and on Cloudflare it works against
the platform. Moving to Cloudflare already meant replacing Socket.IO and the
in-memory store, so the framework changed in the same step, before any game
logic existed.

What it costs, plainly:

- The framework is one month past 1.0. Work from the current docs, not from
  memory.
- Static prerendering and SPA mode have open bugs with the Cloudflare plugin
  (TanStack/router issues 7481, 6330, 7740, 7527). This app uses plain server
  rendering, the default, which avoids both. Do not turn those features on
  without checking the issues.
- There is no `next/font`. Fonts are self-hosted with Fontsource packages
  (same open licences).

Sources:
<https://developers.cloudflare.com/workers/framework-guides/web-apps/tanstack-start/>,
<https://tanstack.com/blog/tanstack-start-1-0>,
<https://tanstack.com/start/latest/docs/framework/react/guide/server-entry-point>,
<https://tanstack.com/start/latest/docs/framework/react/guide/hosting>,
<https://developers.cloudflare.com/workers/vite-plugin/>.

## App structure

```
avalon/
├── wrangler.jsonc               The Worker: entry file and the ROOM Durable Object binding
├── vite.config.ts               Cloudflare plugin, Tailwind, TanStack Start, React
├── src/
│   ├── server.ts                The Worker entry: sockets go to room objects, the rest to TanStack Start
│   ├── router.tsx               Router setup
│   ├── routes/                  File-based routes
│   │   ├── __root.tsx           Document shell, global styles, not-found page
│   │   ├── _app/route.tsx       Pathless layout for the real app: AppShell, which owns the stage
│   │   ├── _app/index.tsx       Landing (/): create or join a room, on the 3D Star Table
│   │   ├── _app/room.$code.tsx  The room (/room/$code): lobby and game, one screen driven by RoomView. Browser only
│   │   └── api/health.ts        Liveness check (a server route)
│   ├── components/              Screens and components of the real app, one folder per area
│   │   ├── ui/                  Primitives (icons, switch, sound toggle, title mark) and AppShell
│   │   ├── art/                 The night sky and other large drawings. Browser only
│   │   ├── three/               The Star Table scene (three.js). Loaded on demand, browser only
│   │   ├── stage/               The shared stage that hosts the scene, and its store
│   │   ├── ui/no-webgl-notice.tsx  The 3D gate's notice (no WebGL, or the GPU dropped it)
│   │   ├── landing/             LandingScreen, LandingArt, StartForm (flies the camera into the room)
│   │   ├── lobby/               The lobby on the Star Table: LobbyScreen, actions, look picker, player list, settings
│   │   └── room/                RoomScreen (join form, closed states, then the lobby), connection, host notice
│   ├── styles/                  app.css (entry), tokens.css, fonts.css, components.css, motion.css
│   ├── functions/rooms.ts       Server functions. `createRoom` is the only one
│   ├── shared/                  Used by both sides. Plain TypeScript, plus zod in schemas.ts only
│   │   ├── constants.ts         Game tables: team balance, quest sizes, fail rule, limits
│   │   ├── avatar.ts            A player's look: the trait lists, Avatar, avatarFor
│   │   ├── roles.ts             Role catalogue
│   │   ├── views.ts             RoomView: everything a client may ever see
│   │   ├── protocol.ts          Requests, messages, error codes. No runtime dependencies
│   │   ├── schemas.ts           zod validators for everything a browser can send
│   │   └── copy.ts              Player-facing sentences built from views
│   ├── server/                  Runs only in the Worker. Never imported by browser code
│   │   ├── room/room-object.ts  The Durable Object: storage, sockets, alarms
│   │   ├── room/state.ts        Room state and the rules for changing it. Pure
│   │   ├── room/project-view.ts The only function that turns room state into a RoomView
│   │   ├── room/code.ts         Room code generation
│   │   └── game/                The engine (next run): state, setup, reducer, knowledge
│   ├── client/                  Browser-only helpers
│   │   ├── connection.ts        The room WebSocket: reconnect, heartbeat, request and answer
│   │   ├── session.ts           Seat tokens in localStorage
│   │   ├── room-client.ts       Holds the latest RoomView
│   │   ├── use-room.ts          React hook over room-client
│   │   ├── use-hydrated.ts      True once React has taken over the page
│   │   ├── webgl.ts, use-webgl-gate.ts  The 3D gate's check, asked once per page
│   │   ├── app-flow.ts          The real app's "next step" rule: the landing to a room flies
│   │   ├── use-hold-to-reveal.ts  Press-and-hold privacy behaviour
│   │   ├── scene-stats.ts       The `?stats=1` scene cost readout: per-frame counts and frame times
│   │   ├── avatar.ts, use-avatar.ts  How a look is shown (labels, art tokens) and the saved choice
│   │   └── sound/               Synthesised sound cues and ambience
├── e2e/                         Playwright: *.e2e.ts (behaviour), *.shots.ts (screenshots)
├── scripts/                     contrast.mjs (WCAG checker), restart-check.mjs (rooms survive a restart), rehearse.mjs (bots for a phone test)
├── bruno/                       Bruno collection for HTTP endpoints
└── docs/                        This document and the design specs
```

### Routes

| Route              | Kind         | Purpose                                                                                                                                                                                                    |
| ------------------ | ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/`                | Page         | Enter a name and create a room, or enter a code to join. On the 3D Star Table; the scene renders in the browser.                                                                                           |
| `/room/$code`      | Page         | Everything from lobby to game over, on the 3D Star Table (the join form too). The screen is chosen from `view.stage` and `view.phase.name`, not from the URL. Rendered in the browser only (`ssr: false`). |
| `/api/health`      | Server route | Returns `{ "status": "ok" }`.                                                                                                                                                                              |
| `/api/socket/CODE` | Not a route  | WebSocket upgrade, sent by `src/server.ts` straight to room CODE's Durable Object.                                                                                                                         |

The game is one route on purpose. Phase changes arrive over the socket, and a
URL per phase would let the address bar disagree with the room.

### Import rules

- **Browser code never imports `src/server/**` or `cloudflare:*`.** That
  covers `src/routes` (except `src/routes/api`), `src/components` and
  `src/client`. Room state and validators stay out of the
  browser bundle.
- **The browser reaches the server in two ways only:** the room WebSocket
  (`src/client/connection.ts`) and server functions in `src/functions` (the
  bundler replaces their bodies with a network call in the browser build).
- `src/shared/**` imports only other shared files, plus zod in `schemas.ts`.
  `protocol.ts` has no runtime dependencies, which keeps zod out of the
  browser bundle.

oxlint enforces these (`no-restricted-imports` in `oxlint.config.ts`). Typed
routes add a second net: a link to a route that does not exist is a type
error.

## The room object

`RoomObject` (`src/server/room/room-object.ts`) is the Durable Object class.
The Worker reaches a room with `env.ROOM.getByName(code)`.

**It sleeps, and its memory is wiped when it does.** Cloudflare puts the
object to sleep whenever it is not handling a message, and wakes it for the
next one. Three rules follow, and every change to this file must keep them:

1. **The room is saved after every change.** `RoomState` is plain JSON under
   one storage key. Fields on the class are only a cache of storage.
2. **Each socket remembers its own seat** in its attachment
   (`{ playerId, screen, tokens, refilledAt, limited }`: the seat, the big
   screen it is (`{ id, tokenHash, admitted }` or `null`, see
   [Big screens](#big-screens)) and its message budget, read and written
   through one helper so binding a seat never resets the budget). Who is
   connected, and whether a big screen is attached, is read from the live
   sockets (`ctx.getWebSockets()`), never stored.
3. **Anything that must happen later is an alarm**, not a `setTimeout`. One
   object has one alarm, so one function works out the earliest moment
   something is due: room expiry, the host hand-over or the turn deadline.

What it does:

| Entry point                  | When                                       | What happens                                                                                                                                                        |
| ---------------------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `create(code, name, avatar)` | Called by the `createRoom` server function | Claims the object for a new room and returns the host's seat token. Returns null if the code is taken.                                                              |
| `fetch(request)`             | A browser opens `/api/socket/CODE`         | Accepts the WebSocket. If there is no room, says so and closes with code 4004.                                                                                      |
| `webSocketMessage`           | A browser sends a request                  | Spends one token of the socket's message budget, validates the envelope and the payload, runs the handler, answers with an `ack` (`RATE_LIMITED` when over budget). |
| `webSocketClose`             | A socket goes away                         | Tells everyone else, and notes the moment if the room is now empty or the host is now away (a seat closing, or the last big screen mid-game).                       |
| `alarm`                      | Expiry, a hand-over or a turn may be due   | Deletes an expired room, hands the host role over, applies a turn timeout, or sets the next check.                                                                  |

Pure logic stays out of this file. `state.ts` holds the rules (create, join,
find a seat, presence, expiry) as functions from old state to new state, and
`project-view.ts` builds views. Both are tested in plain Node.

Heartbeats (`ping` and `pong`) are answered by Cloudflare without waking the
object.

## Game engine: a plain typed reducer

Chosen over XState v5.

- Avalon's flow is a short, mostly linear sequence of phases with a handful of
  branches. There are no parallel states and no nested states. The one timer
  (the optional turn timer) is a stored deadline, not a running clock. A
  discriminated union for the phase and one `switch` covers it.
- The server must validate every action against the full state (is this
  player the leader, is this card legal for their alignment). A reducer that
  returns either a new state or an error does that directly.
- State is plain JSON. The room object writes the whole room to storage
  after every change (see [The room object](#the-room-object)), and plain
  JSON goes in and out of storage as it is. It is also trivial to test, to
  log and to feed to `projectView`.
- One less library and one less mental model in a small codebase.

The engine lives in `src/server/game/` and is pure: no sockets, no storage,
no clock, no `Math.random`. The room object calls it and saves the result.

```ts
// src/server/game/state.ts
interface GameState {
  playerIds: PlayerId[]; // seat order, fixed at start
  roles: Record<PlayerId, Role>;
  settings: GameSettings;
  questIndex: number; // 0 to 4
  leaderIndex: number; // index into playerIds
  rejections: number; // consecutive, for the current quest
  quests: FinishedQuest[]; // { team, failCount, outcome }
  proposals: ProposalRecord[]; // finished votes, with every vote
  phase: Phase;
  lady: { holderId: PlayerId; pastHolderIds: PlayerId[] } | null; // null: rule off
  ladyResults: Record<PlayerId, { playerId: PlayerId; alignment: Alignment }[]>;
}

type Phase =
  | { name: "role_reveal"; confirmedIds: PlayerId[] }
  | { name: "team_building"; draftIds: PlayerId[] }
  | {
      name: "team_vote";
      teamIds: PlayerId[];
      votes: Partial<Record<PlayerId, Vote>>;
    }
  | {
      name: "quest";
      teamIds: PlayerId[];
      cards: Partial<Record<PlayerId, QuestCard>>;
    }
  | { name: "lady" }
  | { name: "assassination" }
  | {
      name: "game_over";
      winner: Alignment;
      reason: WinReason;
      assassinTargetId: PlayerId | null;
    };

// src/server/game/engine.ts
interface Rng {
  /** Uniform integer in [0, max). */
  int(max: number): number;
}

function startGame(
  input: { playerIds: PlayerId[]; settings: GameSettings },
  rng: Rng,
): GameState;

function applyAction(
  state: GameState,
  actorId: PlayerId,
  action: GameAction, // from src/shared/protocol.ts
): { ok: true; state: GameState } | { ok: false; error: ProtocolError };
// No Rng: no move is random. Only startGame (roles, first leader) draws.

// src/server/game/setup.ts
function rolesFor(playerCount: PlayerCount, settings: GameSettings): Role[];
function settingsBlockers(
  playerCount: number,
  settings: GameSettings,
): StartBlocker[];

// src/server/game/knowledge.ts
function knowledgeFor(state: GameState, viewerId: PlayerId): Knowledge;
```

Rules the engine enforces (the full rules are in `.claude/rules/game-rules.md`
and `.claude/rules/roles.md`):

- **Setup.** Roles are Merlin and the Assassin, plus the optional roles the
  host chose, filled with Loyal Servants and Minions to match `TEAM_BALANCE`.
  Roles are shuffled with the injected `Rng`. The first leader is random.
- **Role reveal.** The game waits in `role_reveal` until every player sends
  `confirm_role`.
- **Team building.** Only the leader may `draft_team` (live, for others to
  watch) and `propose_team`. Team size comes from `QUEST_TEAM_SIZES`.
- **Vote.** Each player votes once. Votes are stored but not shown. When the
  last vote arrives, the engine appends a `ProposalRecord` with every vote
  (the simultaneous reveal), then moves on: a strict majority approves; a tie
  rejects. The leader moves one seat clockwise after every vote. The fifth
  rejection in a row ends the game for Evil.
- **Quest.** Only team members play. A Good player's `fail` is refused. When
  the last card arrives the engine counts the Fail cards, stores only the
  count, and discards who played what. The quest fails on `failsRequired`
  Fail cards.
- **After a quest.** Three failures: Evil wins. Three successes: the
  `assassination` phase. Otherwise the Lady of the Lake phase if it applies
  (after quests 2, 3 and 4), then the next `team_building`. A quest that ends
  the game skips her, so she is used at most three times.
- **Lady of the Lake.** The first holder is the player to the first leader's
  right (the seat before the leader in `playerIds`). Only the holder may
  `lady_examine`, and not themselves or a past holder. The holder learns the
  target's alignment (never the role) in `ladyResults`, and the token passes
  to the target. A game saved before the Lady was built loads with her off.
- **Assassination.** Only the Assassin may `assassinate`. The candidates are
  every player except the Assassin and the allies the Assassin already knows
  (so Oberon is not excluded, which would give him away). Naming Merlin:
  Evil wins (`merlin_assassinated`). Anyone else: Good wins
  (`merlin_survived`). `assassinTargetId` keeps the name either way.
- **Game over.** All roles become public.

There are no reveal phases. A vote result or a quest
result is a fact in the state (`proposals`, `quests`). The client notices that
the list grew and plays the reveal animation; the game has already moved on.
A player who reconnects simply sees the current state.

**Turn timer** (issue 143, [ADR 0014](adr/0014-turn-timer.md)). Off by
default. With `settings.turnTimer` set (30, 60, 90 or 120 seconds),
`team_building`, `team_vote`, `quest` and `lady` each store an absolute
`deadline` when they open; role reveal and the assassination are untimed. A
phase that opens behind a vote or quest reveal gets `REVEAL_GRACE_MS` (8 s)
more. The engine never reads a clock: `applyAction` and `expireTurn` take
`now`. The room's one alarm covers the deadline (`nextDue`), and on waking
`expireRoomTurn` applies `expireTurn`:

- **Vote:** missing votes count as Approve, then the vote is revealed as usual.
- **Quest:** missing cards count as Success.
- **Leader:** the lead passes to the next seat and counts as one rejection; the
  fifth in a row ends the game for Evil.
- **Lady:** a random eligible player is examined for the holder, using the
  injected `Rng` the alarm passes in. The holder sees the answer and the token
  passes as usual.

Each timeout is added to the public `timeouts` log (`vote` with the players
counted as Approve, `lead` and `lady` with `fromId` and `toId`, `quest` with
only the quest index). Nothing in the engine needs the room object to stay awake: the
deadline is in storage, so a restart neither loses nor restarts it.

## Room and session state

```ts
// src/server/room/state.ts
interface RoomState {
  code: RoomCode; // 4 letters, see below
  hostId: PlayerId;
  players: PlayerRecord[]; // seat order
  departed: DepartedSeat[]; // seats that left at game over: id, name and look, until room:reset
  settings: GameSettings;
  createdAt: number;
  emptySince: number | null; // when the last seated socket left
  hostAwaySince: number | null; // when the host's last socket closed
  lastActivityAt: number; // last request from a seated player that changed the room
  game: GameState | null; // null means "in the lobby" (typed as null until the engine lands)
  screens: ScreenRecord[]; // admitted big screens, at most MAX_SCREENS (4)
  endedEarlyBy: PlayerId | null; // who ended the last game early, until the next Start
}

interface ScreenRecord {
  id: ScreenId; // two digits, 10 to 99, shown on the screen and to the host
  tokenHash: string; // SHA-256 of the screen secret, hex
  admittedAt: number;
}

interface PlayerRecord {
  id: PlayerId; // random UUID
  name: string;
  tokenHash: string; // SHA-256 of the seat secret, hex
  joinedAt: number;
  ready: boolean;
  avatar: Avatar; // the seat's look, public (src/shared/avatar.ts)
}
```

- **Room codes** are 4 letters from `BCDFGHJKMNPQRSTVWXZ`: no vowels (so no
  accidental words), no look-alike letters, letters only (so a phone keyboard
  never has to switch to digits). About 130,000 codes. The Worker picks a
  random code and asks that room object to `create`; if the object already
  holds a room it tries another code.
- **Names** are 1 to 16 characters, letters and digits in any script plus
  space, hyphen, apostrophe and underscore. `normalizeName` first puts a
  name in NFC, so accent marks typed separately ("Zoe" plus U+0308) join
  their letter ("Zoë"), on the server and in the form. At least one letter
  or digit must be visible: a name made only of invisible fillers (Unicode
  default-ignorable letters such as U+3164) is refused by `NAME_PATTERN`.
  Names are unique in the room by their two keys (`sameName` in
  `src/shared/name-skeleton.ts`). Both start from NFKC, lower-case with
  spaces still in place, then drop spaces and invisible fillers. The folded key drops accents from Latin letters only,
  then reads common look-alikes from other scripts as Latin. The visual key
  keeps every accent and reads look-alike letters under them, capitals by
  their own shape first. Names clash when either key matches. So
  "White Cloak"/"white cloαk", "Нина"/"нина", "Нal"/"Hal", "Zoё"/"Zoë" and
  "José"/"Jose" clash, while "Иван"/"Ivan", "シン"/"ジン" and
  "Ўладзімер"/"Уладзімер" do not. Names are shown as typed.
- **Expiry.** A room with nobody connected for 10 minutes is deleted, and any
  room is deleted after 12 hours. While a game is in progress and a big
  screen is attached, the 10 minute rule does not run (see "A big screen
  holds the clocks" below). A room with no game in progress (the lobby,
  or a game that is over) is also deleted when no seated player has acted for
  30 minutes (`LOBBY_IDLE_TTL_MS`), even if a socket stays open, such as a
  background tab that keeps sending pings. `lastActivityAt` is set when the
  room is created and whenever a seated player's request changes the room:
  join, resume, leave, kick, ready, look, settings, start, a game action, ending a
  game early or back to lobby (`recordActivity`, through `commitIntent` in the room
  object). Pings, `room:watch`, `screen:admit`, sockets closing and alarms do not count. Its
  sockets get `closed` with reason `expired`, and the page says the room has
  ended and offers a new one. The room's one alarm does all of this.
- **Big screens** (Phase 6, [ADR 0016](adr/0016-group-play.md)). See
  [Big screens](#big-screens). Screens survive `room:reset` and `room:end`,
  and go with the room.
- **Storage.** One key per room in the room object's own storage. There is no
  other database. `upgradeRoom` (in `state.ts`) runs on every load and fills
  fields added after a room was saved, so older rooms load as they are.

## Player identity and reconnection

There are no accounts. A player is a seat in a room.

1. **Create.** The landing page calls the `createRoom` server function with a
   name. It returns the room code and the host's seat token. This is the one
   room operation that is not a socket message, because there is no room to
   send it to yet.
2. **Join.** The browser opens the room's socket and sends `room:join` with a
   name and, if it has one, the player's saved look. The room makes a `PlayerRecord` and a random 256-bit secret, stores
   only the secret's hash, and answers with the seat token `CODE.secret`.
3. **Remember.** The browser stores the token in `localStorage` under
   `avalon:seat:CODE`.
4. **Resume.** On every socket open (first load, refresh, phone waking up,
   network change, server restart) the browser sends `room:resume` with the
   token. The room binds the socket to the seat and sends the current
   `RoomView`. A token that matches nothing clears the stored token and shows
   the join form.

Details:

- A seat can have several sockets (two tabs, or a reload overlapping the old
  page). The player counts as connected while at least one is open.
- A disconnected player keeps their seat, in the lobby and in the game. The
  game simply waits for them. Others see them as "away".
- The host can remove a player in the lobby (`lobby:kick`). Not during a game.
  See "Kick, leave and rejoin" below.
- If the host is away for 60 seconds, the host role passes to another
  connected seat. See "Host hand-over" below.

Ready (decided in issue 16):

- The host has no ready. Pressing Start is the host's ready, so the host is
  never listed in the `not_ready` blocker.
- Only the seat itself changes its ready (`lobby:ready`), at any time in the
  lobby. Settings changes, joins, leaves, kicks and being away never change
  anyone's ready. Away is its own blocker (`disconnected`).
- Messages are applied in the order the room receives them. If an un-ready
  arrives before Start, Start is refused with the current blockers; if Start
  arrives first, the game begins and the un-ready is refused.
- `room:reset` (play again) and `room:end` (end game) set every seat to not
  ready.
- On host hand-over the old host becomes an ordinary seat that is not ready.
  The new host's stored ready no longer matters.
- Only the host's phone plays the `all-ready` sound when `startBlockers`
  becomes empty (Start is the host's to press).

Kick, leave and rejoin (decided in issue 17):

- Kick exists only in the lobby. Leave works in the lobby and at game over
  (issue 268). During a game both are refused with `NOT_ALLOWED`.
- The host can kick any other seat, connected or away, after a one-step
  confirm on the host's phone ("Remove Sam?"). Kicking an away seat is the
  main use: it clears a `disconnected` blocker for a phone that is not coming
  back. The host cannot kick itself, and a kick for a seat that is not in the
  room (for example one that left a moment earlier) is refused with
  `NOT_IN_ROOM`.
- A kicked seat is removed at once. Every open socket of that seat gets
  `closed` with reason `kicked`, and that browser deletes its stored token.
- The room keeps no ban. It remembers nothing about a removed seat, so
  its name is free at once and another browser can join as a new seat:
  new token, not ready, at the end of seat order.
- The kicked browser stays out (issue 78). Its screen says "The host
  removed you from this room." with one button, "Back to home". The
  browser adds the room code to one localStorage list (`avalon:kicked-rooms`,
  at most 20 codes, oldest dropped), and opening that room's link again
  shows the same notice instead of the join form, without opening a socket.
  This only respects the host's call in that browser: a private tab or
  another device can still join (owner decision, 7 December 2026). Without
  accounts any ban is easy to dodge, rooms are short-lived, and the host
  can simply kick again.
- A seat kicked while away finds out when its phone wakes: `room:resume`
  fails with `SESSION_INVALID` and the join form shows the generic "That
  seat no longer exists" message. There is no special "you were removed"
  notice for this case, because that would mean remembering kicked tokens.
- Leave (`room:leave`): one confirm ("Leave the room?"), then the seat is
  removed at once. Every open socket of that seat (other tabs too) gets
  `closed` with reason `left`, the browser deletes its stored token, and the
  player lands on the home page.
- A host who leaves hands over at once, by the same pick as the 60-second
  away hand-over (see "Host hand-over" below). If no other seat is
  connected, the role goes to the next seat even though it is away, so a
  room always has a host while it has seats. The host can always leave;
  there is no "pass host first" step.
- If the last seat leaves, the room ends at once: its storage is deleted and
  anyone opening the link gets `not_found`. A room never sits with no seats.
- A seat that leaves at game over loses its token like any other, but the
  room keeps its id, name and look in `departed` until `room:reset`. The end
  screen and the big screen therefore still show every seat of the finished
  game, in the same order with its role, and show the one that left as away.
- Kicks and leaves never change anyone else's ready (see Ready above).

Host hand-over (decided in issue 19):

- The clock starts when the host's last open socket closes: the same moment
  the other phones show the host as away. Any socket of the host's seat
  opening again cancels it. `RoomState.hostAwaySince` (a time, or null)
  holds it, so it survives a restart.
- After `HOST_AWAY_MS` (60 seconds) the role passes by `pickNextHost`: the
  first connected seat after the old host in seat order, wrapping round.
  This is the same pick a leaving host uses.
- The away hand-over only ever passes the role to a connected seat. If the
  60 seconds pass with no other seat connected, the away host keeps the
  role. The first time another seat connects after that, it becomes host at
  once by the same pick.
- The role does not come back. The old host returns as an ordinary seat that
  is not ready (see Ready above). There is no "make host" action.
- It runs the same in the lobby, during a game and at game over, so someone
  connected can always press Back to lobby. It lives in the room object and
  `state.ts`; the engine never sees it.
- There is no countdown on screen. When `hostId` changes between two views,
  the client shows a short notice: "Sam is now the host" to everyone, "You
  are now the host" to the new host. Nothing new is sent: a phone that
  reloads after the hand-over has no earlier view, so it shows no notice and
  just sees the new host.
- One alarm covers expiry, hand-over and the turn timer. `nextDue` (in
  `state.ts`) is one "what is due next" function: the earliest of expiry
  (empty, idle lobby or too old), the
  hand-over deadline, counting it only while it is still ahead (so a
  deadline with nobody to take over does not keep firing the alarm), and the
  turn deadline, which counts as due at once once it has passed. A
  server restart drops every socket, so the host's clock starts and is
  cancelled when the host reconnects a few seconds later.

A big screen holds the clocks (Phase 6, slice 6c, [ADR 0016](adr/0016-group-play.md)):

- While a game is in progress (`game` is not null and its phase is not
  `game_over`) and a big screen is attached (an admitted screen socket is
  open now, read from the live sockets like `connected`), neither the
  60 second hand-over clock nor the 10 minute empty-room clock runs.
  `withPresence` keeps `hostAwaySince` and `emptySince` at null, so it never
  hands over, and `nextDue` leaves both deadlines out. Both take
  `screenAttached` as an argument.
- When either stops being true (the last screen socket closes, the host
  removes the screen, or a move or a timeout ends the game) and the host is
  still away, the next `withPresence` sets `hostAwaySince` to that moment, so
  the host gets a full 60 seconds from then. With no seat connected,
  `emptySince` is set to that moment the same way.
- The lobby and game over are unchanged, as are the 30 minute idle rule and
  the 12 hour maximum.
- So no path forgets it, every save in the room object goes through
  `withPresence` with the live `screenAttached` (`present`, then `commit`,
  or `refresh` where nothing else changed): a screen resuming or closing,
  admission, a move, start, back to lobby, a seat joining or closing, and
  the alarm (after any turn timeout). `scheduleAlarm` and the alarm's expiry
  check pass `screenAttached` to `nextDue`.
- A restart drops every socket. The first seat to resume starts the host's
  clock; the screen resuming with its token stops it again.

Message budget (decided in issue 20):

- Each socket has a token bucket: up to `MESSAGE_BURST` (20) messages at
  once, refilling `MESSAGE_REFILL_PER_S` (5) a second, so about 300 a minute.
  Fast tapping (role toggles, later `draft_team`) never reaches it. Pings
  are answered without waking the room, so they cost nothing.
- One bucket for every event. The cap is on the room's work, which is the
  same whatever the event.
- Every message that reaches `webSocketMessage` costs one token before any
  parsing, so oversized, unparsable and invalid messages are capped too.
  They are still dropped without an ack.
- A valid request with no token left gets its ack with `RATE_LIMITED` and
  does nothing else. The socket stays open and the bucket refills. Closing
  it would only hand the phone a fresh bucket when it reconnects.
- The first refusal in a run is logged once with `console.warn` (room code,
  seat id, event). Nothing more is logged until the socket is back under
  budget.
- The bucket lives in the socket's attachment
  (`{ playerId, screen, tokens, refilledAt, limited }`), written after each message.
  The arithmetic is a pure function beside `state.ts`, tested with an
  injected clock.
- The client treats `RATE_LIMITED` like any other refusal: its message
  shows the way a refused kick does, and the next view puts the screen
  right. The client does not throttle itself.
- A new socket starts with a full bucket. Opening many sockets to dodge the
  cap is left to the Phase 7 hardening (with the `Origin` check and limits
  on room creation per address).

Settings and start blockers (decided in issue 18):

- `lobby:settings` is host only (`NOT_HOST` otherwise) and lobby only
  (`ROOM_IN_PROGRESS` during a game). It replaces the whole settings object
  and accepts any mix the schema allows, except that a missing `turnTimer`
  keeps the saved one (a client from before the timer). It never changes
  anyone's ready.
- The settings are checked against the seats at the time, not when they are
  saved: seats join, leave and are kicked after the host picks roles, so a
  check at save time would be stale anyway. `projectView` recomputes the
  blockers for every view, and `lobby:start` refuses while any remain.
- `too_many_evil_roles` is the only settings blocker: the Assassin plus the
  Evil optional roles exceed `TEAM_BALANCE[count].evil`. It is only checked
  at 5 to 10 seats; below 5, `too_few_players` already blocks. Its `allowed`
  is the total Evil seats, Assassin included; the copy says so and how many
  roles to switch off. Settings blockers come after the seat blockers.
- Lady of the Lake below 7 seats and a lone Percival or Morgana are allowed.
  They are settings hints (`settingsHints` in `src/shared/settings.ts`),
  worked out in the browser from the `LobbyView`, never start blockers.
- The rule is pure and shared (`src/shared/settings.ts`), so the lobby
  screen runs the same check as the room. `settingsBlockers` in
  `src/server/game/setup.ts` turns it into start blockers. `rolesFor` joins it
  in Phase 2.
- The host settings never disable a toggle. The overflow message sits under
  the role list and in the list next to Start; settings hints sit under the
  role list too, for host and guests alike.
  Back to lobby (decided in issue 22, built in Phase 4):

- `room:reset` is host only (`NOT_HOST` otherwise) and only at game over.
  In the lobby or during a game it is refused with `NOT_ALLOWED`. Ending a
  game that is still going is a separate request, `room:end` (see "End game"
  below).
- It keeps every seat still in the room (ids and seat secrets, so nobody joins again), names,
  looks, seat order, the host and the settings. It clears every ready (see
  Ready above) and the game. Looks can be changed again, because the room is
  back in the lobby.
- Away seats stay as away seats. Reset never removes anyone: a phone that
  slept comes back to its seat, and a seat that is not coming back is
  kicked by the host as in any lobby (`disconnected` explains why Start is
  off).
- Every phone moves to the lobby at once with the next view. The game over
  reveal is gone for everyone; there is no recap of a finished game. The
  table talks it over before the host presses Back to lobby. After an early
  end the lobby says only who ended the game.

End game (issue 279, [ADR 0017](adr/0017-end-game-early.md)):

- `room:end` is host only and works in every phase before game over. In the
  lobby and at game over it is refused with `NOT_ALLOWED`; from a guest
  mid-game it is `NOT_HOST`, and from a big screen `NOT_ALLOWED`. A refusal
  changes nothing.
- It returns the room to the lobby exactly as Back to lobby does: same code,
  seats, order, host, settings and admitted big screens, every ready cleared
  and the game gone, with its turn deadline. Nobody wins.
- Roles stay secret. No view after an early end holds a role, an unrevealed
  vote or a quest card.
- `endedEarlyBy` holds the id of the host who ended it. Both lobby views
  carry it until the next Start clears it; a normal Back to lobby leaves it
  null. It stays when that player leaves the room or the host role moves, so
  the id may match no seat.
- A host who is gone is replaced after 60 seconds, and the new host can end
  the game. With a big screen attached the hand-over is held (see "A big
  screen holds the clocks" above), so the group closes the big screen first.

Seat tokens:

- Tokens are opaque, not JWTs. The room has to look the seat up anyway, so a
  signed token adds a secret to manage and nothing else. A token dies with
  its room.
- The token is in `localStorage`, not a cookie: it is sent in a socket
  message, so there is no cross-site request risk. Names are validated and
  React escapes output, which covers the script-injection risk that
  `localStorage` carries.
- Testing several players in one browser needs separate profiles or private
  windows, because tabs share `localStorage`. Playwright uses separate
  contexts.

## How role-filtered state reaches each client

```
phone A ── game:action ──▶ room object ──▶ applyAction(state, A, action) ──▶ new state ──▶ storage
                                                                                 │
                         for each socket with a seat P:                          ▼
phone P ◀───── state ────── socket.send ◀───────────────────── projectView(state, P, connected)
```

1. Every in-game move is one request, `game:action`, validated with zod and
   then by the reducer.
2. If the reducer accepts it, the room's state is replaced and saved.
3. `publish` loops over the sockets. For each seated socket it calls
   `projectView(state, playerId, connected, now, live)` and sends the result on
   that socket. `live` is read from the sockets too: `bigScreen` (an admitted
   big screen's socket is open) and `screenRequests` (the waiting big screens,
   shown to the host only). Every admitted big screen's socket gets the one
   result of `projectWatchView(state, connected, now)`, built once per publish.
   A waiting big screen gets nothing.

`projectView` and `projectWatchView` are the only code allowed to turn room
state into something sent to a client. The watch view is the only view sent
to more than one socket, which is safe because it carries nothing private:
`PhaseView` is split into `PublicPhaseView`, which both views build, and the
private fields only `GameView` adds (`youConfirmed`, `yourVote`, `onTeam`,
`yourCard`, `playedIds`, `assassinId`, `candidateIds`). The watch view never
carries `you`, knowledge, Lady answers, a token, `screenRequests` or
`playedIds` (timer on or off), and its assassination phase is the bare
`{ name: "assassination" }` ([ADR 0016](adr/0016-group-play.md)). What
`projectView` does per viewer:

| Data                     | What the viewer gets                                                                                                                                                                                   |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Own role and alignment   | Yes (`you.role`, `you.alignment`).                                                                                                                                                                     |
| Other players' roles     | Never, until `game_over`.                                                                                                                                                                              |
| First-night knowledge    | `you.knowledge`, built by `knowledgeFor`: Merlin gets Evil ids without Mordred; Percival gets Merlin and Morgana in seat order; Evil roles get allies without Oberon; Oberon and Servants get nothing. |
| Votes in progress        | Who has voted (`votedIds`) and the viewer's own vote. Other votes appear only in the finished `ProposalRecord`.                                                                                        |
| Quest cards in progress  | How many have played (`playedCount`) and the viewer's own card. Who has played (`playedIds`) only with the turn timer off.                                                                             |
| Turn timer               | `turn` (`endsAt` and the server's clock) in a timed phase. The public `timeouts` log; a quest timeout names no one and gives no count.                                                                 |
| Quest result             | The number of Fail cards. Never who played what; the server has already discarded that.                                                                                                                |
| Lady of the Lake results | Only the results the viewer saw themselves (`you.ladyResults`). Who holds her (`ladyHolderId`) and who examined whom (`ladyLog`) are public, never the answers.                                        |

The view types in `src/shared/views.ts` have no field that could carry another
player's role before the end, so a leak would have to be added on purpose and
would show up in review and in the leak tests (see [Testing](#testing)).

The cross-cutting rules from the old `CLAUDE.md` still hold and map to this
design as follows: never trust the client (the reducer validates everything);
simultaneous reveals (votes and cards are stored until the last one arrives);
quest cards shuffled server-side (stronger here: only the count is kept and
sent, so there is no order to leak).

## Protocol

Defined in `src/shared/protocol.ts`, validated by `src/shared/schemas.ts`.

**Messages.** JSON over the room's WebSocket.

| Direction       | Shape                                 | Meaning                                                                                        |
| --------------- | ------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Browser to room | `{ id, event, payload }`              | A request. `id` is a number the browser picks.                                                 |
| Room to browser | `{ type: "ack", id, result }`         | The answer to request `id`: `{ ok: true, data }` or `{ ok: false, error: { code, message } }`. |
| Room to browser | `{ type: "state", view }`             | The full `RoomView` for this player, or the public `WatchView` on an admitted big screen.      |
| Room to browser | `{ type: "closed", reason }`          | The room is gone for this socket. No reconnect follows.                                        |
| Both            | the text `ping`, answered with `pong` | Heartbeat.                                                                                     |

**Requests.**

| Request          | Payload                                        | Who              | Status                        |
| ---------------- | ---------------------------------------------- | ---------------- | ----------------------------- |
| `createRoom`     | `{ name, avatar? }`                            | anyone           | Implemented (server function) |
| `room:join`      | `{ name, avatar? }`                            | anyone           | Implemented                   |
| `room:resume`    | `{ token }`                                    | seat holder      | Implemented                   |
| `room:watch`     | `{ token? }`                                   | anyone, no seat  | Implemented (Phase 6)         |
| `screen:admit`   | `{ screenId, allow }`                          | host, any stage  | Implemented (Phase 6)         |
| `room:leave`     | none                                           | not mid-game     | Implemented                   |
| `lobby:ready`    | `{ ready }`                                    | seated, not host | Implemented                   |
| `lobby:settings` | `{ optionalRoles, ladyOfTheLake, turnTimer? }` | host             | Implemented                   |
| `lobby:kick`     | `{ playerId }`                                 | host             | Implemented                   |
| `lobby:avatar`   | `{ avatar }`                                   | seated, lobby    | Implemented                   |
| `lobby:start`    | none                                           | host             | Implemented                   |
| `game:action`    | `GameAction` (see below)                       | depends          | Implemented (see below)       |
| `room:reset`     | none                                           | host, game over  | Implemented                   |
| `room:end`       | none                                           | host, mid-game   | Implemented                   |

`GameAction` is one of: `confirm_role`, `draft_team { playerIds }`,
`propose_team { playerIds }`, `vote { vote }`, `play_card { card }`,
`lady_examine { targetId }`, `assassinate { targetId }`.

The room sends one kind of state message: a complete `RoomView`. There are no
partial updates and no per-event messages. A view is a few kilobytes at most,
so sending all of it is cheap, and it removes a whole class of ordering and
reconnect bugs.

The look on `createRoom` and `room:join` is optional and never fails the
request: a missing or invalid one is dropped and the seat gets
`avatarFor(playerId)`. `lobby:avatar` is strict: an invalid look is
`INVALID_PAYLOAD`, no seat is `NOT_IN_ROOM`, during a game it is
`ROOM_IN_PROGRESS`, and the look already stored is accepted with nothing
saved or sent. Every `SeatView` carries the seat's `avatar`.

A request the room does not handle yet is answered with `NOT_ALLOWED`, so a
newer client against an older room fails politely.

### Big screens

Phase 6 ([ADR 0016](adr/0016-group-play.md)). A big screen is a socket with no
seat that shows the table to a room of players. The host admits it.

- `room:watch { token? }` on a socket with no seat. With a token that matches a
  `ScreenRecord`, the socket is attached at once, gets the watch view, and the
  ack is `{ screenId, token, admitted: true }` (the same token). Otherwise the
  room picks a screen id (two digits, 10 to 99, free among this room's waiting
  and admitted screens, from the crypto random source) and a 256-bit secret,
  keeps the id and the secret's hash in the socket's attachment only, and acks
  `{ screenId, token: "CODE.secret", admitted: false }`. It sends that socket
  nothing else, and the host's next view lists the id in
  `you.screenRequests`. Nothing about a waiting screen is written to storage.
- `screen:admit { screenId, allow }`, host only (`NOT_HOST` from another seat,
  `NOT_IN_ROOM` from a socket with no seat), in any stage. `allow: true` on a
  waiting screen stores `{ id, tokenHash, admittedAt }`, marks its socket
  admitted and sends it the watch view; every seat's view then has
  `bigScreen: true`. `allow: false` on a waiting or admitted screen removes any
  record and closes every socket of that screen with `closed`, reason
  `refused`. An id that is neither waiting nor admitted is `NOT_ALLOWED`.
  Admitting a fifth record forgets the oldest admitted screen that is not
  open; if all four are open it is `SCREENS_FULL`.
- Only admitted screens count against `MAX_SCREENS` (4). A `room:watch`
  whose token matches a stored record always resumes that screen, and a
  screen has one live socket: the earlier socket with that token closes with
  `closed`, reason `replaced`, and does not reconnect. At most
  `MAX_SCREEN_REQUESTS` (4) screens wait at once; one more replaces the oldest
  waiting screen, whose socket closes with 1013 `replaced` and asks again.
- A big screen never acts: any other request from a screen socket is
  `NOT_ALLOWED` (`screen:admit` is `NOT_IN_ROOM`), and a seated socket's
  `room:watch` is `NOT_ALLOWED`.
- Neither request counts as activity for the idle-lobby rule. A screen
  socket closing republishes (a waiting id leaves the host's list, `bigScreen`
  may turn false). A waiting screen arriving or leaving changes only the
  host's view, so only the host's sockets are sent a new state. These host updates go at most once every `HOST_UPDATE_GAP_MS` (250 ms): a change inside the gap sets the room's alarm for the end of the gap, which sends the latest list. An admitted screen opening or closing gets its own watch view and changes the seats' views only when `bigScreen` flips; those updates share the same gap, and the alarm sends every seat the latest view. The room ending or expiring closes screen sockets like any
  other.
- An attached big screen holds the host hand-over and the empty-room clocks
  while a game is in progress (see "A big screen holds the clocks" under
  Host hand-over).

## Client

- `src/client/connection.ts` owns the WebSocket: it reconnects with a growing
  delay, reconnects at once when the tab or the network comes back, sends a
  heartbeat so a phone that slept notices a dead socket, and turns requests
  into promises that always resolve (with an `OFFLINE` error if the socket is
  down). Nothing above it knows the transport is a WebSocket.
- `src/client/room-client.ts` keeps the latest view in a Zustand vanilla
  store and resumes the seat on every open. `useRoom(code)` exposes it to
  React with `useSyncExternalStore`. Subscribing opens the socket and the
  last unsubscribe closes it (a microtask later, so StrictMode's
  unsubscribe and resubscribe does not drop it).
- Screens are pure functions of the view: `stage` picks lobby or game,
  `phase.name` picks the game screen. The client holds no game state of its
  own beyond short-lived UI state (a selection in progress, an open sheet).
- Reveal animations are triggered when `view.proposals` or the number of
  finished quests grows between two views. On first load nothing animates.
- Secret content uses `useHoldToReveal`: hidden by default, visible only
  while pressed, hidden again on release, blur or tab switch.
- Quest cards must not give a player's side away to someone glancing at their
  phone. Both cards look the same and both can be tapped by everyone. A Good
  player's Fail is refused by the room, and the refusal is shown only after
  that tap. Once a vote or a card is locked, the screen says only that it is
  locked; the player's own choice is shown again only on press and hold.
- Forms read their fields when they are submitted (not from React state), and
  submit buttons stay disabled until the page has hydrated (`useHydrated`).
  Nothing typed early is lost, and an early tap cannot trigger the browser's
  own form submission.
- Sound is synthesised in the browser (`src/client/sound`), and stays off
  until the player turns it on.
- Client state lives in Zustand stores (`zustand/vanilla`, read with
  `useSyncExternalStore` and an explicit server snapshot so the first paint
  matches the server). The room store holds only the `RoomView` the server
  sent. TanStack Query is not used: room state is pushed over the socket, not
  fetched, and `createRoom` is a single server function call. (Decided 21
  November 2026, replacing the earlier "no Zustand".)
- Every store is made with `createDevStore` (`src/client/dev-store.ts`). In
  development it adds the `devtools` middleware (Redux DevTools extension)
  and lists the store, with its last 100 states, on
  `window.__AVALON_STORES__`. A store is listed once it is first subscribed
  to or written, so a copy React builds and throws away is never shown.
  `pnpm stores <path>` prints them all from a headless browser. Production
  builds leave the registry out and devtools off.
- No shadcn/ui (the chosen direction's components are bespoke; native
  elements such as `<dialog>` cover the rest).

3D gate (decided in issue 25):

- Every screen draws on the 3D Star Table and there is no flat version, so
  a browser that cannot draw it cannot create or join a room. The player is
  told how to turn 3D on (another browser, or hardware acceleration). There
  is no "continue anyway".
- "No 3D" means the same check the engine uses: no `webgl2` context, or
  `WebGLRenderer` throws. Software renderers (SwiftShader, llvmpipe) pass:
  they draw the table, if slowly. A browser where WebGL runs but nothing
  shows cannot be detected; the owner accepted that limit.
- The gate sits in two places, with one shared check and one notice
  component (`NoWebGLNotice`, moved out of the prototype): the landing page
  shows the notice instead of the Create and Join form, and `/room/$code`
  shows it instead of joining or resuming, so it never sends `room:join` or
  `room:resume`. The landing form still renders on the server with its
  buttons disabled until hydration, and the check runs once hydrated.
- 3D lost after joining (the context is lost and does not come back): the
  socket stays open and the seat is untouched; the screen shows the notice
  with a Reload button. A reload runs the gate again. With 3D the player
  resumes their seat; without it they see the notice and their seat is away,
  like any closed tab (away and host hand-over rules apply).
- Client only. The server cannot check a browser's 3D, so there is no
  protocol change and no new `ErrorCode`.
- e2e uses `withoutWebGL()` (`e2e/no-webgl.ts`, in `e2e/gate.e2e.ts`): the
  landing shows the notice and no form; `/room/CODE` from a link shows it
  and opens no socket; a seated player reopening without WebGL gets it and
  shows as away. No lost-context e2e. Every other browser test runs with
  software WebGL (SwiftShader), since a room cannot be joined without it.

Avatar picker (decided in issue 21):

- The look is chosen in the lobby only. The landing stays name and code.
- `room:join` carries the last pick from `localStorage` when there is one.
  A first-time player sends none and the server assigns `avatarFor(playerId)`,
  so a table of newcomers is varied. `localStorage` is written only when the
  player changes their look in the picker, so a player who never picks gets
  a new varied look in each room. There is no first-time nudge beyond the
  "Your look" button by your seat.
- Opening the picker flies the stage camera to a close shot of your own
  figure (a new portrait pose); closing flies back. On a phone the sheet
  takes at most about half the screen so the figure stays in view; on a
  wide screen it is a side panel with the same close shot.
- Edits are a local draft: your own figure shows the draft at once, and
  one `lobby:avatar` is sent when the picker closes (Done, Escape or
  tapping away all save; an unchanged look sends nothing). Others only see
  the saved look, with no "editing" sign. One message per edit keeps the
  picker far from the message budget.
- If the game starts while the picker is open, it closes and an unsent
  draft is dropped (`lobby:avatar` is refused once the game starts).

### Effects

`useEffect`, `useLayoutEffect` and `useInsertionEffect` are banned (oxlint
`no-restricted-imports` and `no-restricted-properties` in
`oxlint.config.ts`). Instead:

- **Subscribing to something outside React** (the socket, window or document
  events, timers that track something, a store): `useSyncExternalStore`. The
  subscribe function does the set-up and returns the teardown. It needs a
  stable identity; a new one when an input changes re-runs it. Examples:
  `useRoom`, `useAmbience`.
- **Set-up and teardown tied to an element** (listeners, observers,
  measuring, a WebGL canvas): a React 19 ref callback that returns a
  clean-up, kept stable with `useCallback`. It runs before paint, so it also
  replaces `useLayoutEffect`. Example: `useHoldToReveal`.
- **Something that should happen because the user did something**: do it in
  the event handler.
- **State that follows a prop**: derive it while rendering, or reset it with
  a `key`.

## Deployment

First deployed on 16 November 2026, with the owner's approval, to the owner's
Cloudflare account. The live address is <https://avalononline.app>.

- **Custom domains.** `wrangler.jsonc` lists `avalononline.app` and
  `www.avalononline.app` under `routes` as Workers Custom Domains, so the deploy
  itself creates their DNS records and certificates; nothing is set up by hand.
  `avalononline.app` is a Cloudflare zone in the same account (bought through
  Cloudflare Registrar). `.app` is on the HSTS preload list, so it only works
  over HTTPS.
- **www.** `www.avalononline.app` is a second custom domain on the same Worker,
  and `src/server/www-redirect.ts` answers it with a 301 to the apex, keeping
  the path and query, before anything else runs. That needs no Redirect Rule
  or other zone setting outside the deploy. It matches that one exact
  hostname, so workers.dev, previews and local dev are never redirected.
- **workers.dev stays on as a fallback.** <https://avalon.hong-ladder.workers.dev>
  serves the same Worker and the same rooms. `wrangler.jsonc` sets
  `workers_dev: true` and `preview_urls: true` explicitly: once `routes` is not
  empty, wrangler's default for `workers_dev` turns to false, and a deploy
  without these keys would switch off the workers.dev address and, with it,
  the workers.dev Preview URLs that `preview-smoke` tests.
- **Previews never get the domain.** Each custom domain sets
  `previews_enabled: false`, and `previews` has no `routes` key, so
  `wrangler preview` keeps using workers.dev Preview URLs only.

Since Part B of `docs/plans/01-standards-and-ci-cd.md`, deploys and previews
run only in GitHub Actions. Nobody runs `pnpm run deploy`, `wrangler deploy` or
`wrangler preview` by hand.

- **A merge to `main` deploys.** The owner merging is the approval. In
  `.github/workflows/ci.yml`, after `static`, `check` and `e2e` pass:

  ```
  static ─┬─ check ─┐
          └─ e2e ───┴─ deploy ── live-smoke ── cpu-check
  ```

  - `static` is the early gate: format, lint, structure lint, typecheck,
    unit tests, a build and the route-tree diff, with no browser. `check`,
    the `e2e` shards and, on a pull request, the `evidence` matrix all wait
    for it, so a failing lint or unit test stops the run before the browser
    jobs start: `e2e` and `evidence` are skipped and `check` fails at its
    first step. `evidence` runs only on pull requests (`evidence-select` is
    skipped on a push to `main`, and `evidence` with it). It also waits for
    `evidence-select` and `ffmpeg`, which run beside `static`. Both usually
    take seconds, but `evidence` starts when the last of the three finishes,
    so a slow `ffmpeg` (a cache miss that downloads its packages, or a wait
    for a runner) holds it past `static`.
    Re-running a failed `static` also re-runs `check`, which depends on it,
    and the jobs skipped behind it.
  - `check` is the required merge check: the repository's `main` ruleset
    requires the status check named `check`. It is the restart job: it
    builds and runs `pnpm test:restart`. It is queued the moment `static`
    finishes, together with the `e2e` and `evidence` jobs rather than behind
    them, so a merge waits for `static` and the restart test only. It
    runs with `if: always()`, because a job skipped by its `if` reports
    success to a required check, and its first step fails unless `static`
    succeeded. A pull request whose restart test fails, or whose `static`
    failed, cannot merge. A restart failure is unlike a `static` failure:
    only `check` fails, and `e2e` and `evidence` still run, so the evidence
    comment is still published. `e2e` is not part of the required check, as
    it was never required for merging. On `main`, `deploy` needs `static`,
    `check` and every `e2e` shard.

  - `deploy` builds, then runs `wrangler deploy` through
    `scripts/cloudflare-retry.mjs`: when a request to the Cloudflare API
    fails, it tries again up to three times in all, 20 s apart. It retries
    nothing else. It passes on the version id wrangler reports.
  - `live-smoke` waits until the live site serves `/`, its scripts and
    stylesheets and the chunks they load later, and an `/api/health` that
    names that version id (`scripts/wait-ready.mjs`), then runs the `@smoke`
    browser tests against it. `/api/health` reads the id from the
    `CF_VERSION_METADATA` binding.
  - `cpu-check` runs after `live-smoke` whenever `deploy` succeeded, so the
    smoke tests' requests never mix into its samples. It runs the CPU check
    (`pnpm test:cpu`) against the live site. A red `cpu-check` means the new
    version is live and over budget, not that the deploy failed.

  A failure turns the run red; it does not roll back. Runs on `main` share
  the workflow's concurrency group: a running one is never cancelled, so no
  other deploy goes live while `cpu-check` measures, but only one run waits
  behind it, and a newer push replaces the waiting one. The replaced commit is
  then deployed by the newer run, not on its own. A second CPU round holds the
  queue about a minute longer, so a merge in that window is more likely to be
  folded into the next one's run.

- **Whole browser suites take turns on one computer.** Several copies of the
  repo on one Mac slowed each other until clicks timed out, so
  `pnpm test:e2e`, `pnpm test:e2e:shard`, `pnpm screenshots` and
  `pnpm screenshots:changed` wait until no other whole suite runs there
  (`scripts/browser-turn.mjs`). The turn is a local port, so it ends with the
  process that holds it. After 45 minutes a waiting run starts anyway. CI and
  runs of named files or `--grep` do not wait.
- **Browser tests run in five shards.** Every test draws the 3D table in
  software (the room needs WebGL, see the 3D gate), which is several times
  slower on a 4-vCPU runner than on a laptop, so `e2e` splits the suite into
  five parallel jobs with `pnpm test:e2e:shard N/5`. A unit test fails when
  the plan gives a job more than 1000 s of test time, which is the sign to
  add a shard to the `e2e` matrix: two workers share a job, and 1170 s of
  test time has taken a job up to 822 s of its 900 s limit. Playwright's own
  `--shard` (with `fullyParallel`) walks the test groups in file order (a
  test is its own group unless a `serial` suite keeps several together),
  aiming at an equal test count per shard and putting each whole group in
  the shard where it starts, so it balances counts, not time. On runs based
  on `main` in December 2026 the three `scene-cost` tests (about seven
  minutes between them) landed in one shard with `long-table` and
  `realtime`, and that shard ran 12 to 13.6 minutes while the others took 5
  to 9; where the boundary falls moves as tests are added (on one Phase 6
  run the ten-seat test sat in the next shard). The script instead deals
  whole test files, slowest first, to the shard with the least time so far,
  from the median CI time of each file in `e2e/durations.json`, and runs
  its shard by passing those files to Playwright as anchored path filters.
  Whole files keep `serial` suites and shared `beforeAll` state together,
  and no test is picked by its title. Before running, it lists what the
  filters select and fails unless that is exactly the planned tests: none
  missing, none extra, none twice, and not zero (unless `--allow-empty`),
  listing with exactly the arguments it then runs with. It forwards only
  options that cannot change the selection (`--reporter`, `--workers`,
  `--trace`, `--output` as `--name=value`, and `--headed`, `--forbid-only`,
  `--fail-on-flaky-tests`, `--quiet`) and refuses everything else, such as
  `--shard`, `--grep`, `--shuffle`, `--repeat-each` or a file argument. A file missing from `durations.json`
  counts as the median file. Refresh it with `pnpm e2e:durations <run id>...`
  (a few recent CI runs whose `e2e` jobs passed) when files are added or get
  slower; it refuses to write when the runs measured nothing. `--list`
  prints the plan.
  `live-smoke` and `preview-smoke` run only the `@smoke` tests.
- **Every pull request from a branch in this repo gets a preview.**
  `.github/workflows/preview.yml` uploads a preview named `pr-<number>`,
  comments its address on the pull request, and `preview-smoke` runs the
  `@smoke` tests against the URL of this push's deployment (wrangler's
  `deployment_urls`), not the `pr-<number>` address, which can still serve
  the previous push for a while. It first waits until that deployment serves
  its page, assets, later chunks and health check (a fresh preview can answer
  404 or 500 for its own assets for a short while). Closing the pull request deletes the preview. Previews do not inherit
  bindings, so `wrangler.jsonc` repeats the `ROOM` and `CF_VERSION_METADATA` bindings under `previews`;
  each preview has its own empty set of rooms. Pull requests from forks and
  from Dependabot have no secrets, so they get no preview.
- **The token** is a Cloudflare API token from the "Edit Cloudflare Workers"
  template, limited to the one account, stored as the repository secrets
  `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. Because the deploy
  manages the custom domains, the token's Zone > Workers Routes > Edit
  permission must cover the `avalononline.app` zone (all zones in the
  account, or that zone by name).
- **Rolling back** is by hand: `pnpm exec wrangler rollback`, then revert the
  commit on `main` so the next deploy does not bring it back. A rollback
  changes code, not the custom domains. To take the domains away, remove the
  `routes` entries and let the next deploy run, then detach both hostnames
  under Workers & Pages > avalon > Settings > Domains & Routes: a deploy with
  no custom domains in its config leaves the attached ones in place.
- Dependabot opens grouped update pull requests weekly, and `audit.yml` runs
  `pnpm audit` weekly.

| Step    | What                                                                                                                                                               |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Account | The owner's Cloudflare account, signed in with `wrangler login`.                                                                                                   |
| Deploy  | The `deploy` job on a merge to `main` (`pnpm build`, then `wrangler deploy` with a bounded retry). The first deploy created the Worker and the `RoomObject` class. |
| Address | `avalononline.app` (custom domain; `www.` redirects to it). `avalon.hong-ladder.workers.dev` stays on as a fallback.                                               |
| Secrets | None in the Worker. GitHub holds `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` for the workflows.                                                             |
| Check   | `E2E_BASE_URL=https://avalononline.app pnpm test:e2e` runs the browser tests against the live site, and `pnpm test:api:prod` runs the Bruno collection against it. |

### Measured CPU time on the live Worker

Measured on 16 November 2026 with `wrangler tail avalon --format json` while
requesting each address 30 times. `pnpm test:cpu` (`scripts/cpu-check.mjs`)
repeats this measurement and runs after every deploy (the tail samples, so counts are a little
under 30). It passes a path when the 90th percentile is at most 10 ms. A path
over that is measured again once, after 30 s, and fails only if both rounds
are over; any `exceededCpu` or too few samples fails at once. Each round prints
every sample in the order it was served, with the colo. Why two rounds, and
what that costs, is in `docs/adr/0013-tooling-and-ci.md`. The free plan allows 10 ms of CPU per request. Cloudflare's limits
page says there is some flexibility for a Worker that runs over infrequently,
and that one that runs over consistently is stopped with error 1102.

| Request                              | Median | 90th percentile | Slowest | Over 10 ms |
| ------------------------------------ | ------ | --------------- | ------- | ---------- |
| `/` (plain landing)                  | 3 ms   | 6 ms            | 13 ms   | 1 of 26    |
| `/room/<code>` (plain room screen)   | 3 ms   | 5 ms            | 6 ms    | 0 of 23    |
| Prototype landing with art           | 21 ms  | 37 ms           | 40 ms   | 25 of 27   |
| Prototype quest result               | 23 ms  | 42 ms           | 43 ms   | 25 of 25   |
| Room socket messages and room object | 0 ms   | 2 ms            | 2 ms    | none       |

Every request still returned 200, and none was reported as `exceededCpu`. That
is the flexibility, not a guarantee.

What this means: the real-time side and the plain pages are far inside the free
plan. Server-rendering Starlit Vale's art is consistently over it. Starlit Vale
is the chosen direction, so this is settled as follows, and Phase 0 carries it
out:

- The Worker sends a light page: the layout, the text and the form. The night
  sky, the 3D stage and the other large drawings are rendered
  in the browser only (a client-only wrapper around those components, with a
  plain background colour until they appear).
- `/room/$code` gains nothing from server rendering, because everything on it
  comes from the socket. It is rendered in the browser.
- Phase 0 is not done until the 90th percentile for `/` and `/room/<code>` on
  the live Worker is under 10 ms, measured the same way.
- If that cannot be reached, the fallback is the Workers Paid plan (5 USD a
  month), which needs the owner's approval.

Changing the Durable Object class (renaming or deleting it) needs a new entry
under `migrations` in `wrangler.jsonc`. Changing `RoomState` in a way old
stored rooms cannot be read as needs either a version field and an upgrade
step in `load`, or a deploy at a time when no rooms exist (rooms live at most
12 hours).

## Testing

| Layer               | Tool                                              | What it covers                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ------------------- | ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared tables       | Vitest (`src/shared/*.test.ts`)                   | Team balance, quest sizes, the two-fail rule, name and code cleanup, looks (`avatarFor`, `sanitizeAvatar`) and the look schemas.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Room rules          | Vitest (`src/server/room/*.test.ts`)              | Create, join, seat tokens, presence, expiry, host hand-over, what is due next, the message budget, looks (set on create and join, `setAvatar`), saved-room upgrades, and that state is plain JSON. Clock and randomness are passed in.                                                                                                                                                                                                                                                                                                                                                                                                             |
| Engine (next run)   | Vitest (`src/server/game/*.test.ts`)              | Every phase transition and rule as table-driven cases. Seeded random full games that must always finish and never throw.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| View projection     | Vitest                                            | The knowledge matrix for every role. A leak test: for every viewer at every step of a seeded game, the serialized view contains no other player's role, no unrevealed vote and no quest card but their own.                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Room object and app | Playwright (`e2e/*.e2e.ts`)                       | Separate browser contexts as separate phones, against the built Worker in Cloudflare's local runtime, with software WebGL. Now: create, join, presence, drop, return, kick and leave, a message flood refused with `RATE_LIMITED`, looks on `room:join` and `lobby:avatar`, that each browser is only ever sent its own view, the 3D gate, the flight from `/` into the room, the look picker (one `lobby:avatar` on close, the portrait shot, kept on reload and in the next room), five players readying up against Start, and the host-change notice. Next run: a full five-player game with a fixed seed (`AVALON_SEED`), at a phone viewport. |
| Restart             | `pnpm test:restart` (`scripts/restart-check.mjs`) | A room and its seats survive the server process being stopped and started, with no page reload, and so do a guest's ready and look. A host hand-over pending at the restart still lands 60 seconds after the host left. A big screen resumes from its token into a game in progress, and holds the away host's role. A room whose game was ended early is still in the lobby, with who ended it.                                                                                                                                                                                                                                                   |
| HTTP                | Bruno (`bruno/`)                                  | The health endpoint.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Design              | Playwright (`e2e/*.shots.ts`)                     | Screenshots of every screen (landing, gate notice, join form, lobby as host and guest, look picker) at 390px and 1440px, with no console errors and no sideways scrolling.                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |

The room object is tested through real browsers and a real local Worker, not
with a mocked runtime. `pnpm lint`, `pnpm typecheck`, `pnpm test`,
`pnpm build`, `pnpm test:e2e` and `pnpm test:restart` run in GitHub Actions on
every pull request (`.github/workflows/ci.yml`).

### Scene cost

The Star Table is the heaviest thing a phone runs, so its cost is measured and
held, not guessed.

- **The readout.** Add `?stats=1` to any address (`/?stats=1`,
  `/room/CODE?stats=1`). The engine reads the flag once when the scene mounts.
  A strip at the top of the screen then shows the GPU name, the tier (`lite`
  below 600 px on the short side, with its pixel ratio cap), draw calls and
  triangles for one whole composited frame, frame time p50 and p95 over the
  last 240 frames, the longest frame, GPU objects (geometries, textures,
  programs), the latest main-thread long task (50 ms or more, with when it
  happened), and the time to the first frame. `[data-stage-host]` carries
  part of this as `data-scene-stats` (JSON): draw calls, triangles, GPU
  objects, frame p50, p95 and longest, the frame count and the pixel ratio.
  The GPU name, tier, long task and build time are on the strip only.
  The strip is `aria-hidden`, takes no taps, and shows no names or roles.
  Without the flag nothing is measured and nothing is drawn
  (`src/client/scene-stats.ts`, `src/components/stage/stats-overlay.tsx`).
- **The budget.** `e2e/scene-cost.e2e.ts` plays 5, 7 and 10 seat games with a
  390 px and a 1440 px scene page and reads draw calls and triangles at team
  building, the assassination and game over. It fails when one rises more
  than the tolerance (5%) above `e2e/scene-cost-budget.json`. A fall never
  fails. Looks are pinned per name so the counts repeat exactly.
- **The ratchet.** When a rise is intended, run
  `SCENE_BUDGET_UPDATE=1 pnpm test:e2e e2e/scene-cost.e2e.ts`, commit the new
  `e2e/scene-cost-budget.json`, and say why in the pull request. When a change
  makes the scene cheaper, run the same command so the budget follows it down.
- **Repeat games.** `e2e/repeat-games.e2e.ts` plays three games in one room on
  one page and checks that geometries, textures and programs are the same
  after games 1 and 3, and that the heap after garbage collection grows by at
  most 10%.
- **CI numbers are counts, not speed.** CI draws in software (SwiftShader), so
  only counts are trusted there. Frame times come from a real GPU: Playwright
  with `channel: "chromium"` and GPU flags (the readout must name the real
  GPU, for example "ANGLE Metal Renderer"), or a real phone.
- **A real phone.** `pnpm rehearse --url <address> --seats 10` creates a room
  with bots over plain sockets and prints a join link with `?stats=1` for the
  phone. The bots ready up, confirm, propose Good teams, approve and play
  Success. At the assassination, press `m` to name Merlin or `d` for a decoy;
  after the game, `r` goes back to the lobby for another game and `q` quits.
  The phone still votes, confirms and readies itself. Use a pull request's
  preview address so the phone can reach it.

## What happened to the decisions in `plans/01-lobby-endpoints.md`

That plan was written for the NestJS server and has been deleted. Its locked
decisions were treated as input.

| #   | Old decision                                                                       | Now                                                                                                                                                     |
| --- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | HTTP creates the room, then the client opens a socket                              | **Kept in spirit.** Creating a room is a server function, because the room object does not exist yet. Joining and everything after are socket requests. |
| 2   | Short-lived signed JWT per player                                                  | **Dropped.** Opaque random seat token, hashed in the room. Nothing to sign, no secret to configure, dies with the room.                                 |
| 3   | Ready state is sticky                                                              | **Kept.** Ready never resets by itself, except that play again clears it.                                                                               |
| 4   | Host disconnect destroys the room at once                                          | **Dropped.** Phones lock their screens all the time. The host's seat is held like anyone's, and the host role moves on after 60 seconds away.           |
| 5   | Settings checked for shape on update, for rules at start                           | **Kept, and extended.** The lobby view also carries `startBlockers`, so the host sees why Start is disabled before pressing it.                         |
| 6   | Names: unique ignoring case, 1 to 20 ASCII characters                              | **Changed.** Still unique ignoring case. 1 to 16 characters so they fit a seat label on a phone, and letters in any script so real names work.          |
| 7   | Host has a ready toggle; start needs everyone ready                                | **Changed** (issue 16). Start needs every non-host seat ready; pressing Start is the host's ready.                                                      |
| 8   | Host-only room is removed after 5 minutes                                          | **Replaced** by one rule: any room with nobody connected for 10 minutes is removed, and every room after 12 hours.                                      |
| 9   | A non-host's seat is held; host can kick; start needs everyone connected and ready | **Kept**. Being connected now applies to the host too; ready does not (see #7).                                                                         |
| n/a | 6-character codes with digits                                                      | **Changed** to 4 letters, easier to say and type across a table.                                                                                        |
| n/a | One socket per player (new connection kicks the old)                               | **Changed.** Several sockets per seat are allowed.                                                                                                      |
| n/a | One event per thing that happens                                                   | **Replaced** by one full `state` message per player.                                                                                                    |
| n/a | In-memory rooms on one Node server                                                 | **Replaced** by one Durable Object per room with stored state.                                                                                          |

## Implementation plan for the next run

Each phase ends with `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`,
`pnpm test:e2e` and `pnpm test:restart` passing, and one commit or more.
Phases are in dependency order. Nothing in them needs a new decision.

Two pieces of work come before Phase 0, and both have step-by-step plans an
agent session can follow:

| Order | Work                                                          | Plan                                             |
| ----- | ------------------------------------------------------------- | ------------------------------------------------ |
| 1     | Code standards: oxlint, folder layout, pre-commit hook        | `docs/plans/01-standards-and-ci-cd.md`, Part A   |
| 2     | CI/CD: a preview for every pull request, deploy on merge      | `docs/plans/01-standards-and-ci-cd.md`, Part B   |
| 3     | Phase 0                                                       | `docs/plans/02-phase-0-starlit-design-system.md` |
| 4     | TypeScript 7, optional (type-aware lint already runs on tsrs) | `docs/plans/01-standards-and-ci-cd.md`, Part C   |

Status is tracked in the owner's Notion page "Avalon: Developer Roadmap".

In every phase that touches the room object: the three rules in
[The room object](#the-room-object) hold. New state goes in `RoomState` and is
saved; nothing is kept only in a field; anything timed is an alarm.

### Phase 0: adopt the chosen design direction

**Built on 22 November 2026** (plan: `docs/plans/02-phase-0-starlit-design-system.md`).
What is left is the live CPU check, which runs after the merge (below).

- Starlit Vale's tokens, component classes, motion and fonts are in
  `src/styles` (`tokens.css`, `components.css`, `motion.css`, `fonts.css`), on
  `:root`, with no wrapper class. The spec is `docs/design-system.md`.
- Its primitives and drawings are in `src/components/ui` and
  `src/components/art`; the shared stage and the three.js Star Table in
  `src/components/stage` and `src/components/three`; the avatar helpers in
  `src/client`. Nothing there imported the prototype. The prototype's camera
  rule ("is this the game's next step?") was injected through
  `StageProvider`; the app's default cuts. The lobby, role and table
  components stayed in the prototype until the phase that built each screen
  moved them.
- **`/` is on the 3D Star Table hero**, one `LandingScreen` shared with the
  prototype landing. The real `/` and `/room/$code` share one pathless
  layout (`src/routes/_app/route.tsx`, `AppShell`) that owns the stage, so
  the lobby can join it in Phase 1. `/room/$code` is a flat Starlit panel,
  and the real form does not fly the camera yet.
- **The Starlit prototype stayed** as the reference for screens that were
  not built yet (owner's decision, 16 November 2026), importing the moved
  code so there was one copy of everything. #96 deleted it at the end of
  Phase 4.
- The sky and the stage render in the browser only, three.js stays out of
  the Worker bundle, and `/room/$code` renders in the browser only, as
  settled under
  [Measured CPU time on the live Worker](#measured-cpu-time-on-the-live-worker).
  `e2e/shell.e2e.ts` pins what the Worker sends and what appears after.
- Done when (all met but the last): `/` matches the prototype landing on
  the 3D hero and `/room/$code` looks like Starlit Vale, at 390px and
  1440px (`e2e/app.shots.ts`); the landing still creates and joins rooms
  without WebGL (replaced in Phase 1 by the 3D gate); the existing e2e
  tests still pass; and on the live Worker
  the 90th percentile CPU time for both is under 10 ms (measured by the
  `deploy` job's `pnpm test:cpu` after the merge).

### Phase 1: the lobby

**Built on 26 November 2026** (plan: `docs/plans/03-phase-1-lobby.md`; 1a in
#43, 1b in #44, 1c in the pull request for `phase-1/1c-lobby-screen`).

- Room: handlers for `lobby:settings`, `lobby:kick` and
  `room:leave` in `room-object.ts`, with the rules as pure functions in
  `state.ts`. Host-only checks. Host hand-over after 60 seconds away, as an
  alarm (`nextDue`, one "what is due next" function; the
  rules are under "Host hand-over" above). A
  kicked player's sockets get `closed` with reason `kicked`.
  `settingsBlockers` in `src/server/game/setup.ts`, added to `startBlockers`
  in `projectView`. A per-socket message budget kept in the socket's
  attachment (see "Message budget" above).
- Client: the real lobby screen on the 3D Star Table, driven by
  `LobbyView`. The prototype's lobby components moved to
  `src/components/lobby`: code with copy and share,
  player list, ready toggle, host settings, start button with blocker
  messages (`startBlockerMessages`). The lobby claims the stage in `lobby`
  mode with the seated players (`useStagePlayers`), and the landing's Create
  and Join fly the camera into it (`depart`, then the lobby's slot takes the
  pending flight), as the prototype does. `StageProvider` in the `_app`
  layout gets the real "next step" rule (landing to `/room/$code`).
  The 3D gate guards the landing and `/room/$code` (see "3D gate" under
  Client); `-components/no-webgl-notice.tsx` moves to `src/components`.
- Avatars (owner's decision, 22 November 2026): each player picks a look in
  the lobby and the room stores it per seat. A look is a body (male or
  female), a skin colour (six everyday tones and six fantastical ones), a
  cloak, headwear and an emblem, all from fixed lists. `Avatar` and `sanitizeAvatar`
  move from `src/client/avatar.ts` to `src/shared`, with a zod schema. The
  join request carries an optional look (the browser prefills the player's
  last pick from `localStorage`); a missing or invalid one becomes
  `avatarFor(playerId)` on the server. A `lobby:avatar` request changes it,
  accepted only in the lobby, so looks are fixed once the game starts.
  Duplicate looks are allowed: names on the tags tell players apart. The
  picker flow is under "Avatar picker" in Client. The look
  is public and lives in `RoomState` per seat and in `LobbyView` and
  `GameView` per player. Adding it changes the saved room shape, so a room
  saved without it loads with `avatarFor(playerId)`.
- Tests: unit tests for every rule and refusal; e2e with five contexts that
  ready up until Start enables; e2e of the flight from `/` into the lobby
  and of the 3D gate; the restart check extended to a lobby with ready
  states, looks and a pending host hand-over.
- Slicing (decided in issue 23): ready, kick and leave, and settings are
  already built (#29, #31, #32). The rest is three pull requests in order.
  **1a, server rules:** the host hand-over alarm and the message budget
  (built in #41, merged to `main` as #43; plan: `docs/plans/03-phase-1-lobby.md`).
  **1b, avatars per seat:** `Avatar` and its schema in `src/shared`, the
  look on `room:join`, `lobby:avatar`, the look in `RoomState`, `LobbyView`
  and `GameView`, and old saved rooms loading with `avatarFor` (built in
  #44). **1c, the
  lobby screen** (built on 26 November 2026): the 3D gate, the lobby components moved onto the Star
  Table, the flight from the landing, the picker with the portrait camera,
  the host-change notice, and the five-context e2e. 1a and 1b do not touch
  each other; 1c needs 1b's view fields. `room:reset` is only specified
  here and built in Phase 4.

### Phase 2: the engine

- `src/server/game/`: `state.ts`, `rng.ts` (crypto-backed and seeded
  versions, `shuffle`), `setup.ts` (`rolesFor`, `settingsBlockers`),
  `knowledge.ts`, `engine.ts` (`startGame`, `applyAction`) for
  `confirm_role`, `draft_team`, `propose_team`, `vote`, `play_card`, with all
  win and loss conditions except assassination and the Lady.
- `RoomState.game` becomes `GameState | null`. `lobby:start` calls
  `startGame`. `game:action` calls `applyAction`, saves, then publishes.
- `projectView` produces `GameView` exactly as described under
  [How role-filtered state reaches each client](#how-role-filtered-state-reaches-each-client).
- An `AVALON_SEED` variable (`vars` in `wrangler.jsonc`, set only for tests)
  selects the seeded `Rng` for e2e runs. It is empty in `wrangler.jsonc`, so
  deploys deal at random. A local run sets it on the server command
  (`CLOUDFLARE_INCLUDE_PROCESS_ENV=true AVALON_SEED=7` before `vite preview`
  or `pnpm test:e2e`), or in `.dev.vars` before `pnpm build`.
- Tests: the engine and projection rows of the testing table, including the
  leak test. This phase has no UI.

### Phase 3: the game screens

- Role reveal, then the table for `team_building`, `team_vote` and `quest`,
  on the same stage in `role` and `table` modes, from the prototype
  components (moved from the prototype's `role` and `table` folders to
  `src/components/role` and `src/components/table`, with
  `stage/stage-tags.tsx` and `table-stage.css`), driven by `GameView` and
  sending `game:action`. A small mapper from `GameView` to the scene's
  `TablePlay` and `TablePlayer` replaces the prototype's
  `stage/game-players.ts` mock. Leaders pick by tapping figures or tags. Vote and quest reveal sequences triggered by view changes,
  with the motion and sound from the chosen direction's spec. A "my role"
  control that uses `useHoldToReveal`. Away markers on seats. Quest cards
  follow the privacy rule under [Client](#client): both cards look the same
  for every player.
- Tests: e2e for a full five-player game with a fixed seed up to three quest
  results, at a phone viewport.

#### Remote play (Guinevere, 6 December 2026)

1. The step panel names who we're still waiting on, for example "Waiting for
   Kay and Mira", and shows "away" if a player's phone slept.
2. The leader and turn order are written out in words, for example "Kay
   leads. Next: Mira, then Bram". The Team list is the main way to pick a
   team.
3. Vote and quest results, and who the Lady examined, move on by themselves
   after a few seconds (4 for a vote, 5.5 for a quest, 6 for the Lady). Only
   the Lady's private answer waits for Continue. Skip affects only the phone
   that taps it. A phone that arrives late or reconnects lands on the end
   state.
4. When the tab is hidden and it's the player's turn, the tab title changes,
   for example to "Your vote · Avalon". The existing cue and buzz also play if
   sound is on.

### Phase 4: the end of the game

- Engine: `assassination`, `assassinate`, `game_over` with all four win
  reasons. `room:reset` returns the room to the lobby with the same seats
  (rules under "Back to lobby" in Player identity).
- Screens: assassination (Assassin picks, everyone else waits), game over with
  every role revealed, play again.
- Tests: engine cases for each ending; e2e reaching both a Good and an Evil
  win.
- Last: the Starlit prototype, its screenshots and its tests were deleted
  in #96. Every screen it showed now exists for real.

### Phase 5: the Lady of the Lake (required)

- Engine: the `lady` phase after quests 2, 3 and 4 when the rule is on, the
  `lady_examine` action, the token passing to the examined player, and the
  rule that a past holder cannot be examined. The first holder is the player
  to the first leader's right.
- View: `ladyHolderId` is public. The result goes only to the holder, in
  `you.ladyResults`. Everyone sees who examined whom, never the answer.
- Screens: the holder picks a player; the answer is shown with
  `useHoldToReveal`; everyone else sees a waiting state. A marker on the
  holder's seat. The lobby switch already exists.
- Tests: engine cases (order, eligibility, exactly three uses), a leak test
  that no other viewer's view contains the result, and one e2e game with the
  rule on.

### Phase 6: group play on a big screen (before launch)

Friends in one room play around a laptop or TV, the **big screen**. It has no
seat and sees nothing secret; it shows the table, plays every reveal and all
the sound. While one is attached, each phone is a **controller**: the
player's own action and nothing of the table. The full spec, with the owner's
decisions of 15 December 2026, is `docs/plans/08-phase-6-group-play.md`.
Issues 212 and 213 are fixed first.

Slice 6b (the server side) is built: see [Big screens](#big-screens) and
[ADR 0016](adr/0016-group-play.md). Slice 6c (the two room rules that read
"a big screen is attached") is built: see "A big screen holds the clocks"
under Host hand-over. Slice 6f (the controller) is built:
`src/components/room/game-layout.tsx` picks the layout from liveness and
`src/components/controller/` draws it; see "The controller" in ADR 0016.

- Admission: a room is still created on a phone. `room:watch` from a browser
  with no screen token puts its socket in a waiting state with no view. The
  host allows or refuses it with `screen:admit`. An admitted screen is a
  `ScreenRecord` in `RoomState.screens` (at most four) holding the hash of a
  screen token, so a laptop that sleeps or reloads resumes without asking
  again. A waiting screen lives only in its socket's attachment
  (`{ playerId: null, screen: { id, tokenHash, admitted } }`).
- View: a new `WatchView` (`stage: "watch"`) in `src/shared/views.ts`, built
  by a new `projectWatchView(state, connected, now)` next to `projectView`.
  It carries only public facts: players, settings, start blockers, quests,
  score, leader, rejected-team count, finished votes, who has confirmed
  their role, who has voted, how many quest cards are played, the Lady's
  holder and log, `turn` and `timeouts`, and at the end the roles. It has no
  `you`, no knowledge, no unrevealed vote and no quest card. It never
  carries `playedIds`, with the turn timer on or off, so it cannot break the
  count-only rule in [ADR 0014](adr/0014-turn-timer.md). Its `assassination`
  phase is the bare one, with no `assassinId`. To keep the two views honest,
  `PhaseView` is split into a public part that both use and the private
  fields that only `GameView` adds (`youConfirmed`, `yourVote`, `onTeam`,
  `yourCard`, `playedIds`, `assassinId`, `candidateIds`).
- Delivery: `publish` also sends the one watch view to every attached screen
  socket. This is the only view sent to more than one socket, and it is safe
  to do so because it contains nothing private. Update the rule in
  `CLAUDE.md` to say: only the output of `projectView` and
  `projectWatchView` may be sent. Every seat's view gets `bigScreen`, true
  while an admitted screen socket is open, read from the live sockets.
- Room rules (built in 6c): while a game is in progress and a big screen is
  attached, the 60 second host hand-over and the 10 minute empty-room rule do not run;
  each clock restarts from the moment that stops being true. The lobby,
  game over, the 30 minute idle rule and the 12 hour maximum are unchanged.
  `REVEAL_GRACE_MS` grows from 5 s to 8 s in every room, so the big screen's
  reveal and its hold fit inside it and the engine never learns that a big
  screen exists.
- Route: `/room/$code/watch`, reached from "Show on a big screen" on the
  landing page, which shares the room code field with Join. One "Start the big screen" press switches sound on,
  takes a wake lock and sends `room:watch`. The lobby leads with the room
  code and a QR code of the join link. Desktop-first layout from the 1440px
  table, no game controls, reveals that advance by themselves on a fixed
  timeline shared with the phones. A laptop on HDMI or a cast tab is the
  supported path; smart TV browsers are best effort.
- Phones: a controller layout for each phase while `bigScreen` is true, with
  no 3D scene, no reveal and no cues; today's table again if the big screen
  drops, or always with the per-phone "Show the table here" switch (for a
  player who is not in the room, saved under `avalon:table-here`). A reveal
  that has started finishes on the layout it started in. During a reveal a
  controller shows "Eyes on the big screen." for the same fixed hold as the
  big screen (`BIG_SCREEN_REVEAL`, or the ending script's length), counted
  from the view's arrival, then one line of result above its next step.
  Every phone holds a screen wake lock during a game, in every room.
- Tests: a leak test that the serialized watch view never contains a role
  before `game_over`, a vote before the reveal, any card, `playedIds` or
  `assassinId`; room-rule tests for admission and the two paused clocks; an
  e2e with a big screen context beside the player contexts; the restart
  check with a big screen attached.

### Phase 7: resilience and polish

- Mid-game reconnect e2e (close a context during a vote, reopen, vote), and
  the restart check extended to a game in progress.
- Offline and reconnecting banners, error messages from failed requests,
  empty and loading states.
- Hardening: an `Origin` check on socket upgrades in `src/server.ts`, limits
  on room creation per address, the per-socket message budget from Phase 1
  reviewed.
- Accessibility pass (keyboard, screen reader labels, reduced motion) and a
  performance check on a mid-range phone profile.

### Phase 8: deploy the finished game (needs approval)

- `pnpm run deploy`, then run the browser tests against the live site, measure
  CPU time as under [Deployment](#deployment), and play one whole remote game
  with five phones on a call.

## Owner decisions

Answered on 15 and 16 November 2026:

| Question                                                                 | Answer                                                                                      |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| Host                                                                     | Cloudflare (Workers and Durable Objects).                                                   |
| Framework                                                                | TanStack Start, with one Durable Object per room.                                           |
| Room codes of 4 letters instead of 6 characters                          | Confirmed.                                                                                  |
| The room survives the host leaving; host role passes on after 60 seconds | Confirmed.                                                                                  |
| Lady of the Lake                                                         | Required in the next run (Phase 5).                                                         |
| Shared table screen                                                      | After launch, optional (Phase 6). 6 December 2026. Replaced on 15 December 2026, see below. |
| Design direction                                                         | Starlit Vale, with its motion and sound. Final.                                             |
| First deploy to Cloudflare                                               | Approved and done. Later deploys: ask first.                                                |

Also answered on 16 November 2026:

| Question                           | Answer                                                                                                  |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Linter and formatter               | oxlint replaces ESLint. Prettier stays.                                                                 |
| Lint rules (21 November 2026)      | `@cloudflare/oxlint-config` with type-aware rules now (tsrs), not after TypeScript 7.                   |
| Starlit prototype during the build | Kept as a reference until Phase 4 ended, then deleted in #96. The other two directions went in Phase 0. |
| Deploys                            | Automatic on merge to `main`, with a preview for every pull request. Merging is approval.               |
| Roadmap                            | Tracked in Notion. The repo stays the source for how things are built.                                  |

Answered on 22 November 2026:

| Question                | Answer                                                                                     |
| ----------------------- | ------------------------------------------------------------------------------------------ |
| The real landing's hero | The 3D Star Table, in Phase 0. The room screen stays flat until Phase 1.                   |
| Avatars in real rooms   | Each player picks a look in the lobby; the room stores it per seat. Details under Phase 1. |

Answered on 24 November 2026:

| Question                 | Answer                                                                                                                          |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| No 3D (issue 25)         | Hard gate on the landing and the room link, WebGL2 check, no flat version. See Client.                                          |
| Avatar picker (issue 21) | Lobby only, camera close on your seat, one `lobby:avatar` when the picker closes.                                               |
| Back to lobby (issue 22) | Game over only; keeps seats, looks, host and settings; clears ready and the game. Ending a game early is `room:end` (ADR 0017). |
| Phase 1 slicing (23)     | Three pull requests: 1a server rules, 1b avatars, 1c the lobby screen.                                                          |

Answered on 15 December 2026 (group play, `docs/plans/08-phase-6-group-play.md`):

| Question                | Answer                                                                                              |
| ----------------------- | --------------------------------------------------------------------------------------------------- |
| Who creates the room    | A phone, as before. The big screen attaches to it.                                                  |
| Turn timer and sleep    | The timer stays off by default. Phones hold a screen wake lock during a game.                       |
| Host hand-over          | Paused mid-game while a big screen is attached.                                                     |
| Reveal pacing           | A fixed timeline shared by the big screen and the phones. Reveal grace grows to 8 s everywhere.     |
| The phone               | A controller while a big screen is attached, with a per-phone "Show the table here" switch.         |
| Empty-room rule         | An attached big screen holds off the 10 minute rule mid-game.                                       |
| Getting onto the TV     | A laptop on HDMI or a cast tab. Smart TV browsers best effort. A QR code in the big screen's lobby. |
| Who may attach a screen | The host admits each big screen, in Phase 6.                                                        |
| Order                   | Issues 212 and 213, then Phase 6, then Phase 7, then the Phase 8 launch.                            |
| First playtest          | Adds a laptop on the TV.                                                                            |

Answered on 21 December 2026 (`docs/plans/09-bots.md`, `docs/plans/10-learn-to-play.md`):

| Question                              | Answer                                                                                          |
| ------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Bot difficulty                        | One bot level, no setting.                                                                      |
| A full table with bots                | A person who joins takes the newest bot's seat.                                                 |
| A bot Assassin with a human Evil ally | The bot decides alone, after a 20 second pause.                                                 |
| A timed-out card on a team of bots    | Accepted: if only one person was on the team, the table can tell they played Success.           |
| Order                                 | The guide and role tips before the Phase 8 launch, bots after Phase 7, then the practice table. |

Nothing is open.
