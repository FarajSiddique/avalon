import { mkdirSync } from "node:fs";
import path from "node:path";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { roleViews, tableViews } from "../src/components/table/table-fixtures";
import {
  endedByHost,
  endedByLeaver,
  endedForGuest,
  asGuest,
  onScreen,
} from "./end-game-views";
import { holdFrames } from "./frames";
import { endRow, guide, menu, openMenu, rulesRow } from "./game-menu";
import { finishTransitions, mockedRoom } from "./mock-room";
import {
  closePlayers,
  confirmAll,
  newPlayer,
  onStage,
  openGamePage,
  sendRequest,
  STAGE_TIMEOUT,
  startHeldGame,
} from "./room-helpers";
import { expectStep, watchGameTable } from "./watch-game-table";

test.afterEach(closePlayers);

const OUT = path.join(
  import.meta.dirname,
  "..",
  "docs",
  "design",
  "screenshots",
  "endgame",
);

const READ_MS = 1500;

type Width = 390 | 1440;

const sizeOf = (width: Width) => ({ width, height: width === 390 ? 844 : 900 });

const sheet = (page: Page) =>
  page.getByRole("dialog", { name: "End this game?" });

async function open(browser: Browser, width: Width): Promise<Page> {
  const { page } = await newPlayer(browser, {
    viewport: sizeOf(width),
    deviceScaleFactor: width === 390 ? 2 : 1,
    reducedMotion: "reduce",
  });

  return page;
}

async function shot(page: Page, name: string, width: Width): Promise<void> {
  await finishTransitions(page);
  await page.evaluate(() => document.fonts.ready);
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );

  expect(overflow, "horizontal overflow in px").toBeLessThanOrEqual(0);
  mkdirSync(OUT, { recursive: true });
  await page.screenshot({
    path: path.join(OUT, `${name}-${width}.jpg`),
    type: "jpeg",
    quality: 82,
  });
}

async function saveVideo(page: Page, name: string, width: Width) {
  const video = page.video();

  await page.close();
  mkdirSync(OUT, { recursive: true });
  await video?.saveAs(path.join(OUT, `${name}-${width}.webm`));
}

for (const width of [390, 1440] as const) {
  test.describe(`endgame ${width}`, { tag: "@end-game" }, () => {
    test("the table, the menu and the confirm", async ({ browser }) => {
      test.setTimeout(120_000);
      const page = await open(browser, width);
      const room = await mockedRoom(page, tableViews.propose, {
        hold: "room:end",
      });

      await expect(page.locator("[data-stage-host] canvas")).toBeVisible(
        STAGE_TIMEOUT,
      );
      await shot(page, "table", width);
      await openMenu(page);
      await shot(page, "table-menu", width);
      await endRow(page).click();
      await expect(sheet(page)).toBeVisible();
      await shot(page, "confirm", width);
      await sheet(page).getByRole("button", { name: "End game" }).click();
      await expect(
        sheet(page).getByRole("button", { name: "Ending…" }),
      ).toBeVisible();
      await shot(page, "confirm-sending", width);
      room.answer({ code: "RATE_LIMITED", message: "Too fast." });
      await expect(sheet(page).getByRole("alert")).toBeVisible();
      await shot(page, "confirm-failed", width);
      await sheet(page).getByRole("button", { name: "End game" }).click();
      room.send(endedByHost);
      await expect(page.locator("[data-ended-early]")).toBeVisible();
      await shot(page, "lobby-host", width);
    });

    test("the menu for a guest", async ({ browser }) => {
      const page = await open(browser, width);

      await mockedRoom(page, asGuest(tableViews.propose));
      await openMenu(page);
      await menu(page).getByRole("switch", { name: "Sound" }).click();
      await shot(page, "guest-menu", width);
    });

    test("the menu on the role screen", async ({ browser }) => {
      const page = await open(browser, width);

      await mockedRoom(page, roleViews.merlin);
      await shot(page, "rolescreen", width);
      await openMenu(page);
      await shot(page, "rolescreen-menu", width);
    });

    test("the menu on the controller", async ({ browser }) => {
      const page = await open(browser, width);

      await mockedRoom(page, onScreen(tableViews.vote), { scene: false });
      await shot(page, "controller", width);
      await openMenu(page);
      await shot(page, "controller-menu", width);
    });

    test("the rules on the controller", async ({ browser }) => {
      const page = await open(browser, width);

      await mockedRoom(page, onScreen(tableViews.vote), { scene: false });
      await openMenu(page);
      await rulesRow(page).click();
      await expect(guide(page)).toBeVisible();
      await shot(page, "controller-rules", width);
    });

    test("the rules on the table", async ({ browser }) => {
      test.setTimeout(300_000);
      const { page } = await newPlayer(browser, {
        viewport: sizeOf(width),
        reducedMotion: "no-preference",
        recordVideo: {
          dir: test.info().outputPath("videos"),
          size: width === 390 ? sizeOf(width) : { width: 800, height: 500 },
        },
      });

      await mockedRoom(page, tableViews.propose);
      await onStage(page, "table");
      await holdFrames(page, READ_MS);
      await openMenu(page);
      await holdFrames(page, READ_MS);
      await rulesRow(page).click();
      await expect(guide(page)).toBeVisible();
      await shot(page, "table-rules", width);
      await page.mouse.move(width / 2, 450);
      await page.mouse.wheel(0, 500);
      await holdFrames(page, READ_MS);
      await guide(page).getByRole("button", { name: "Close" }).click();
      await expect(guide(page)).toHaveCount(0);
      await holdFrames(page, READ_MS);
      await saveVideo(page, "rules", width);
    });

    test("a guest's lobby after the early end", async ({ browser }) => {
      const page = await open(browser, width);
      const room = await mockedRoom(page, asGuest(tableViews.vote));

      room.send(endedForGuest);
      await expect(page.getByText("Wren ended the game")).toBeVisible();
      mkdirSync(OUT, { recursive: true });
      await page.screenshot({
        path: path.join(OUT, `lobby-guest-${width}.jpg`),
        type: "jpeg",
        quality: 82,
      });
      room.send(endedByLeaver);
      await expect(page.locator("[data-ended-early]")).toHaveText(
        "The last game was ended early.",
      );
      await expect(page.getByText("Wren ended the game")).toHaveCount(0);
      await shot(page, "lobby-host-left", width);
    });

    test("the big screen after an early end", async ({ browser }) => {
      test.setTimeout(300_000);
      const { code, screen, start, held } = await watchGameTable(
        browser,
        { viewport: sizeOf(width), reducedMotion: "reduce" },
        { ladyOfTheLake: false },
      );

      await start();
      const host = held[0];

      if (!host) {
        throw new Error("A host");
      }

      await sendRequest(host.page, code, "room:end", null);
      await expectStep(screen, "lobby");
      await expect(screen.getByTestId("watch-line").first()).toBeVisible();
      await shot(screen, "big-screen", width);
    });

    test("the whole flow, host and guest", async ({ browser }) => {
      test.setTimeout(300_000);
      const game = await startHeldGame(
        browser,
        ["Wren", "Ansel", "Bram", "Cora", "Dov"],
        {
          viewport: sizeOf(width),
          reducedMotion: "no-preference",
          recordVideo: {
            dir: test.info().outputPath("videos"),
            size: width === 390 ? sizeOf(width) : { width: 800, height: 500 },
          },
        },
      );
      const [wren, ansel] = game.players;

      if (!wren || !ansel) {
        throw new Error("A host and a guest");
      }

      await game.hostPage.close();
      await confirmAll(game.asTable());
      const [host, guest] = await Promise.all([
        openGamePage(wren, game.code),
        openGamePage(ansel, game.code),
      ]);

      for (const page of [host, guest]) {
        await expect(page.locator("[data-stage-host] canvas")).toBeVisible(
          STAGE_TIMEOUT,
        );
      }

      await holdFrames(host, READ_MS);
      await Promise.all([openMenu(host), openMenu(guest)]);
      await holdFrames(host, READ_MS);
      await guest.keyboard.press("Escape");
      await expect(menu(guest)).toHaveCount(0);
      await endRow(host).click();
      await expect(sheet(host)).toBeVisible();
      await holdFrames(host, READ_MS);
      await sheet(host).getByRole("button", { name: "Keep playing" }).click();
      await expect(sheet(host)).toHaveCount(0);
      await holdFrames(host, READ_MS);
      await openMenu(host);
      await endRow(host).click();
      await expect(sheet(host)).toBeVisible();
      await holdFrames(host, READ_MS);
      await sheet(host).getByRole("button", { name: "End game" }).click();
      await expect(host.locator("[data-ended-early]")).toBeVisible(
        STAGE_TIMEOUT,
      );
      await expect(guest.getByText("Wren ended the game")).toBeVisible();
      await expect(guest.getByText("Wren ended the game")).toHaveCount(
        0,
        STAGE_TIMEOUT,
      );
      await saveVideo(host, "flow-host", width);
      await saveVideo(guest, "flow-guest", width);
    });
  });
}
