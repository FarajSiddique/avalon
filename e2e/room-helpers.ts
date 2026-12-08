import {
  expect,
  type Browser,
  type BrowserContext,
  type BrowserContextOptions,
  type Page,
} from "@playwright/test";
import { z } from "zod";
import { seatKey } from "../src/client/session";

/** Shared steps for the room's browser tests. */

export const players = (page: Page) => page.getByTestId("player");

export const field = (page: Page, name: string) =>
  page.getByRole("textbox", { name });

/** Long enough for software WebGL to build the scene on a busy runner. */
export const STAGE_TIMEOUT = { timeout: 60_000 };

/**
 * Wait until the stage has settled on a framing. Building the scene in
 * software freezes the page for seconds on a CI runner, so a test waits for
 * this before its first click. The engine writes `data-stage` only once the
 * scene runs, which is also after hydration.
 */
export async function onStage(page: Page, phase?: string): Promise<void> {
  await expect(page.locator("[data-stage-host]")).toHaveAttribute(
    "data-stage",
    phase ?? /^(hero|lobby|role|table)$/,
    STAGE_TIMEOUT,
  );
}

/** Open the landing and wait for its stage. */
export async function openLanding(page: Page): Promise<void> {
  await page.goto("/");
  await onStage(page, "hero");
}

/** Contexts made by `newPlayer`, closed by `closePlayers`. */
const opened: Array<BrowserContext> = [];

/** A new player: a separate browser context (storage), like a phone. */
export async function newPlayer(
  browser: Browser,
  options?: BrowserContextOptions,
) {
  const context = await browser.newContext(options);

  opened.push(context);
  const page = await context.newPage();

  return { context, page };
}

export async function createRoom(page: Page, name: string): Promise<string> {
  await openLanding(page);
  await field(page, "Your name").fill(name);
  await page.getByRole("button", { name: "Create a room" }).click();
  await onStage(page, "lobby");
  await expect(page.getByTestId("room-code")).toHaveText(/^[A-Z]{4}$/);
  await expect(players(page)).toHaveCount(1);

  return page.getByTestId("room-code").innerText();
}

export async function joinRoom(page: Page, code: string, name: string) {
  await page.goto(`/room/${code}`);
  await onStage(page, "lobby");
  await field(page, "Your name").fill(name);
  await page.getByRole("button", { name: "Join room" }).click();
  await onStage(page, "lobby");
  await expect(players(page).filter({ hasText: `${name} (you)` })).toHaveCount(
    1,
  );
}

/** Close every context `newPlayer` made. Call it from `afterEach`. */
export async function closePlayers(): Promise<void> {
  await Promise.all(opened.splice(0).map((context) => context.close()));
}

/** The parts of a sent `RoomView` the browser tests read. */
const sentViewSchema = z.object({
  stage: z.enum(["lobby", "game"]),
  players: z.array(
    z.object({ id: z.string(), name: z.string(), ready: z.boolean() }),
  ),
  you: z.object({
    id: z.string(),
    role: z.string().optional(),
    ladyResults: z
      .array(z.object({ playerId: z.string(), alignment: z.string() }))
      .optional(),
  }),
  ladyHolderId: z.string().nullable().optional(),
  ladyLog: z
    .array(z.object({ holderId: z.string(), targetId: z.string() }))
    .optional(),
  settings: z
    .object({
      optionalRoles: z.array(z.string()),
      ladyOfTheLake: z.boolean(),
    })
    .optional(),
  startBlockers: z
    .array(z.object({ kind: z.string(), allowed: z.number().optional() }))
    .optional(),
  leaderId: z.string().optional(),
  phase: z
    .object({
      name: z.string(),
      teamSize: z.number().optional(),
      candidateIds: z.array(z.string()).optional(),
      holderId: z.string().optional(),
      eligibleIds: z.array(z.string()).optional(),
      winner: z.string().optional(),
      reason: z.string().optional(),
      roles: z.record(z.string(), z.string()).optional(),
      assassinTargetId: z.string().nullable().optional(),
    })
    .optional(),
});

export type SentView = z.infer<typeof sentViewSchema>;

const frameSchema = z.union([
  z.object({
    type: z.literal("ack"),
    id: z.number(),
    result: z.object({
      ok: z.boolean(),
      data: z.unknown().optional(),
      error: z.object({ code: z.string() }).optional(),
    }),
  }),
  z.object({ type: z.literal("state"), view: sentViewSchema }),
  z.object({ type: z.literal("closed") }),
]);

/**
 * Open a second socket from this page, take the page's seat with its stored
 * token, then send one request. Returns its answer and the view in the state
 * that followed. This drives the protocol directly, to test the room's
 * answers (refusals included) apart from the page's controls.
 */
export async function sendRequest(
  page: Page,
  code: string,
  event: string,
  payload: unknown,
) {
  const raw = await page.evaluate(
    async ({ code, event, payload, tokenKey }) => {
      const token = window.localStorage.getItem(tokenKey);
      const url = new URL(`/api/socket/${code}`, window.location.href);

      url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
      const socket = new WebSocket(url);
      const frames: Array<string> = [];

      await new Promise((resolve) => {
        socket.addEventListener("open", resolve);
      });
      socket.addEventListener("message", (message) => {
        if (typeof message.data === "string" && message.data !== "pong") {
          frames.push(message.data);
        }
      });
      // An ack is the only frame with this exact `"id":N` pair.
      const answered = (id: number) =>
        new Promise<number>((resolve) => {
          const check = () => {
            const at = frames.findIndex(
              (f) => f.includes('"type":"ack"') && f.includes(`"id":${id},`),
            );

            if (at === -1) {
              window.setTimeout(check, 20);
            } else {
              resolve(at);
            }
          };

          check();
        });

      socket.send(
        JSON.stringify({ id: 1, event: "room:resume", payload: { token } }),
      );
      const resumed = await answered(1);

      socket.send(JSON.stringify({ id: 2, event, payload }));
      const ack = await answered(2);

      await new Promise((resolve) => {
        window.setTimeout(resolve, 200);
      });
      socket.close();

      return { frames: frames.slice(resumed + 1), ack };
    },
    { code, event, payload, tokenKey: seatKey(code) },
  );
  const frames = raw.frames.map((frame) =>
    frameSchema.parse(JSON.parse(frame)),
  );
  const ack = frames.find((f) => f.type === "ack" && f.id === 2);
  const state = frames.findLast((f) => f.type === "state");

  return {
    result: ack?.type === "ack" ? ack.result : null,
    view: state?.type === "state" ? state.view : null,
  };
}

/**
 * Every view this page is sent, on any of its sockets to the room, in order.
 * Call it before the page opens the room. With `firstOnly`, only the views
 * sent on the first socket it opens.
 */
export function watchViews(
  page: Page,
  { firstOnly = false } = {},
): Array<SentView> {
  const views: Array<SentView> = [];
  let watched = 0;

  page.on("websocket", (socket) => {
    if (!socket.url().includes("/api/socket/")) {
      return;
    }

    watched += 1;

    if (firstOnly && watched > 1) {
      return;
    }

    socket.on("framereceived", (frame) => {
      if (typeof frame.payload !== "string" || frame.payload === "pong") {
        return;
      }

      const message = frameSchema.parse(JSON.parse(frame.payload));

      if (message.type === "state") {
        views.push(message.view);
      }
    });
  });

  return views;
}

/**
 * A plain page (no scene) of this browser with a socket to the room that
 * stays open, after `event` on it is accepted: a join stores the seat's
 * token as the game page would. Returns the page, which `sendRequest` can
 * drive, and every view sent on that socket.
 */
async function seatOnPlainPage(
  context: BrowserContext,
  code: string,
  event: "room:join" | "room:resume",
  name?: string,
) {
  const page = await context.newPage();

  await page.goto("/api/health");
  const views = watchViews(page, { firstOnly: true });
  const answer = await page.evaluate(
    async ({ code, event, name, tokenKey }) => {
      const url = new URL(`/api/socket/${code}`, window.location.href);

      url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
      const socket = new WebSocket(url);

      await new Promise((resolve) => {
        socket.addEventListener("open", resolve);
      });
      const acked = new Promise<string>((resolve) => {
        socket.addEventListener("message", (message) => {
          const data = String(message.data);

          if (data.includes('"type":"ack"')) {
            resolve(data);
          }
        });
      });

      socket.send(
        JSON.stringify({
          id: 1,
          event,
          payload:
            event === "room:join"
              ? { name }
              : { token: window.localStorage.getItem(tokenKey) },
        }),
      );
      const data = await acked;
      const token = /"token":"([^"]+)"/.exec(data)?.[1];

      if (event === "room:join" && token) {
        window.localStorage.setItem(tokenKey, token);
      }

      return data;
    },
    { code, event, name, tokenKey: seatKey(code) },
  );
  const ack = frameSchema.parse(JSON.parse(answer));

  if (ack.type !== "ack" || !ack.result.ok) {
    throw new Error(`The room refused ${event}: ${answer}`);
  }

  return { page, views };
}

/**
 * Hold this browser's seat on a plain page, so the seat stays connected
 * after its game page is closed. Throws unless the room took the seat back.
 */
export async function holdSeat(context: BrowserContext, code: string) {
  const page = await context.newPage();

  // The join screen can show the seat before the join's answer stores its
  // token: wait for the token, not for the screen.
  await page.goto("/api/health");
  await page.waitForFunction(
    (key) => window.localStorage.getItem(key) !== null,
    seatKey(code),
    { timeout: 20_000 },
  );
  await page.close();

  return seatOnPlainPage(context, code, "room:resume");
}

/** The view the room sends this page's seat now, over a second socket. */
export async function currentView(
  page: Page,
  code: string,
): Promise<SentView | null> {
  const frames = await page.evaluate(
    async ({ code, tokenKey }) => {
      const token = window.localStorage.getItem(tokenKey);
      const url = new URL(`/api/socket/${code}`, window.location.href);

      url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
      const socket = new WebSocket(url);
      const seen: Array<string> = [];

      socket.addEventListener("message", (message) => {
        if (typeof message.data === "string" && message.data !== "pong") {
          seen.push(message.data);
        }
      });
      await new Promise((resolve) => {
        socket.addEventListener("open", resolve);
      });
      socket.send(
        JSON.stringify({ id: 1, event: "room:resume", payload: { token } }),
      );
      await new Promise((resolve) => {
        window.setTimeout(resolve, 500);
      });
      socket.close();

      return seen;
    },
    { code, tokenKey: seatKey(code) },
  );
  const state = frames
    .map((frame) => frameSchema.parse(JSON.parse(frame)))
    .findLast((f) => f.type === "state");

  return state?.type === "state" ? state.view : null;
}

/** A game's players: the host first, then the guests, in seat order. */
export interface Table {
  code: string;
  players: Array<{ context: BrowserContext; page: Page; name: string }>;
}

/**
 * Open a room with these players (the first hosts), ready everyone up and
 * start, then wait until every phone shows its role card.
 */
export async function startGame(
  browser: Browser,
  names: ReadonlyArray<string>,
  options?: BrowserContextOptions,
  /** The guests' options, if not the host's. */
  guestOptions: BrowserContextOptions | undefined = options,
  /** Runs on the host's page once everyone is ready, just before Start. */
  beforeStart?: (host: Page) => Promise<void>,
): Promise<Table> {
  const [hostName, ...guestNames] = names;

  if (!hostName) {
    throw new Error("A game needs a host");
  }

  const host = await newPlayer(browser, options);
  const code = await createRoom(host.page, hostName);
  const players = [{ ...host, name: hostName }];

  for (const name of guestNames) {
    const guest = await newPlayer(browser, guestOptions);

    // Not joinRoom: on a phone the player list starts closed.
    await guest.page.goto(`/room/${code}`);
    await onStage(guest.page, "lobby");
    await field(guest.page, "Your name").fill(name);
    const ready = guest.page.getByRole("button", { name: "I'm ready" });

    // A join sent while a busy runner drops the socket fails as offline
    // and is not resent, so press Join again until the lobby shows. With
    // full motion the camera flies in first.
    await expect(async () => {
      const join = guest.page.getByRole("button", { name: "Join room" });

      if (await join.isVisible()) {
        await join.click();
      }

      await expect(ready).toBeVisible({ timeout: 20_000 });
    }).toPass(STAGE_TIMEOUT);
    await ready.click();
    players.push({ ...guest, name });
  }

  const start = host.page.getByRole("button", { name: "Start", exact: true });

  await expect(start).toBeEnabled();
  await beforeStart?.(host.page);
  await start.click();

  for (const { page } of players) {
    await expect(page.getByRole("heading", { name: "Your role" })).toBeVisible(
      STAGE_TIMEOUT,
    );
  }

  return { code, players };
}

/** A seat of `startHeldGame`. */
export interface HeldPlayer {
  name: string;
  context: BrowserContext;
  /** The plain page that holds the seat; `sendRequest` drives it. */
  held: Page;
  /** Every view sent on the held socket. */
  views: Array<SentView>;
}

/**
 * A started game in which only the host's phone draws the scene: the host
 * opens the room and presses Start on the page, the guests join and ready
 * up over sockets on plain pages. A page drawing the scene in software
 * keeps a runner busy for seconds at every change, so a screenshot run
 * opens a game page (`openGamePage`) only for each phone it captures. Every
 * seat, the host's too, is held on a plain page.
 */
export async function startHeldGame(
  browser: Browser,
  names: ReadonlyArray<string>,
  options: BrowserContextOptions,
  /** Runs on the host's page once everyone is ready, just before Start. */
  beforeStart?: (host: Page) => Promise<void>,
) {
  const [hostName, ...guestNames] = names;

  if (!hostName) {
    throw new Error("A game needs a host");
  }

  const host = await newPlayer(browser, options);
  const code = await createRoom(host.page, hostName);
  const hostSeat = await holdSeat(host.context, code);
  const players: Array<HeldPlayer> = [
    {
      name: hostName,
      context: host.context,
      held: hostSeat.page,
      views: hostSeat.views,
    },
  ];

  for (const name of guestNames) {
    const { context } = await newPlayer(browser, options);
    const seat = await seatOnPlainPage(context, code, "room:join", name);
    const ready = await sendRequest(seat.page, code, "lobby:ready", {
      ready: true,
    });

    expect(ready.result?.ok, JSON.stringify(ready.result)).toBe(true);
    // newPlayer opened a page; this player has no game page yet.
    await context.pages()[0]?.close();
    players.push({ name, context, held: seat.page, views: seat.views });
  }

  const start = host.page.getByRole("button", { name: "Start", exact: true });

  await expect(start).toBeEnabled(STAGE_TIMEOUT);
  await beforeStart?.(host.page);
  await start.click();
  await expect(
    host.page.getByRole("heading", { name: "Your role" }),
  ).toBeVisible(STAGE_TIMEOUT);

  /** The table as `voteTeams` and `rejectFiveTeams` take it. */
  const asTable = (): Table => ({
    code,
    players: players.map((p) => ({
      name: p.name,
      context: p.context,
      page: p.held,
    })),
  });

  return { code, hostPage: host.page, players, asTable };
}

/** Open this seat's game page and wait for its stage. */
export async function openGamePage(
  player: HeldPlayer,
  code: string,
): Promise<Page> {
  const page = await player.context.newPage();

  await page.goto(`/room/${code}`);
  await onStage(page);

  return page;
}

/** Every player confirms their role over the socket. */
export async function confirmAll(
  table: Table,
  pages: ReadonlyArray<Page> = table.players.map((p) => p.page),
): Promise<void> {
  for (const page of pages) {
    const sent = await sendRequest(page, table.code, "game:action", {
      type: "confirm_role",
    });

    expect(sent.result?.ok).toBe(true);
  }
}

/**
 * Five teams proposed and rejected in a row, over the socket: Evil wins and
 * the game is over. Returns the last view the last voter was sent.
 */
export async function rejectFiveTeams(table: Table): Promise<SentView | null> {
  return voteTeams(table, ["reject", "reject", "reject", "reject", "reject"]);
}

/**
 * One team per vote, each proposed by its leader (the first seats, as many
 * as the quest needs) and voted on by everyone, over the socket. Returns
 * the last view the last leader was sent.
 */
export async function voteTeams(
  table: Table,
  rounds: ReadonlyArray<"approve" | "reject">,
): Promise<SentView | null> {
  // Each request runs in a plain page of the player's own browser (same
  // storage, so the same seat), not on the game page: a page drawing the
  // scene in software is too busy on a CI runner to send them quickly.
  const drivers = await Promise.all(
    table.players.map(async ({ context }) => {
      const page = await context.newPage();

      await page.goto("/api/health");

      return page;
    }),
  );
  const ids = new Map<string, Page>();

  for (const page of drivers) {
    const seen = await currentView(page, table.code);

    if (seen) {
      ids.set(seen.you.id, page);
    }
  }

  let view = drivers[0] ? await currentView(drivers[0], table.code) : null;

  for (const vote of rounds) {
    const leader = view?.leaderId ? ids.get(view.leaderId) : undefined;
    const size = view?.phase?.teamSize ?? 2;

    if (!leader || !view) {
      throw new Error("No leader to propose");
    }

    const proposed = await sendRequest(leader, table.code, "game:action", {
      type: "propose_team",
      playerIds: view.players.slice(0, size).map((p) => p.id),
    });

    expect(proposed.result?.ok).toBe(true);
    // Votes are secret until all are in, so they may arrive in any order.
    const votes = await Promise.all(
      drivers.map((page) =>
        sendRequest(page, table.code, "game:action", {
          type: "vote",
          vote,
        }),
      ),
    );

    for (const voted of votes) {
      expect(voted.result?.ok).toBe(true);
    }

    view = await currentView(leader, table.code);
  }

  await Promise.all(drivers.map((page) => page.close()));

  return view;
}

/**
 * Stop this page's installed clock a moment ahead of its own time: no
 * timer fires until the test runs it on. `pauseAt` refuses a time the page
 * has already passed, and a busy runner can take longer than any fixed
 * margin between reading the time and pausing, so it tries again from a
 * fresh reading. A short margin: a long jump would fire the heartbeat as
 * if the socket had gone quiet.
 */
export async function holdClock(page: Page): Promise<void> {
  for (let attempt = 0; ; attempt += 1) {
    const now = await page.evaluate(() => Date.now());

    try {
      await page.clock.pauseAt(now + 3000);

      return;
    } catch (error) {
      if (attempt >= 9 || !String(error).includes("to the past")) {
        throw error;
      }
    }
  }
}
