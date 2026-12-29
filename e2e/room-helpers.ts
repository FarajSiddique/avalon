import {
  expect,
  type Browser,
  type BrowserContext,
  type BrowserContextOptions,
  type Page,
} from "@playwright/test";
import { z } from "zod";
import { seatKey } from "../src/client/session";
import { installRoomSocket } from "./room-socket";
import { expectSceneBudget } from "./scene-budget";

type Frames = Pick<Window, "requestAnimationFrame" | "cancelAnimationFrame">;

declare global {
  interface Window {
    __pwClock?: { builtins: Frames };
    heldFrames?: Frames;
  }
}

export const players = (page: Page) => page.getByTestId("player");

export const field = (page: Page, name: string) =>
  page.getByRole("textbox", { name });

export const STAGE_TIMEOUT = { timeout: 60_000 };

export const CLOSES_ITSELF =
  "[data-vote-reveal], [data-quest-reveal], [data-lady-line]";

export async function passReveal(page: Page): Promise<void> {
  const closing = page.locator(CLOSES_ITSELF);

  if ((await closing.count()) > 0) {
    await expect(closing).toHaveCount(0, STAGE_TIMEOUT);

    return;
  }

  await page
    .getByRole("region", { name: "The round" })
    .getByRole("button", { name: "Continue", exact: true })
    .click(STAGE_TIMEOUT);
}

export async function onStage(page: Page, phase?: string): Promise<void> {
  await expect(page.locator("[data-stage-host]")).toHaveAttribute(
    "data-stage",
    phase ?? /^(hero|lobby|role|table)$/,
    STAGE_TIMEOUT,
  );
  await expectSceneBudget(page);
}

export async function openLanding(page: Page): Promise<void> {
  await page.goto("/");
  await onStage(page, "hero");
}

const opened: Array<BrowserContext> = [];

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

export async function closePlayers(): Promise<void> {
  await Promise.all(opened.splice(0).map((context) => context.close()));
}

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
      turnTimer: z.number().nullable().optional(),
    })
    .optional(),
  startBlockers: z
    .array(z.object({ kind: z.string(), allowed: z.number().optional() }))
    .optional(),
  endedEarlyBy: z.string().nullable().optional(),
  leaderId: z.string().optional(),
  rejections: z.number().optional(),
  questIndex: z.number().optional(),
  proposals: z.array(z.object({ questIndex: z.number() })).optional(),
  turn: z
    .object({ endsAt: z.number(), serverNow: z.number() })
    .nullable()
    .optional(),
  timeouts: z
    .array(
      z.object({
        kind: z.string(),
        playerIds: z.array(z.string()).optional(),
        fromId: z.string().optional(),
        toId: z.string().optional(),
      }),
    )
    .optional(),
  phase: z
    .object({
      name: z.string(),
      teamSize: z.number().optional(),
      playedCount: z.number().optional(),
      playedIds: z.array(z.string()).optional(),
      teamIds: z.array(z.string()).optional(),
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

export async function joinOnRawSocket(page: Page, code: string, name: string) {
  await installRoomSocket(page);
  const raw = await page.evaluate(
    async ({ code, name }) => {
      const socket = window.openAvalonRoomSocket(code);

      await new Promise((resolve) => {
        socket.addEventListener("open", resolve);
      });
      const ack = new Promise<string>((resolve) => {
        socket.addEventListener("message", (message) => {
          const data = String(message.data);

          if (data.includes('"type":"ack"')) {
            resolve(data);
          }
        });
      });

      socket.send(
        JSON.stringify({ id: 1, event: "room:join", payload: { name } }),
      );
      const frame = await ack;

      socket.close();

      return frame;
    },
    { code, name },
  );
  const frame = frameSchema.parse(JSON.parse(raw));

  if (frame.type !== "ack") {
    throw new Error(`Expected an ack, got ${raw}`);
  }

  return { ok: frame.result.ok, code: frame.result.error?.code ?? null };
}

export async function sendRequest(
  page: Page,
  code: string,
  event: string,
  payload: unknown,
) {
  await installRoomSocket(page);
  const raw = await page.evaluate(
    async ({ code, event, payload, tokenKey }) => {
      const token = window.localStorage.getItem(tokenKey);
      const socket = window.openAvalonRoomSocket(code);
      const frames: Array<string> = [];
      const waiting = new Map<number, (at: number) => void>();
      const ackOf = (frame: string) =>
        [...waiting.keys()].find(
          (id) =>
            frame.includes('"type":"ack"') && frame.includes(`"id":${id},`),
        );

      await new Promise((resolve) => {
        socket.addEventListener("open", resolve);
      });
      socket.addEventListener("message", (message) => {
        if (typeof message.data === "string" && message.data !== "pong") {
          frames.push(message.data);
          const id = ackOf(message.data);

          if (id !== undefined) {
            waiting.get(id)?.(frames.length - 1);
            waiting.delete(id);
          }
        }
      });
      const answered = (id: number) =>
        new Promise<number>((resolve) => {
          waiting.set(id, resolve);
        });

      socket.send(
        JSON.stringify({ id: 1, event: "room:resume", payload: { token } }),
      );
      const resumed = await answered(1);

      socket.send(JSON.stringify({ id: 2, event, payload }));
      const ack = await answered(2);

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

export async function seatOnPlainPage(
  context: BrowserContext,
  code: string,
  event: "room:join" | "room:resume",
  name?: string,
) {
  const page = await context.newPage();

  await page.goto("/api/health");
  const views = watchViews(page, { firstOnly: true });

  await installRoomSocket(page);
  const answer = await page.evaluate(
    async ({ code, event, name, tokenKey }) => {
      const socket = window.openAvalonRoomSocket(code);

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

export async function holdSeat(context: BrowserContext, code: string) {
  const page = await context.newPage();

  await page.goto("/api/health");
  await page.waitForFunction(
    (key) => window.localStorage.getItem(key) !== null,
    seatKey(code),
    { timeout: 20_000 },
  );
  await page.close();

  return seatOnPlainPage(context, code, "room:resume");
}

export async function currentView(
  page: Page,
  code: string,
): Promise<SentView | null> {
  await installRoomSocket(page);
  const frames = await page.evaluate(
    async ({ code, tokenKey }) => {
      const token = window.localStorage.getItem(tokenKey);
      const socket = window.openAvalonRoomSocket(code);
      const seen: Array<string> = [];
      const answered = new Promise((resolve) => {
        socket.addEventListener("message", (message) => {
          if (typeof message.data === "string" && message.data !== "pong") {
            seen.push(message.data);

            if (
              message.data.includes('"type":"ack"') &&
              message.data.includes('"id":1,')
            ) {
              resolve(null);
            }
          }
        });
      });

      await new Promise((resolve) => {
        socket.addEventListener("open", resolve);
      });
      socket.send(
        JSON.stringify({ id: 1, event: "room:resume", payload: { token } }),
      );
      await answered;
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

export interface Table {
  code: string;
  players: Array<{ context: BrowserContext; page: Page; name: string }>;
}

export async function startGame(
  browser: Browser,
  names: ReadonlyArray<string>,
  options?: BrowserContextOptions,
  guestOptions: BrowserContextOptions | undefined = options,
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

    await guest.page.goto(`/room/${code}`);
    await onStage(guest.page, "lobby");
    await field(guest.page, "Your name").fill(name);
    const ready = guest.page.getByRole("button", { name: "I'm ready" });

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

export interface HeldPlayer {
  name: string;
  context: BrowserContext;
  held: Page;
  views: Array<SentView>;
}

export async function startHeldGame(
  browser: Browser,
  names: ReadonlyArray<string>,
  options: BrowserContextOptions,
  beforeStart?: (
    host: Page,
    players: ReadonlyArray<HeldPlayer>,
  ) => Promise<void>,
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
    await context.pages()[0]?.close();
    players.push({ name, context, held: seat.page, views: seat.views });
  }

  const start = host.page.getByRole("button", { name: "Start", exact: true });

  await expect(start).toBeEnabled(STAGE_TIMEOUT);
  await beforeStart?.(host.page, players);
  await start.click();
  await expect(
    host.page.getByRole("heading", { name: "Your role" }),
  ).toBeVisible(STAGE_TIMEOUT);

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

export async function openGamePage(
  player: HeldPlayer,
  code: string,
): Promise<Page> {
  const page = await player.context.newPage();

  await page.goto(`/room/${code}`);
  await onStage(page);

  return page;
}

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

export async function rejectFiveTeams(table: Table): Promise<SentView | null> {
  return voteTeams(table, ["reject", "reject", "reject", "reject", "reject"]);
}

export async function voteTeams(
  table: Table,
  rounds: ReadonlyArray<"approve" | "reject">,
): Promise<SentView | null> {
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

async function drawOnHeldFrames(page: Page): Promise<void> {
  await page.evaluate(() => {
    if (window.heldFrames) {
      window.requestAnimationFrame = window.heldFrames.requestAnimationFrame;
    }
  });
}

async function drawOnBrowserFrames(page: Page): Promise<void> {
  await page.evaluate(() => {
    const browser = window.__pwClock?.builtins;

    if (!browser) {
      throw new Error("releaseClock: this page has no Playwright clock");
    }

    const held = (window.heldFrames ??= {
      requestAnimationFrame: window.requestAnimationFrame,
      cancelAnimationFrame: window.cancelAnimationFrame,
    });

    window.requestAnimationFrame = (draw) =>
      browser.requestAnimationFrame(() => draw(performance.now()));

    window.cancelAnimationFrame = (id) => {
      held.cancelAnimationFrame.call(window, id);
      browser.cancelAnimationFrame(id);
    };
  });
}

export async function releaseClock(page: Page): Promise<void> {
  await page.clock.resume();
  await drawOnBrowserFrames(page);
}

export async function holdClock(
  page: Page,
  { leadMs = 3000 }: { leadMs?: number } = {},
): Promise<void> {
  await drawOnHeldFrames(page);

  for (let attempt = 0; ; attempt += 1) {
    const now = await page.evaluate(() => Date.now());

    try {
      await page.clock.pauseAt(now + leadMs);

      return;
    } catch (error) {
      if (attempt >= 9 || !String(error).includes("to the past")) {
        throw error;
      }
    }
  }
}

export async function resize(
  page: Page,
  viewport: { width: number; height: number },
): Promise<void> {
  await page.setViewportSize(viewport);
  await page.evaluate(
    () =>
      new Promise<void>((drawn) => {
        requestAnimationFrame(() => requestAnimationFrame(() => drawn()));
      }),
  );
}
