import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Page,
} from "@playwright/test";
import { z } from "zod";
import { seatKey } from "../src/client/session";
import {
  HOST_UPDATE_GAP_MS,
  MAX_SCREEN_REQUESTS,
} from "../src/shared/constants";
import {
  closePlayers,
  createRoom,
  joinRoom,
  newPlayer,
  seatOnPlainPage,
} from "./room-helpers";
import { installRoomSocket } from "./room-socket";

declare global {
  interface Window {
    rawSockets: Record<
      string,
      { socket: WebSocket; frames: Array<string>; closedWith: number | null }
    >;
  }
}

test.afterEach(closePlayers);

const viewSchema = z.object({
  stage: z.string(),
  bigScreen: z.boolean().optional(),
  you: z.object({ screenRequests: z.array(z.string()) }).optional(),
  game: z.null().optional(),
});

const frameSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("ack"),
    id: z.number(),
    result: z.object({
      ok: z.boolean(),
      data: z.unknown().optional(),
      error: z.object({ code: z.string() }).optional(),
    }),
  }),
  z.object({ type: z.literal("state"), view: viewSchema }),
  z.object({ type: z.literal("closed"), reason: z.string() }),
]);

const grantSchema = z.object({
  screenId: z.string(),
  token: z.string(),
  admitted: z.boolean(),
});

type Frame = z.infer<typeof frameSchema>;

interface Raw {
  page: Page;
  name: string;
  nextId: number;
}

async function rawPage(context: BrowserContext): Promise<Page> {
  const page = await context.newPage();

  await page.goto("/api/health");
  await installRoomSocket(page);
  await page.evaluate(() => {
    window.rawSockets = {};
  });

  return page;
}

async function open(page: Page, name: string, code: string): Promise<Raw> {
  await page.evaluate(
    async ({ name, code }) => {
      const socket = window.openAvalonRoomSocket(code);
      const entry = { socket, frames: new Array<string>(), closedWith: null };

      window.rawSockets[name] = entry;
      socket.addEventListener("message", (message) => {
        if (typeof message.data === "string" && message.data !== "pong") {
          entry.frames.push(message.data);
        }
      });
      socket.addEventListener("close", (event) => {
        window.rawSockets[name] = { ...entry, closedWith: event.code };
      });
      await new Promise((resolve) => {
        socket.addEventListener("open", resolve);
      });
    },
    { name, code },
  );

  return { page, name, nextId: 1 };
}

async function rawFrames(raw: Raw): Promise<Array<string>> {
  return raw.page.evaluate(
    (name) => window.rawSockets[name]?.frames ?? [],
    raw.name,
  );
}

async function frames(raw: Raw): Promise<Array<Frame>> {
  return (await rawFrames(raw)).map((f) => frameSchema.parse(JSON.parse(f)));
}

async function closedWith(raw: Raw): Promise<number | null> {
  return raw.page.evaluate(
    (name) => window.rawSockets[name]?.closedWith ?? null,
    raw.name,
  );
}

async function ask(raw: Raw, event: string, payload: unknown) {
  const id = raw.nextId;

  raw.nextId += 1;
  await raw.page.evaluate(
    ({ name, message }) => {
      window.rawSockets[name]?.socket.send(message);
    },
    { name: raw.name, message: JSON.stringify({ id, event, payload }) },
  );

  const ackOf = async () =>
    (await frames(raw)).find((f) => f.type === "ack" && f.id === id) ?? null;

  await expect.poll(ackOf).not.toBeNull();
  const ack = await ackOf();

  if (ack?.type !== "ack") {
    throw new Error(`No ack for ${event}`);
  }

  return ack.result;
}

async function heardEverythingSoFar(raw: Raw): Promise<void> {
  expect((await ask(raw, "room:watch", {})).error?.code).toBe("NOT_ALLOWED");
}

async function watch(raw: Raw, token?: string) {
  const result = await ask(raw, "room:watch", token ? { token } : {});

  if (!result.ok) {
    throw new Error(`room:watch refused: ${result.error?.code ?? "?"}`);
  }

  return grantSchema.parse(result.data);
}

async function lastView(raw: Raw) {
  const state = (await frames(raw)).findLast((f) => f.type === "state");

  return state?.type === "state" ? state.view : null;
}

async function seatSocket(context: BrowserContext, code: string, name: string) {
  const page = await rawPage(context);
  const raw = await open(page, name, code);
  const token = await page.evaluate(
    (key) => window.localStorage.getItem(key),
    seatKey(code),
  );
  const resumed = await ask(raw, "room:resume", { token });

  expect(resumed.ok).toBe(true);

  return raw;
}

async function hostedRoom(browser: Browser) {
  const host = await newPlayer(browser);
  const code = await createRoom(host.page, "Wren");

  await host.page.close();

  return { host, code, hostSeat: await seatSocket(host.context, code, "host") };
}

async function guestedRoom(browser: Browser) {
  const { host, code, hostSeat } = await hostedRoom(browser);
  const guest = await newPlayer(browser);

  await seatOnPlainPage(guest.context, code, "room:join", "Ansel");

  return {
    host,
    code,
    hostSeat,
    guest,
    guestSeat: await seatSocket(guest.context, code, "guest"),
  };
}

test(
  "the host admits, refuses and removes big screens on the room socket",
  { tag: ["@6-check-2"] },
  async ({ browser }) => {
    const host = await newPlayer(browser);
    const code = await createRoom(host.page, "Wren");
    const guest = await newPlayer(browser);

    await joinRoom(guest.page, code, "Ansel");
    const hostSeat = await seatSocket(host.context, code, "host");
    const guestSeat = await seatSocket(guest.context, code, "guest");
    const laptop = await newPlayer(browser);
    const screens = await rawPage(laptop.context);
    const first = await open(screens, "first", code);

    const asked = await watch(first);

    expect(asked.screenId).toMatch(/^[1-9]\d$/);
    expect(asked.token.startsWith(`${code}.`)).toBe(true);
    expect(asked.admitted).toBe(false);
    expect((await frames(first)).map((f) => f.type)).toEqual(["ack"]);
    await expect
      .poll(async () => (await lastView(hostSeat))?.you?.screenRequests)
      .toEqual([asked.screenId]);
    expect((await lastView(guestSeat))?.you?.screenRequests).toEqual([]);
    expect(
      (await rawFrames(guestSeat)).some((f) =>
        f.includes(`"${asked.screenId}"`),
      ),
    ).toBe(false);

    const byGuest = await ask(guestSeat, "screen:admit", {
      screenId: asked.screenId,
      allow: true,
    });

    expect(byGuest.error?.code).toBe("NOT_HOST");
    expect((await ask(guestSeat, "room:watch", {})).error?.code).toBe(
      "NOT_ALLOWED",
    );
    expect(
      (await ask(first, "room:join", { name: "Sneaky" })).error?.code,
    ).toBe("NOT_ALLOWED");
    expect(
      (
        await ask(first, "screen:admit", {
          screenId: asked.screenId,
          allow: true,
        })
      ).error?.code,
    ).toBe("NOT_IN_ROOM");
    expect((await frames(first)).some((f) => f.type === "state")).toBe(false);

    const allowed = await ask(hostSeat, "screen:admit", {
      screenId: asked.screenId,
      allow: true,
    });

    expect(allowed.ok).toBe(true);
    await expect.poll(async () => (await lastView(first))?.stage).toBe("watch");
    const watchFrame = (await rawFrames(first)).find((f) =>
      f.includes('"type":"state"'),
    );

    expect(watchFrame).not.toContain('"you"');
    expect(watchFrame).not.toContain(asked.token.slice(code.length + 1));
    expect(await lastView(first)).toMatchObject({ game: null });
    await expect
      .poll(async () => (await lastView(hostSeat))?.bigScreen)
      .toBe(true);
    await expect
      .poll(async () => (await lastView(guestSeat))?.bigScreen)
      .toBe(true);
    expect((await lastView(hostSeat))?.you?.screenRequests).toEqual([]);

    const second = await open(screens, "second", code);
    const resumed = await watch(second, asked.token);

    expect(resumed).toEqual({ ...asked, admitted: true });
    expect((await lastView(second))?.stage).toBe("watch");
    await expect.poll(() => closedWith(first)).toBe(4004);
    expect((await frames(first)).at(-1)).toEqual({
      type: "closed",
      reason: "replaced",
    });

    const third = await open(screens, "third", code);
    const wrong = await watch(third, `${code}.not-the-secret`);

    expect(wrong.admitted).toBe(false);
    expect(wrong.screenId).not.toBe(asked.screenId);
    expect((await frames(third)).some((f) => f.type === "state")).toBe(false);

    const fourth = await open(screens, "fourth", code);
    const waiting = await watch(fourth);

    await expect
      .poll(async () =>
        (await lastView(hostSeat))?.you?.screenRequests.toSorted(),
      )
      .toEqual([wrong.screenId, waiting.screenId].toSorted());

    const refused = await ask(hostSeat, "screen:admit", {
      screenId: wrong.screenId,
      allow: false,
    });

    expect(refused.ok).toBe(true);
    await expect.poll(() => closedWith(third)).toBe(4004);
    expect((await frames(third)).at(-1)).toEqual({
      type: "closed",
      reason: "refused",
    });
    await expect
      .poll(async () => (await lastView(hostSeat))?.you?.screenRequests)
      .toEqual([waiting.screenId]);

    const removed = await ask(hostSeat, "screen:admit", {
      screenId: asked.screenId,
      allow: false,
    });

    expect(removed.ok).toBe(true);
    await expect.poll(() => closedWith(second)).toBe(4004);
    expect((await frames(second)).at(-1)).toEqual({
      type: "closed",
      reason: "refused",
    });
    await expect
      .poll(async () => (await lastView(guestSeat))?.bigScreen)
      .toBe(false);

    const later = await open(screens, "later", code);
    const again = await watch(later, asked.token);
    const used = new Set([asked, wrong, waiting, again].map((g) => g.screenId));
    const unknown = Array.from({ length: 90 }, (_, i) => String(10 + i)).find(
      (id) => !used.has(id),
    );

    expect(again.admitted).toBe(false);
    expect(
      (await ask(hostSeat, "screen:admit", { screenId: unknown, allow: true }))
        .error?.code,
    ).toBe("NOT_ALLOWED");
  },
);

async function hangUp(raw: Raw): Promise<void> {
  await raw.page.evaluate((name) => {
    window.rawSockets[name]?.socket.close();
  }, raw.name);
  await expect.poll(() => closedWith(raw)).not.toBeNull();
}

async function strangers(page: Page, code: string) {
  const grants = [];

  for (let i = 0; i < MAX_SCREEN_REQUESTS; i += 1) {
    const raw = await open(page, `stranger-${i}`, code);

    grants.push({ raw, grant: await watch(raw) });
  }

  return grants;
}

test("an admitted screen comes back and a new screen still asks while strangers hold every waiting place", async ({
  browser,
}) => {
  const { code, hostSeat } = await hostedRoom(browser);
  const laptop = await newPlayer(browser);
  const screens = await rawPage(laptop.context);
  const real = await open(screens, "real", code);
  const asked = await watch(real);

  expect(
    (
      await ask(hostSeat, "screen:admit", {
        screenId: asked.screenId,
        allow: true,
      })
    ).ok,
  ).toBe(true);
  await hangUp(real);

  const outsider = await newPlayer(browser);
  const flood = await strangers(await rawPage(outsider.context), code);
  const floodIds = flood.map((f) => f.grant.screenId);

  await expect
    .poll(async () =>
      (await lastView(hostSeat))?.you?.screenRequests.toSorted(),
    )
    .toEqual(floodIds.toSorted());

  const back = await open(screens, "back", code);

  expect(await watch(back, asked.token)).toEqual({
    ...asked,
    admitted: true,
  });
  await expect.poll(async () => (await lastView(back))?.stage).toBe("watch");

  const other = await newPlayer(browser);
  const fresh = await open(await rawPage(other.context), "fresh", code);
  const request = await watch(fresh);
  const [oldest] = flood;

  expect(request.admitted).toBe(false);
  await expect
    .poll(async () =>
      (await lastView(hostSeat))?.you?.screenRequests.toSorted(),
    )
    .toEqual([...floodIds.slice(1), request.screenId].toSorted());
  await expect.poll(() => (oldest ? closedWith(oldest.raw) : null)).toBe(1013);
  expect(
    (
      await ask(hostSeat, "screen:admit", {
        screenId: request.screenId,
        allow: true,
      })
    ).ok,
  ).toBe(true);
  await expect.poll(async () => (await lastView(fresh))?.stage).toBe("watch");
});

test("a screen that asks and hangs up tells only the host", async ({
  browser,
}) => {
  const { code, hostSeat, guestSeat } = await guestedRoom(browser);
  const guestStates = async () =>
    (await frames(guestSeat)).filter((f) => f.type === "state").length;

  await expect.poll(guestStates).toBeGreaterThan(0);
  const guestBefore = await guestStates();
  const outsider = await newPlayer(browser);
  const page = await rawPage(outsider.context);

  for (let i = 0; i < 3; i += 1) {
    const raw = await open(page, `knock-${i}`, code);
    const grant = await watch(raw);

    await expect
      .poll(async () => (await lastView(hostSeat))?.you?.screenRequests)
      .toEqual([grant.screenId]);
    await hangUp(raw);
    await expect
      .poll(async () => (await lastView(hostSeat))?.you?.screenRequests)
      .toEqual([]);
  }

  await heardEverythingSoFar(guestSeat);
  expect(await guestStates()).toBe(guestBefore);
});

test("a burst of screens that ask and hang up sends the host a few updates that end on the waiting list", async ({
  browser,
}) => {
  const { code, hostSeat } = await hostedRoom(browser);
  const hostStates = async () =>
    (await frames(hostSeat)).filter((f) => f.type === "state").length;

  await expect.poll(hostStates).toBeGreaterThan(0);
  const before = await hostStates();
  const outsider = await newPlayer(browser);
  const page = await rawPage(outsider.context);
  const burst = await page.evaluate(
    async ({ code, knocks, kept }) => {
      const startedAt = performance.now();
      const keptAcks: Array<string> = [];

      for (let i = 0; i < knocks; i += 1) {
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
          JSON.stringify({ id: 1, event: "room:watch", payload: {} }),
        );
        const frame = await ack;

        if (i < knocks - kept) {
          await new Promise((resolve) => {
            socket.addEventListener("close", resolve);
            socket.close();
          });
        } else {
          keptAcks.push(frame);
          window.rawSockets[`kept-${i}`] = {
            socket,
            frames: [],
            closedWith: null,
          };
        }
      }

      return { keptAcks, elapsedMs: performance.now() - startedAt };
    },
    { code, knocks: 40, kept: 2 },
  );

  const keptIds = burst.keptAcks.map((raw) => {
    const frame = frameSchema.parse(JSON.parse(raw));

    if (frame.type !== "ack") {
      throw new Error(`Expected an ack, got ${raw}`);
    }

    return grantSchema.parse(frame.result.data).screenId;
  });

  await expect
    .poll(async () =>
      (await lastView(hostSeat))?.you?.screenRequests.toSorted(),
    )
    .toEqual(keptIds.toSorted());
  const updates = (await hostStates()) - before;

  expect(updates).toBeGreaterThan(0);
  expect(updates).toBeLessThanOrEqual(
    Math.ceil(burst.elapsedMs / HOST_UPDATE_GAP_MS) + 2,
  );
  expect(updates).toBeLessThan(40);

  const laptop = await newPlayer(browser);
  const real = await open(await rawPage(laptop.context), "real", code);
  const request = await watch(real);

  await expect
    .poll(async () => (await lastView(hostSeat))?.you?.screenRequests, {
      timeout: 2000,
    })
    .toContain(request.screenId);
  expect(
    (
      await ask(hostSeat, "screen:admit", {
        screenId: request.screenId,
        allow: true,
      })
    ).ok,
  ).toBe(true);
  await expect.poll(async () => (await lastView(real))?.stage).toBe("watch");
});

async function states(raw: Raw): Promise<number> {
  return (await frames(raw)).filter((f) => f.type === "state").length;
}

async function admittedScreen(browser: Browser, code: string, hostSeat: Raw) {
  const laptop = await newPlayer(browser);
  const page = await rawPage(laptop.context);
  const first = await open(page, "screen", code);
  const asked = await watch(first);

  expect(
    (
      await ask(hostSeat, "screen:admit", {
        screenId: asked.screenId,
        allow: true,
      })
    ).ok,
  ).toBe(true);
  await expect.poll(async () => (await lastView(first))?.stage).toBe("watch");

  return { page, first, token: asked.token };
}

test("a second socket with the same screen token replaces the first, and the seats hear nothing", async ({
  browser,
}) => {
  const { code, hostSeat, guestSeat } = await guestedRoom(browser);
  const { page, first, token } = await admittedScreen(browser, code, hostSeat);

  await expect
    .poll(async () => (await lastView(guestSeat))?.bigScreen)
    .toBe(true);
  await expect
    .poll(async () => (await lastView(hostSeat))?.bigScreen)
    .toBe(true);
  await heardEverythingSoFar(guestSeat);
  await heardEverythingSoFar(hostSeat);
  const guestBefore = await states(guestSeat);
  const hostFramesBefore = await frames(hostSeat);
  const hostViewBefore = hostFramesBefore.findLast((f) => f.type === "state");
  const copies: Array<Raw> = [];

  for (let i = 0; i < 5; i += 1) {
    copies.push(await open(page, `copy-${i}`, code));
  }

  for (const copy of copies) {
    expect((await watch(copy, token)).admitted).toBe(true);
  }

  const last = copies.at(-1);

  if (!last) {
    throw new Error("no copies");
  }

  await expect.poll(async () => (await lastView(last))?.stage).toBe("watch");

  for (const earlier of [first, ...copies.slice(0, -1)]) {
    await expect.poll(() => closedWith(earlier)).toBe(4004);
    expect((await frames(earlier)).at(-1)).toEqual({
      type: "closed",
      reason: "replaced",
    });
  }

  expect(await closedWith(last)).toBeNull();
  await heardEverythingSoFar(guestSeat);
  await heardEverythingSoFar(hostSeat);
  expect(await states(guestSeat)).toBe(guestBefore);

  const hostAfter = (await frames(hostSeat))
    .slice(hostFramesBefore.length)
    .filter((f) => f.type === "state");

  for (const frame of hostAfter) {
    expect(frame).toEqual(hostViewBefore);
  }

  expect((await lastView(guestSeat))?.bigScreen).toBe(true);
  expect((await lastView(hostSeat))?.bigScreen).toBe(true);
});

test("an admitted screen that reconnects in a burst sends the seats a few updates that end on the truth", async ({
  browser,
}) => {
  const { code, hostSeat, guestSeat } = await guestedRoom(browser);
  const { page, first, token } = await admittedScreen(browser, code, hostSeat);

  await hangUp(first);
  await expect
    .poll(async () => (await lastView(guestSeat))?.bigScreen)
    .toBe(false);
  const guestBefore = await states(guestSeat);
  const hostBefore = await states(hostSeat);
  const cycles = 40;
  const burst = await page.evaluate(
    async ({ code, token, cycles }) => {
      const startedAt = performance.now();
      let watched = 0;

      for (let i = 0; i < cycles; i += 1) {
        const socket = window.openAvalonRoomSocket(code);

        await new Promise((resolve) => {
          socket.addEventListener("open", resolve);
        });
        const view = new Promise<void>((resolve) => {
          socket.addEventListener("message", (message) => {
            if (String(message.data).includes('"stage":"watch"')) {
              resolve();
            }
          });
        });

        socket.send(
          JSON.stringify({ id: 1, event: "room:watch", payload: { token } }),
        );
        await view;
        watched += 1;
        await new Promise((resolve) => {
          socket.addEventListener("close", resolve);
          socket.close();
        });
      }

      return { watched, elapsedMs: performance.now() - startedAt };
    },
    { code, token, cycles },
  );

  expect(burst.watched).toBe(cycles);
  await expect
    .poll(async () => (await lastView(guestSeat))?.bigScreen)
    .toBe(false);
  await expect
    .poll(async () => (await lastView(hostSeat))?.bigScreen)
    .toBe(false);

  const limit = Math.ceil(burst.elapsedMs / HOST_UPDATE_GAP_MS) + 2;

  for (const updates of [
    (await states(guestSeat)) - guestBefore,
    (await states(hostSeat)) - hostBefore,
  ]) {
    expect(updates).toBeLessThanOrEqual(limit);
    expect(updates).toBeLessThan(cycles);
  }

  const back = await open(page, "back", code);

  expect((await watch(back, token)).admitted).toBe(true);
  await expect.poll(async () => (await lastView(back))?.stage).toBe("watch");
  await expect
    .poll(async () => (await lastView(guestSeat))?.bigScreen, { timeout: 2000 })
    .toBe(true);
});
