import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { z } from "zod";
import { seatKey } from "../src/client/session";
import {
  closePlayers,
  createRoom,
  field,
  newPlayer,
  onStage,
  openLanding,
  players,
  sendRequest,
} from "./room-helpers";

test.afterEach(closePlayers);

const stateMessage = z.object({
  type: z.string(),
  view: z.object({ you: z.object({ id: z.string() }) }).optional(),
});

const watch = (page: Page): Array<string> => {
  const seen: Array<string> = [];

  page.on("websocket", (socket) => {
    if (!socket.url().includes("/api/socket/")) {
      return;
    }

    socket.on("framereceived", (frame) => {
      if (typeof frame.payload !== "string" || frame.payload === "pong") {
        return;
      }

      const parsed = stateMessage.safeParse(JSON.parse(frame.payload));

      if (parsed.success && parsed.data.type === "state" && parsed.data.view) {
        seen.push(parsed.data.view.you.id);
      }
    });
  });

  return seen;
};

async function expectConnected(page: Page) {
  await expect(page.getByTestId("connection")).toHaveAttribute(
    "data-online",
    "true",
  );
}

test(
  "two players see each other join, drop and return",
  { tag: "@smoke" },
  async ({ browser }) => {
    const { page: host } = await newPlayer(browser);
    const { page: guest, context: guestContext } = await newPlayer(browser);

    await openLanding(host);
    await field(host, "Your name").fill("Wren");
    await host.getByRole("button", { name: "Create a room" }).click();
    await onStage(host, "lobby");
    await expect(host.getByTestId("room-code")).toHaveText(/^[A-Z]{4}$/);
    const code = await host.getByTestId("room-code").innerText();

    await expect(host).toHaveURL(new RegExp(`/room/${code}$`));
    await expect(players(host)).toHaveCount(1);
    await expect(players(host).first()).toContainText("Wren (you)");
    await expectConnected(host);

    await openLanding(guest);
    await field(guest, "Have a room code?").fill(code.toLowerCase());
    await guest.getByRole("button", { name: "Join", exact: true }).click();
    await expect(guest.getByTestId("room-code")).toHaveText(code);
    await field(guest, "Your name").fill("Ansel");
    await guest.getByRole("button", { name: "Join room" }).click();
    await onStage(guest, "lobby");

    for (const page of [host, guest]) {
      await expect(players(page)).toHaveCount(2);
      await expect(players(page).nth(0)).toContainText("Wren");
      await expect(players(page).nth(1)).toContainText("Ansel");
    }

    await expect(players(guest).nth(1)).toContainText("Ansel (you)");
    await expect(players(host).nth(0)).toContainText("Host");
    await expectConnected(guest);

    const { page: stranger } = await newPlayer(browser);

    await stranger.goto(`/room/${code}`);
    await onStage(stranger, "lobby");
    await field(stranger, "Your name").fill("wren");
    await stranger.getByRole("button", { name: "Join room" }).click();
    await expect(
      stranger.getByRole("main").getByRole("alert").filter({ hasText: /./ }),
    ).toContainText("has that name");

    await guest.close();
    await expect(players(host).nth(1)).toHaveAttribute(
      "data-connected",
      "false",
    );
    await expect(players(host)).toHaveCount(2);

    const guestAgain = await guestContext.newPage();

    await guestAgain.goto(`/room/${code}`);
    await onStage(guestAgain, "lobby");
    await expect(players(guestAgain)).toHaveCount(2);
    await expect(players(guestAgain).nth(1)).toContainText("Ansel (you)");
    await expect(players(host).nth(1)).toHaveAttribute(
      "data-connected",
      "true",
    );

    await host.reload();
    await expect(players(host).nth(0)).toContainText("Wren (you)");
    await expect(players(host)).toHaveCount(2);
  },
);

test(
  "each browser is only ever sent its own view",
  { tag: "@smoke" },
  async ({ browser }) => {
    const { page: host } = await newPlayer(browser);
    const { page: guest } = await newPlayer(browser);
    const hostSaw = watch(host);
    const guestSaw = watch(guest);

    await openLanding(host);
    await field(host, "Your name").fill("Wren");
    await host.getByRole("button", { name: "Create a room" }).click();
    await onStage(host, "lobby");
    await expect(host.getByTestId("room-code")).toHaveText(/^[A-Z]{4}$/);
    const code = await host.getByTestId("room-code").innerText();

    await guest.goto(`/room/${code}`);
    await onStage(guest, "lobby");
    await field(guest, "Your name").fill("Ansel");
    await guest.getByRole("button", { name: "Join room" }).click();
    await onStage(guest, "lobby");
    await expect(players(host)).toHaveCount(2);
    await expect(players(guest)).toHaveCount(2);

    expect(hostSaw.length).toBeGreaterThan(1);
    expect(guestSaw.length).toBeGreaterThan(0);
    expect(new Set(hostSaw).size).toBe(1);
    expect(new Set(guestSaw).size).toBe(1);
    expect(hostSaw[0]).not.toBe(guestSaw[0]);
  },
);

test("an unknown room code says so", async ({ page }) => {
  await page.goto("/room/ZZZZ");
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "does not exist",
  );
  await expect(field(page, "Your name")).toHaveCount(0);
});

test("a malformed room code shows the not-found page", async ({ page }) => {
  await page.goto("/room/not-a-code");
  await expect(
    page.getByRole("heading", { name: "Page not found" }),
  ).toBeVisible();
  await expect(page.getByTestId("room-code")).toHaveCount(0);
});

function storedSeat(page: Page, code: string) {
  return page.evaluate(
    (key) => window.localStorage.getItem(key),
    seatKey(code),
  );
}

async function sendReady(page: Page, code: string, ready: boolean) {
  const { result, view } = await sendRequest(page, code, "lobby:ready", {
    ready,
  });

  return {
    result,
    seats: view?.players.map((p) => [p.name, p.ready]) ?? null,
  };
}

test("a guest readies up, and the host cannot", async ({ browser }) => {
  const { page: host } = await newPlayer(browser);
  const { page: guest } = await newPlayer(browser);

  await openLanding(host);
  await field(host, "Your name").fill("Wren");
  await host.getByRole("button", { name: "Create a room" }).click();
  await onStage(host, "lobby");
  await expect(host.getByTestId("room-code")).toHaveText(/^[A-Z]{4}$/);
  const code = await host.getByTestId("room-code").innerText();

  await guest.goto(`/room/${code}`);
  await onStage(guest, "lobby");
  await field(guest, "Your name").fill("Ansel");
  await guest.getByRole("button", { name: "Join room" }).click();
  await onStage(guest, "lobby");
  await expect(players(host)).toHaveCount(2);
  await expect(players(guest)).toHaveCount(2);

  const readied = await sendReady(guest, code, true);

  expect(readied.result).toEqual({ ok: true, data: null });
  expect(readied.seats).toEqual([
    ["Wren", false],
    ["Ansel", true],
  ]);

  const hostTried = await sendReady(host, code, true);

  expect(hostTried.result).toMatchObject({
    ok: false,
    error: { code: "NOT_ALLOWED" },
  });

  const unreadied = await sendReady(guest, code, false);

  expect(unreadied.seats).toEqual([
    ["Wren", false],
    ["Ansel", false],
  ]);
});

function holdJoinAnswer(context: BrowserContext) {
  let sent: (() => void) | undefined;
  const held = {
    release: () => {},
    stateSent: new Promise<void>((resolve) => {
      sent = resolve;
    }),
  };

  return context
    .routeWebSocket(/\/api\/socket\//, (page) => {
      const server = page.connectToServer();
      const queue: Array<string | Buffer> = [];
      let joinAck: string | null = null;
      let holding = true;

      page.onMessage((message) => {
        const match = /^\{"id":(\d+),"event":"room:join"/.exec(String(message));

        if (match) {
          joinAck = `{"type":"ack","id":${match[1]},`;
        }

        server.send(message);
      });
      server.onMessage((message) => {
        const text = String(message);

        if (holding && joinAck && text.startsWith(joinAck)) {
          queue.push(message);

          return;
        }

        page.send(message);

        if (joinAck && text.startsWith('{"type":"state"')) {
          sent?.();
        }
      });

      held.release = () => {
        holding = false;

        for (const message of queue.splice(0)) {
          page.send(message);
        }
      };
    })
    .then(() => held);
}

function drawn(page: Page) {
  return page.evaluate(
    () =>
      new Promise<void>((done) => {
        requestAnimationFrame(() => requestAnimationFrame(() => done()));
      }),
  );
}

test("a joining player is shown the lobby only once their seat is saved", async ({
  browser,
}) => {
  const { page: host } = await newPlayer(browser);
  const { page: guest, context } = await newPlayer(browser);
  const held = await holdJoinAnswer(context);
  const code = await createRoom(host, "Wren");

  await guest.goto(`/room/${code}`);
  await onStage(guest, "lobby");
  await field(guest, "Your name").fill("Ansel");
  await guest.getByRole("button", { name: "Join room" }).click();
  await expect(players(host)).toHaveCount(2);
  await held.stateSent;
  await drawn(guest);

  expect(await players(guest).count()).toBe(0);
  expect(await storedSeat(guest, code)).toBeNull();

  held.release();
  await expect(players(guest)).toHaveCount(2);
  expect(await storedSeat(guest, code)).not.toBeNull();
});

test("the host saves any role mix, and too many Evil roles block Start", async ({
  browser,
}) => {
  const playersInRoom = await Promise.all(
    Array.from({ length: 5 }, () => newPlayer(browser)),
  );
  const pages = playersInRoom.map((player) => player.page);
  const [host, ...guests] = pages;

  if (!host) {
    throw new Error("No host page");
  }

  await openLanding(host);
  await field(host, "Your name").fill("Wren");
  await host.getByRole("button", { name: "Create a room" }).click();
  await onStage(host, "lobby");
  await expect(host.getByTestId("room-code")).toHaveText(/^[A-Z]{4}$/);
  const code = await host.getByTestId("room-code").innerText();

  for (const [i, guest] of guests.entries()) {
    await guest.goto(`/room/${code}`);
    await onStage(guest, "lobby");
    await field(guest, "Your name").fill(`Guest${i + 1}`);
    await guest.getByRole("button", { name: "Join room" }).click();
    await onStage(guest, "lobby");
    await expect(players(guest)).toHaveCount(i + 2);
    await sendReady(guest, code, true);
  }

  const tooMany = await sendRequest(host, code, "lobby:settings", {
    optionalRoles: ["morgana", "mordred"],
    ladyOfTheLake: true,
  });

  expect(tooMany.result).toEqual({ ok: true, data: null });
  expect(tooMany.view, "a state frame after the change").not.toBeNull();
  expect(tooMany.view?.settings).toEqual({
    optionalRoles: ["morgana", "mordred"],
    ladyOfTheLake: true,
    turnTimer: null,
  });
  expect(tooMany.view?.startBlockers).toEqual([
    { kind: "too_many_evil_roles", allowed: 2 },
  ]);

  const guest = guests[0];

  if (!guest) {
    throw new Error("No guest page");
  }

  const guestTried = await sendRequest(guest, code, "lobby:settings", {
    optionalRoles: [],
    ladyOfTheLake: false,
  });

  expect(guestTried.result).toMatchObject({
    ok: false,
    error: { code: "NOT_HOST" },
  });

  const fits = await sendRequest(host, code, "lobby:settings", {
    optionalRoles: ["morgana"],
    ladyOfTheLake: true,
  });

  expect(fits.view, "a state frame after the change").not.toBeNull();
  expect(fits.view?.startBlockers).toEqual([]);
  expect(fits.view?.players.slice(1).every((p) => p.ready)).toBe(true);
});
