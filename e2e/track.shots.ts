import { renameSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { capturer, VIEWPORTS } from "./game-capture";
import {
  REVEAL_TIMELINE,
  RESULT_TIMELINE,
} from "../src/components/table/timelines";
import { questTable, round } from "./quest-table";
import { closePlayers, holdClock, STAGE_TIMEOUT } from "./room-helpers";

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

      const shown = async (card: string, at: number) => {
        await expect(page.locator(card)).toBeVisible(STAGE_TIMEOUT);
        await page.clock.fastForward(at);
      };

      const released = async (card: string) => {
        await page.clock.resume();
        await expect(page.locator(card)).toHaveCount(0, STAGE_TIMEOUT);
        await expect(evil.scene.locator(card)).toHaveCount(0, STAGE_TIMEOUT);
      };

      const settle = async (outcome: string, name: string) => {
        await shown("[data-quest-reveal]", RESULT_TIMELINE.end);
        await revealed(page, outcome);
        await full(page, name);
        await released("[data-quest-reveal]");
      };

      await confirmAll();
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await voteOn([good, good2], "approve");
      await goodHand.getByRole("button", { name: "Show my cards" }).click();
      await goodHand
        .getByRole("button", { name: "Success", exact: true })
        .click();
      await holdClock(page);
      await act(good2, { type: "play_card", card: "success" });
      await settle("success", "28-track-success");

      await holdClock(page);
      await voteOn([good, evil, good2], "reject", { keepOpen: [good] });
      await shown("[data-vote-reveal]", REVEAL_TIMELINE.end);
      await expect(page.locator("[data-vote-reveal]")).toHaveAttribute(
        "data-motion",
        "still",
        STAGE_TIMEOUT,
      );
      await full(page, "29-track-rejected");
      await released("[data-vote-reveal]");

      await voteOn([good, evil, good2], "approve");
      await evilHand.getByRole("button", { name: "Show my cards" }).click();
      await evilHand.getByRole("button", { name: "Fail", exact: true }).click();
      await act(good, { type: "play_card", card: "success" });
      await holdClock(page);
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
