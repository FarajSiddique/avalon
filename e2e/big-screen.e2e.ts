import { expect, test, type Browser, type Page } from "@playwright/test";
import { z } from "zod";
import { screenKey } from "../src/client/screen-token";
import {
  closePlayers,
  createRoom,
  field,
  joinRoom,
  newPlayer,
  onStage,
  openLanding,
} from "./room-helpers";
import { installRoomSocket } from "./room-socket";

declare global {
  interface Window {
    rawScreens: Array<WebSocket>;
  }
}

test.afterEach(closePlayers);

const seats = (page: Page) => page.getByTestId("watch-seat");

const PHONE = { viewport: { width: 390, height: 844 } };
const BIG = { viewport: { width: 1440, height: 900 } };

const sentFrameSchema = z.object({ id: z.number(), event: z.string() });

const sentByPage = new WeakMap<Page, Array<string>>();

function recordSends(page: Page): void {
  const frames: Array<string> = [];

  sentByPage.set(page, frames);
  page.on("websocket", (socket) => {
    socket.on("framesent", ({ payload }) => {
      if (typeof payload === "string") {
        frames.push(payload);
      }
    });
  });
}

function sentEvents(page: Page): Array<string> {
  return (sentByPage.get(page) ?? [])
    .filter((frame) => frame !== "ping")
    .map((frame) => sentFrameSchema.parse(JSON.parse(frame)).event);
}

async function phoneHost(browser: Browser) {
  const host = await newPlayer(browser, PHONE);
  const code = await createRoom(host.page, "Wren");

  return { host, code };
}

async function bigScreen(browser: Browser, code: string) {
  const screen = await newPlayer(browser, BIG);

  recordSends(screen.page);
  await screen.page.goto(`/room/${code}/watch`);
  await onStage(screen.page, "lobby");

  return screen;
}

async function start(page: Page): Promise<string> {
  await page.getByRole("button", { name: "Start the big screen" }).click();
  const title = page.getByTestId("watch-title");

  await expect(title).toHaveText(/^Big screen [1-9]\d$/);
  await expect(
    page.getByText("Ask the host to allow it on their phone."),
  ).toBeVisible();

  return (await title.innerText()).replace("Big screen ", "");
}

test("the landing page offers a big screen and goes to its watch page", async ({
  browser,
}) => {
  const { code } = await phoneHost(browser);
  const laptop = await newPlayer(browser, BIG);

  await openLanding(laptop.page);
  const codeField = field(laptop.page, "Have a room code?");
  const show = laptop.page.getByRole("button", {
    name: "Show on a big screen",
  });

  await show.click();
  await expect(
    laptop.page.getByText("A room code is 4 letters."),
  ).toBeVisible();
  await codeField.fill(code.toLowerCase());
  await show.click();

  await expect(laptop.page).toHaveURL(new RegExp(`/room/${code}/watch$`));
  await expect(
    laptop.page.getByRole("button", { name: "Start the big screen" }),
  ).toBeVisible();
  await expect(laptop.page.getByRole("heading", { level: 1 })).toContainText(
    code,
  );
});

test("Enter in the shared code field joins the room, not the big screen", async ({
  browser,
}) => {
  const { code } = await phoneHost(browser);
  const guest = await newPlayer(browser, PHONE);

  await openLanding(guest.page);
  const codeField = field(guest.page, "Have a room code?");

  await codeField.fill(code);
  await codeField.press("Enter");

  await expect(
    guest.page.getByRole("button", { name: "Join room" }),
  ).toBeVisible();
  await expect(guest.page).toHaveURL(new RegExp(`/room/${code}$`));
});

test("a big screen waits, is allowed by the host, shows the lobby and resumes without asking", async ({
  browser,
}) => {
  const { host, code } = await phoneHost(browser);
  const guest = await newPlayer(browser, PHONE);

  await joinRoom(guest.page, code, "Ansel");
  const screen = await bigScreen(browser, code);
  const link = new URL(`/room/${code}`, screen.page.url()).href;

  const id = await start(screen.page);
  const sheet = host.page.getByTestId("screen-request");

  await expect(sheet).toContainText(
    `Big screen ${id} wants to show this table.`,
  );
  await expect(guest.page.getByTestId("screen-request")).toHaveCount(0);
  await sheet.getByRole("button", { name: "Allow" }).click();
  await expect(sheet).toHaveCount(0);

  await expect(
    screen.page.getByRole("heading", { name: "Join at avalononline.app" }),
  ).toBeVisible();
  await expect(screen.page.getByTestId("room-code")).toHaveText(code);
  const qr = screen.page.getByTestId("join-qr");

  await expect(qr).toBeVisible();
  await expect(qr).toHaveAttribute("data-link", link);
  await expect(qr.locator("path")).toHaveAttribute(
    "d",
    /^M\d+ \d+h\d+v1h-\d+z/,
  );
  await expect(seats(screen.page)).toHaveCount(2);
  await expect(
    screen.page.getByText("Waiting for 3 more players."),
  ).toBeVisible();
  const stored = await screen.page.evaluate(
    (key) => window.localStorage.getItem(key),
    screenKey(code),
  );

  expect(stored?.startsWith(`${code}.`)).toBe(true);

  const third = await newPlayer(browser, PHONE);

  await joinRoom(third.page, code, "Bram");
  await expect(seats(screen.page)).toHaveCount(3);
  await expect(
    screen.page.getByText("Waiting for 2 more players."),
  ).toBeVisible();
  expect(new Set(sentEvents(screen.page))).toEqual(new Set(["room:watch"]));

  await screen.page.reload();
  await onStage(screen.page, "lobby");
  await screen.page
    .getByRole("button", { name: "Start the big screen" })
    .click();
  await expect(screen.page.getByTestId("join-qr")).toBeVisible();
  await expect(seats(screen.page)).toHaveCount(3);
  await expect(sheet).toHaveCount(0);
  expect(new Set(sentEvents(screen.page))).toEqual(new Set(["room:watch"]));
});

test("a screen the host refuses says so and goes home", async ({ browser }) => {
  const { host, code } = await phoneHost(browser);
  const screen = await bigScreen(browser, code);

  await start(screen.page);
  await host.page
    .getByTestId("screen-request")
    .getByRole("button", { name: "Refuse" })
    .click();

  await expect(screen.page.getByTestId("watch-title")).toHaveText(
    "The host did not allow this big screen.",
  );
  await expect
    .poll(() =>
      screen.page.evaluate(
        (key) => window.localStorage.getItem(key),
        screenKey(code),
      ),
    )
    .toBeNull();
  await screen.page.getByRole("link", { name: "Back to home" }).click();
  await expect(
    screen.page.getByRole("button", { name: "Create a room" }),
  ).toBeVisible();
});

test("a room that does not exist gets the phone's closed page", async ({
  browser,
}) => {
  const screen = await newPlayer(browser, BIG);

  await screen.page.goto("/room/BCDF/watch");
  await onStage(screen.page, "lobby");
  await screen.page
    .getByRole("button", { name: "Start the big screen" })
    .click();

  await expect(screen.page.getByTestId("watch-title")).toHaveText(
    "This room does not exist or has ended.",
  );
  await expect(
    screen.page.getByRole("link", { name: "Back to home" }),
  ).toBeVisible();
});

test("a big screen still asks the host while other screens wait", async ({
  browser,
}) => {
  const { code } = await phoneHost(browser);
  const filler = await newPlayer(browser, BIG);

  await filler.page.goto("/api/health");
  await installRoomSocket(filler.page);
  await filler.page.evaluate(async (room) => {
    window.rawScreens = [];

    for (let i = 0; i < 4; i += 1) {
      const socket = window.openAvalonRoomSocket(room);
      const answered = new Promise<void>((resolve) => {
        socket.addEventListener("message", (message) => {
          if (String(message.data).includes('"type":"ack"')) {
            resolve();
          }
        });
      });

      await new Promise((resolve) => {
        socket.addEventListener("open", resolve);
      });
      socket.send(JSON.stringify({ id: 1, event: "room:watch", payload: {} }));
      await answered;
      window.rawScreens.push(socket);
    }
  }, code);

  const screen = await bigScreen(browser, code);

  await start(screen.page);
  await expect
    .poll(() =>
      filler.page.evaluate(
        () =>
          window.rawScreens.filter((s) => s.readyState === WebSocket.CLOSED)
            .length,
      ),
    )
    .toBe(1);
});
