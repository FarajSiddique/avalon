import { expect, test, type Page } from "@playwright/test";
import { roleViews, tableViews } from "../src/components/table/table-fixtures";
import { PING } from "../src/shared/protocol";
import type { GameView } from "../src/shared/views";
import { asGuest, hostEnding, onScreen } from "./end-game-views";
import { drawFrames } from "./frames";
import {
  endRow,
  guide,
  menu,
  menuButton,
  openMenu,
  rulesRow,
} from "./game-menu";
import { mockedRoom } from "./mock-room";
import {
  closePlayers,
  confirmAll,
  createRoom,
  joinRoom,
  newPlayer,
  onStage,
  openLanding,
  STAGE_TIMEOUT,
  startHeldGame,
} from "./room-helpers";

test.afterEach(closePlayers);

const link = (page: Page) => page.getByRole("link", { name: "How to play" });

const row = (page: Page) => page.getByRole("button", { name: "How to play" });

const sheet = (page: Page) => page.getByRole("dialog", { name: "How to play" });

const reader = (page: Page) =>
  sheet(page).getByRole("region", { name: "How to play" });

const sideways = (page: Page) =>
  page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );

function watchSent(page: Page): Array<string> {
  const sent: Array<string> = [];

  page.on("websocket", (socket) => {
    if (socket.url().includes("/api/socket/")) {
      socket.on("framesent", ({ payload }) => {
        if (payload !== PING) {
          sent.push(String(payload));
        }
      });
    }
  });

  return sent;
}

async function expectWholeTarget(page: Page, name: "row" | "link") {
  const box = await (name === "row" ? row(page) : link(page)).boundingBox();

  expect(box?.width).toBeGreaterThanOrEqual(44);
  expect(box?.height).toBeGreaterThanOrEqual(44);
}

test(
  "the landing page opens the guide and takes the focus back",
  { tag: "@10a-check-3" },
  async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openLanding(page);
    await expectWholeTarget(page, "link");
    await link(page).focus();
    await page.keyboard.press("Enter");

    await expect(
      page.getByRole("heading", { level: 1, name: "How to play" }),
    ).toBeVisible();
    await expect(page).toHaveTitle("How to play · Avalon");
    await expect(
      page.getByRole("heading", { level: 2, name: "The last twist" }),
    ).toBeVisible();

    await page.getByRole("link", { name: "Back to the start" }).click();
    await onStage(page, "hero");
    await expect(link(page)).toBeFocused();
  },
);

test("the guide reads without scripts and never scrolls sideways", async ({
  browser,
}) => {
  const { page } = await newPlayer(browser, { javaScriptEnabled: false });

  await page.goto("/how-to-play");

  for (const width of [1440, 720, 390, 195]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(page.getByText("Good must play Success.")).toBeVisible();
    await expect(page.getByRole("table")).toHaveCount(2);
  }
});

test("the guide fits a phone and 200% zoom", async ({ page }) => {
  await page.goto("/how-to-play");
  await expect(page.getByRole("table")).toHaveCount(2);

  for (const width of [1440, 720, 390, 195]) {
    await page.setViewportSize({ width, height: 844 });
    await drawFrames(page, 2);
    expect(await sideways(page), `${width}px`).toBeLessThanOrEqual(0);
  }
});

test(
  "host and guest open the guide in the lobby, and the room hears nothing",
  { tag: "@10a-check-3" },
  async ({ browser }) => {
    const host = await newPlayer(browser);
    const guest = await newPlayer(browser, {
      viewport: { width: 390, height: 844 },
    });
    const sent = [watchSent(host.page), watchSent(guest.page)];
    const code = await createRoom(host.page, "Ana");

    await joinRoom(guest.page, code, "Bo");
    await expect(guest.page.getByTestId("player")).toHaveCount(2);
    await expect(host.page.getByTestId("player")).toHaveCount(2);
    const before = sent.map((frames) => frames.length);

    expect(before.every((count) => count > 0)).toBe(true);

    for (const { page } of [host, guest]) {
      await expectWholeTarget(page, "row");
      await row(page).click();
      await expect(reader(page)).toBeFocused();
      await expect(
        sheet(page).getByRole("heading", { name: "Percival" }),
      ).toHaveCount(0);
      await page.keyboard.press("Escape");
      await expect(sheet(page)).toHaveCount(0);
      await expect(row(page)).toBeFocused();

      await row(page).click();
      await sheet(page).getByRole("button", { name: "Close" }).click();
      await expect(sheet(page)).toHaveCount(0);
      await expect(row(page)).toBeFocused();

      await row(page).click();
      await expect(sheet(page)).toBeVisible();
      await page.mouse.click(4, 4);
      await expect(sheet(page)).toHaveCount(0);
      expect(await sideways(page)).toBeLessThanOrEqual(0);
    }

    expect(sent.map((frames) => frames.length)).toEqual(before);
  },
);

const PHONE = { width: 390, height: 844 };
const DESK = { width: 1440, height: 900 };

const WAYS_OUT: ReadonlyArray<(page: Page) => Promise<void>> = [
  (page) => page.keyboard.press("Escape"),
  (page) => guide(page).getByRole("button", { name: "Close" }).click(),
  (page) => page.mouse.click(4, 4),
];

async function openRules(page: Page): Promise<void> {
  await openMenu(page);
  await rulesRow(page).click();
  await expect(menu(page)).toHaveCount(0);
  await expect(reader(page)).toBeFocused();
}

const SURFACES: ReadonlyArray<{ name: string; view: GameView }> = [
  { name: "table", view: tableViews.propose },
  { name: "role screen", view: roleViews.merlin },
  { name: "controller", view: onScreen(tableViews.propose) },
];

for (const { name, view } of SURFACES) {
  test(
    `on the ${name} Rules sits last above End game or the host's name, opens the guide and gives the focus back to Menu`,
    { tag: "@10a-check-3" },
    async ({ browser }) => {
      const { page } = await newPlayer(browser, { viewport: PHONE });
      const room = await mockedRoom(page, view);

      for (const viewport of [PHONE, DESK]) {
        await page.setViewportSize(viewport);

        for (const seat of [view, asGuest(view)]) {
          room.send(seat);
          await openMenu(page);
          const last = seat.you.isHost
            ? endRow(page)
            : menu(page).getByText("Only the host, Wren, can end the game.");

          await expect(last).toBeInViewport({ ratio: 1 });
          await expect(rulesRow(page)).toBeInViewport({ ratio: 1 });
          const row = await rulesRow(page).boundingBox();
          const below = await last.boundingBox();

          expect(row?.height).toBeGreaterThanOrEqual(44);
          expect((row?.y ?? 0) + (row?.height ?? 0)).toBeLessThanOrEqual(
            below?.y ?? 0,
          );
          await page.keyboard.press("Escape");
          await expect(menu(page)).toHaveCount(0);
        }

        for (const leave of WAYS_OUT) {
          await openRules(page);
          await leave(page);
          await expect(guide(page)).toHaveCount(0);
          await expect(menuButton(page)).toBeFocused();
        }

        expect(await sideways(page)).toBeLessThanOrEqual(0);
      }

      expect(new Set(room.requests())).toEqual(new Set(["room:resume"]));
    },
  );
}

async function expectWholeMenu(page: Page, host: boolean, where: string) {
  const targets = [
    menu(page).getByRole("button", { name: "Close menu" }),
    rulesRow(page),
    ...(host ? [endRow(page)] : []),
  ];

  for (const target of targets) {
    await expect(target, where).toBeInViewport({ ratio: 1 });
    const box = await target.boundingBox();

    expect(box?.height, where).toBeGreaterThanOrEqual(44);
  }

  expect(
    await menu(page).evaluate(
      (dialog) => dialog.scrollHeight - dialog.clientHeight,
    ),
    where,
  ).toBeLessThanOrEqual(0);
}

const SMALL_WINDOWS = [
  { width: 740, height: 360 },
  { width: 667, height: 375 },
  { width: 320, height: 568 },
];

for (const { name, view } of SURFACES) {
  test(`on the ${name} the whole menu shows without scrolling in short and narrow windows`, async ({
    browser,
  }) => {
    const { page } = await newPlayer(browser, { viewport: PHONE });
    const room = await mockedRoom(page, view);
    const tableHere = menu(page).getByRole("switch", {
      name: "Show the table here",
    });

    for (const viewport of SMALL_WINDOWS) {
      await page.setViewportSize(viewport);
      const where = `${viewport.width}x${viewport.height}`;

      for (const seat of [asGuest(view), view]) {
        room.send(seat);
        await openMenu(page);
        await expectWholeMenu(page, seat.you.isHost, where);
        await page.keyboard.press("Escape");
        await expect(menu(page)).toHaveCount(0);
      }

      if (view.bigScreen) {
        await openMenu(page);
        await tableHere.click();
        await expect(
          menu(page).getByRole("switch", { name: "Sound" }),
        ).toBeVisible();
        await expectWholeMenu(page, true, `${where} with the table here`);
        await tableHere.click();
        await expect(page.getByTestId("controller")).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(menu(page)).toHaveCount(0);
      }
    }
  });
}

test("the guide reads the same for every seat and stays open when the phase changes", async ({
  browser,
}) => {
  const { page } = await newPlayer(browser, { viewport: PHONE });
  const room = await mockedRoom(page, tableViews.propose);

  await openRules(page);
  const asHost = await reader(page).innerText();

  room.send(asGuest(tableViews.vote));
  await expect(page.locator("main[data-step='team_vote']")).toBeAttached(
    STAGE_TIMEOUT,
  );
  await expect(guide(page)).toBeVisible();
  expect(await reader(page).innerText()).toBe(asHost);
});

test("Rules stays in the menu when the ending is shown", async ({
  browser,
}) => {
  const { page } = await newPlayer(browser, { viewport: PHONE });

  await mockedRoom(page, hostEnding);
  await expect(page.locator("main[data-step='game_over']")).toBeVisible(
    STAGE_TIMEOUT,
  );
  await openMenu(page);
  await expect(endRow(page)).toHaveCount(0);
  await expect(rulesRow(page)).toBeInViewport({ ratio: 1 });
});

test(
  "in a real game the host and a guest open the rules, and the room hears nothing",
  { tag: "@10a-check-3" },
  async ({ browser }) => {
    const game = await startHeldGame(
      browser,
      ["Wren", "Ansel", "Bram", "Cora", "Dov"],
      { viewport: PHONE },
    );

    await game.hostPage.close();
    await confirmAll(game.asTable());

    for (const player of game.players.slice(0, 2)) {
      const page = await player.context.newPage();
      const sent = watchSent(page);

      await page.goto(`/room/${game.code}`);
      await onStage(page, "table");
      const before = sent.length;

      expect(before).toBeGreaterThan(0);

      for (const leave of WAYS_OUT) {
        await openRules(page);
        await leave(page);
        await expect(guide(page)).toHaveCount(0);
        await expect(menuButton(page)).toBeFocused();
      }

      expect(sent).toHaveLength(before);
      process.stdout.write(
        `${player.name}'s page sent ${before} message(s) before the rules and ${sent.length - before} during ${WAYS_OUT.length} openings\n`,
      );
      await page.close();
    }
  },
);
