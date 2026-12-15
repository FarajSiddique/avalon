import { expect, test, type Locator, type Page } from "@playwright/test";
import { roleViews, tableViews } from "../src/components/table/table-fixtures";
import { mockedRoom } from "./mock-room";
import { closePlayers, newPlayer, STAGE_TIMEOUT } from "./room-helpers";

test.afterEach(closePlayers);

async function hold(page: Page, target: Locator): Promise<void> {
  const box = await target.boundingBox();

  if (!box) {
    throw new Error("Nothing to hold");
  }

  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
}

function heard(page: Page): Promise<Array<string>> {
  return page
    .locator("html")
    .getAttribute("data-cue-log")
    .then((log) => (log ? log.split(",") : []));
}

for (const [variant, stars] of [
  ["merlin", "constellation-merlin"],
  ["assassin", "constellation-evil"],
] as const) {
  test(`holding the role card as ${variant} plays ${stars}`, async ({
    browser,
  }) => {
    const { page } = await newPlayer(browser, {
      viewport: { width: 390, height: 844 },
    });

    await mockedRoom(page, roleViews[variant]);
    const card = page.getByRole("region", { name: "Your role card" });

    await expect(card).toBeVisible(STAGE_TIMEOUT);
    await hold(page, card.getByRole("button").first());
    await expect.poll(() => heard(page)).toContain(stars);
    await page.mouse.up();

    expect(await heard(page)).not.toContain("constellation");
  });
}

test("a peek during the game plays the Star harp for every role", async ({
  browser,
}) => {
  const { page } = await newPlayer(browser, {
    viewport: { width: 390, height: 844 },
  });

  await mockedRoom(page, tableViews.propose);
  const peek = page.locator("button[data-role-peek]");

  await expect(peek).toBeVisible(STAGE_TIMEOUT);
  await hold(page, peek);
  await expect.poll(() => heard(page)).toContain("constellation");
  await page.mouse.up();

  expect(await heard(page)).not.toContain("constellation-merlin");
});
