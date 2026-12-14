import { expect, test } from "@playwright/test";
import { capturer, VIEWPORTS } from "./game-capture";
import { closePlayers, newPlayer, onStage } from "./room-helpers";
import { settledCounts, statsTable } from "./scene-stats";

test.afterEach(closePlayers);

for (const viewport of VIEWPORTS) {
  test.describe(`scene stats ${viewport.width}`, { tag: "@stats" }, () => {
    const options = {
      viewport,
      deviceScaleFactor: viewport.width < 600 ? 2 : 1,
    };

    test("the readout on the landing page and the table", async ({
      browser,
    }) => {
      test.setTimeout(300_000);
      const capture = capturer(viewport.width, true);
      const { page } = await newPlayer(browser, {
        ...options,
        reducedMotion: "reduce",
      });

      await page.goto("/?stats=1");
      await onStage(page, "hero");
      await expect(page.locator("[data-stats-overlay]")).toContainText("Draws");
      await capture(page, "stats-landing");
      await page.close();

      const table = await statsTable(browser, 5, [viewport], options);
      const [scene] = table.pages;

      if (!scene) {
        throw new Error("No scene page");
      }

      await table.confirmAll();
      await settledCounts(scene);
      await capture(scene, "stats-team-building");
    });
  });
}
