import { expect, test } from "@playwright/test";
import { closePlayers, newPlayer, openLanding } from "./room-helpers";
import { SCENE_PAGE_BUDGET, scenePageCount } from "./scene-budget";

test.afterEach(closePlayers);

test("a test that opens more scene pages than the budget fails and says why", async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const pages = [];

  for (let i = 0; i < SCENE_PAGE_BUDGET.e2e; i += 1) {
    const { page } = await newPlayer(browser);

    await openLanding(page);
    pages.push(page);
  }

  const { page: extra } = await newPlayer(browser);

  await expect(openLanding(extra)).rejects.toThrow(
    `${SCENE_PAGE_BUDGET.e2e + 1} pages draw the 3D scene at once`,
  );

  await pages[0]?.close();
  expect(await scenePageCount(extra)).toBe(SCENE_PAGE_BUDGET.e2e);
});
