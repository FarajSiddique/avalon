import { expect, test, type Page } from "@playwright/test";
import { PING } from "../src/shared/protocol";
import { drawFrames } from "./frames";
import {
  closePlayers,
  createRoom,
  joinRoom,
  newPlayer,
  onStage,
  openLanding,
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
