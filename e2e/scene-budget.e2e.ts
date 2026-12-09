import { expect, test } from "@playwright/test";
import { closePlayers, newPlayer, openLanding } from "./room-helpers";
import config from "../playwright.config";
import { sceneBudget, scenePageCount } from "./scene-budget";

test.afterEach(closePlayers);

test("a test that opens more scene pages than the budget fails and says why", async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const pages = [];

  for (let i = 0; i < sceneBudget("e2e"); i += 1) {
    const { page } = await newPlayer(browser);

    await openLanding(page);
    pages.push(page);
  }

  const { page: extra } = await newPlayer(browser);

  await expect(openLanding(extra)).rejects.toThrow(
    `${sceneBudget("e2e") + 1} pages draw the 3D scene at once`,
  );

  await pages[0]?.close();
  expect(await scenePageCount(extra)).toBe(sceneBudget("e2e"));
});

test("every Playwright project has its own scene page budget", () => {
  const budgets = (config.projects ?? []).map((project) => [
    project.name,
    sceneBudget(project.name ?? ""),
  ]);

  expect(budgets).toEqual([
    ["e2e", 5],
    ["screenshots", 3],
  ]);
});
