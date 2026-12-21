import { mkdirSync } from "node:fs";
import path from "node:path";
import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Page,
} from "@playwright/test";
import { NAMES } from "./game-capture";
import {
  closePlayers,
  createRoom,
  newPlayer,
  onStage,
  seatOnPlainPage,
  startHeldGame,
  STAGE_TIMEOUT,
} from "./room-helpers";
import { installRoomSocket } from "./room-socket";
import { expectSceneBudget } from "./scene-budget";

declare global {
  interface Window {
    shotScreens: Array<WebSocket>;
  }
}

test.afterEach(closePlayers);

const OUT = path.join(
  import.meta.dirname,
  "..",
  "docs",
  "design",
  "screenshots",
  "watch",
);

const PHONE = {
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  reducedMotion: "reduce",
} as const;

const SCREENS = [
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
] as const;

const SETTLE_FRAMES = 60;

async function drawFrames(page: Page, count: number): Promise<void> {
  await page.evaluate(
    (frames) =>
      new Promise<void>((done) => {
        let drawn = 0;

        const tick = () => {
          drawn += 1;

          if (drawn >= frames) {
            done();
          } else {
            requestAnimationFrame(tick);
          }
        };

        requestAnimationFrame(tick);
      }),
    count,
  );
}

async function capture(page: Page, name: string, width: number) {
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );

  expect(overflow, "horizontal overflow in px").toBeLessThanOrEqual(0);
  await expectSceneBudget(page);
  await page.evaluate(() => document.fonts.ready);
  await drawFrames(page, SETTLE_FRAMES);
  mkdirSync(OUT, { recursive: true });
  await page.screenshot({
    path: path.join(OUT, `${name}-${width}.jpg`),
    type: "jpeg",
    quality: 82,
    timeout: 60_000,
  });
}

async function askAsScreen(context: BrowserContext, code: string) {
  const page = await context.newPage();

  await page.goto("/api/health");
  await installRoomSocket(page);
  await page.evaluate(async (room) => {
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
    window.shotScreens = [socket];
  }, code);

  return page;
}

async function openScreen(
  browser: Browser,
  code: string,
  size: (typeof SCREENS)[number],
) {
  const screen = await newPlayer(browser, {
    viewport: size,
    reducedMotion: "reduce",
  });

  await screen.page.goto(`/room/${code}/watch`);
  await onStage(screen.page, "lobby");

  return screen;
}

for (const size of SCREENS) {
  test.describe(`watch ${size.width}`, { tag: "@6d-watch" }, () => {
    test("start, waiting and refused", async ({ browser }) => {
      test.setTimeout(240_000);
      const host = await newPlayer(browser, PHONE);
      const code = await createRoom(host.page, "Wren");
      const screen = await openScreen(browser, code, size);
      const { page } = screen;

      await expect(
        page.getByRole("button", { name: "Start the big screen" }),
      ).toBeVisible();
      await capture(page, "01-start", size.width);

      await page.getByRole("button", { name: "Start the big screen" }).click();
      await expect(page.getByTestId("watch-title")).toHaveText(
        /^Big screen [1-9]\d$/,
      );
      await capture(page, "02-waiting", size.width);

      await host.page
        .getByTestId("screen-request")
        .getByRole("button", { name: "Refuse" })
        .click();
      await expect(page.getByTestId("watch-title")).toHaveText(
        "The host did not allow this big screen.",
      );
      await capture(page, "03-refused", size.width);
    });

    test("the lobby", async ({ browser }) => {
      test.setTimeout(240_000);
      const host = await newPlayer(browser, PHONE);
      const code = await createRoom(host.page, "Wren");
      const screen = await openScreen(browser, code, size);
      const { page } = screen;

      await page.getByRole("button", { name: "Start the big screen" }).click();
      await host.page
        .getByTestId("screen-request")
        .getByRole("button", { name: "Allow" })
        .click();
      await expect(page.getByTestId("join-qr")).toBeVisible(STAGE_TIMEOUT);
      await capture(page, "04-lobby-one-seat", size.width);

      for (const name of NAMES.slice(1, 4)) {
        const { context } = await newPlayer(browser, PHONE);

        await seatOnPlainPage(context, code, "room:join", name);
      }

      await expect(page.getByTestId("watch-seat")).toHaveCount(4);
      await expect(page.getByText("Waiting for 1 more player.")).toBeVisible();
      await capture(page, "05-lobby-four-seats", size.width);
    });
  });
}

test.describe("host sheet 390", { tag: "@6d-watch" }, () => {
  test("in the lobby", async ({ browser }) => {
    test.setTimeout(240_000);
    const host = await newPlayer(browser, PHONE);
    const code = await createRoom(host.page, "Wren");

    await askAsScreen(host.context, code);
    await expect(host.page.getByTestId("screen-request")).toContainText(
      /^A big screen is askingBig screen [1-9]\d wants to show this table\./,
    );
    await capture(host.page, "06-host-sheet-lobby", 390);
  });

  test("in a game", async ({ browser }) => {
    test.setTimeout(360_000);
    const table = await startHeldGame(browser, NAMES, PHONE);

    const [first] = table.players;

    if (!first) {
      throw new Error("No host");
    }

    await askAsScreen(first.context, table.code);
    await expect(table.hostPage.getByTestId("screen-request")).toBeVisible(
      STAGE_TIMEOUT,
    );
    await capture(table.hostPage, "07-host-sheet-game", 390);
  });
});
