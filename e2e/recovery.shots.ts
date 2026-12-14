import { expect, test } from "@playwright/test";
import { capturer, VIEWPORTS } from "./game-capture";
import { loseContext, STALL_MS } from "./lose-context";
import { startEnding } from "./mock-room";
import { closePlayers, newPlayer, STAGE_TIMEOUT } from "./room-helpers";

test.afterEach(closePlayers);

for (const viewport of VIEWPORTS) {
  test.describe(
    `graphics reset ${viewport.width}`,
    { tag: "@8-recovery" },
    () => {
      test("the recovering notice and the reload-table fallback mid-ending", async ({
        browser,
      }) => {
        test.setTimeout(180_000);
        const capture = capturer(viewport.width, false);
        const { page } = await newPlayer(browser, {
          viewport,
          deviceScaleFactor: viewport.width < 600 ? 2 : 1,
          reducedMotion: "no-preference",
        });

        await startEnding(page, "hit", true);
        await page.clock.fastForward(1000);
        await loseContext(page);
        await expect(page.locator("[data-stage-recovery='lost']")).toBeVisible(
          STAGE_TIMEOUT,
        );
        await capture(page, "recovery-lost");

        await page.clock.fastForward(STALL_MS);
        await expect(
          page.getByRole("button", { name: "Reload table" }),
        ).toBeVisible();
        await capture(page, "recovery-stalled");
      });
    },
  );
}
