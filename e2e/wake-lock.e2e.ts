import { expect, test, type Page } from "@playwright/test";
import { closePlayers, startGame } from "./room-helpers";

test.describe.configure({ lock: "vote-timing" });

test.afterEach(closePlayers);

const NAMES = ["Wren", "Ansel", "Bram", "Cora", "Dov"];

async function stubWakeLock(page: Page): Promise<void> {
  await page.evaluate(() => {
    const root = document.documentElement;

    root.dataset.wakeRequests = "0";
    Object.defineProperty(navigator, "wakeLock", {
      configurable: true,
      value: {
        request: async () => {
          root.dataset.wakeRequests = String(
            Number(root.dataset.wakeRequests) + 1,
          );

          return { released: false, release: async () => {} };
        },
      },
    });
  });
}

test("a phone asks for a screen wake lock once its game starts", async ({
  browser,
}) => {
  const table = await startGame(
    browser,
    NAMES,
    undefined,
    undefined,
    stubWakeLock,
  );
  const [host] = table.players;

  if (!host) {
    throw new Error("No host");
  }

  await expect(host.page.locator("html")).toHaveAttribute(
    "data-wake-requests",
    "1",
  );
});
