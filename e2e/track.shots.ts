import { renameSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { capturer, VIEWPORTS } from "./game-capture";
import { continueFrom, questTable, round } from "./quest-table";
import { closePlayers, STAGE_TIMEOUT } from "./room-helpers";

test.afterEach(closePlayers);

async function revealed(page: Page, outcome: string): Promise<void> {
  const card = page.locator("[data-quest-reveal]");

  await expect(card).toHaveAttribute(
    "data-quest-reveal",
    outcome,
    STAGE_TIMEOUT,
  );
  await expect(card.locator("[data-outcome]")).toBeVisible(STAGE_TIMEOUT);
  await expect(card).toHaveAttribute("data-motion", "still", STAGE_TIMEOUT);
}

for (const viewport of VIEWPORTS) {
  test.describe(`track ${viewport.width}`, { tag: "@3c-quest" }, () => {
    test("3c the quest track on the table", async ({ browser }) => {
      test.setTimeout(420_000);

      const capture = capturer(viewport.width, false);
      const { good, good2, evil, act, voteOn, confirmAll } = await questTable(
        browser,
        {
          viewport,
          deviceScaleFactor: viewport.width < 600 ? 2 : 1,
          recordVideo: { dir: test.info().outputPath("raw"), size: viewport },
        },
      );
      const page = good.scene;

      const full = async (shot: Page, name: string) => {
        await capture(shot, name);
        await shot.emulateMedia({ reducedMotion: "no-preference" });
      };

      const goodHand = round(page).locator("[data-hand]");
      const evilHand = round(evil.scene).locator("[data-hand]");

      const settle = async (outcome: string, name: string) => {
        await revealed(page, outcome);
        await full(page, name);
        await continueFrom(page, "[data-quest-reveal]");
        await continueFrom(evil.scene, "[data-quest-reveal]");
      };

      await confirmAll();
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await voteOn([good, good2], "approve");
      await goodHand.getByRole("button", { name: "Show my cards" }).click();
      await goodHand
        .getByRole("button", { name: "Success", exact: true })
        .click();
      await act(good2, { type: "play_card", card: "success" });
      await settle("success", "28-track-success");

      await voteOn([good, evil, good2], "reject", { keepOpen: [good] });
      await expect(page.locator("[data-vote-reveal]")).toHaveAttribute(
        "data-motion",
        "still",
        STAGE_TIMEOUT,
      );
      await full(page, "29-track-rejected");
      await continueFrom(page, "[data-vote-reveal]");

      await voteOn([good, evil, good2], "approve");
      await evilHand.getByRole("button", { name: "Show my cards" }).click();
      await evilHand.getByRole("button", { name: "Fail", exact: true }).click();
      await act(good, { type: "play_card", card: "success" });
      await act(good2, { type: "play_card", card: "success" });
      await settle("fail", "30-track-fail");

      const video = page.video();

      await page.close();

      if (video) {
        renameSync(await video.path(), test.info().outputPath("video.webm"));
      }
    });
  });
}
