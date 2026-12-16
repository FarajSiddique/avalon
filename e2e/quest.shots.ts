import { expect, test, type Page } from "@playwright/test";
import { capturer, VIEWPORTS } from "./game-capture";
import { RESULT_TIMELINE } from "../src/components/table/timelines";
import { continueFromAll, questTable, round } from "./quest-table";
import {
  closePlayers,
  holdClock,
  holdSeat,
  STAGE_TIMEOUT,
} from "./room-helpers";

test.afterEach(closePlayers);

test.describe.configure({ mode: "serial" });

async function revealed(page: Page, outcome: string): Promise<void> {
  const card = page.locator("[data-quest-reveal]");

  await expect(card).toHaveAttribute(
    "data-quest-reveal",
    outcome,
    STAGE_TIMEOUT,
  );
  await expect(card).toHaveAttribute("data-motion", "still", STAGE_TIMEOUT);
}

for (const viewport of VIEWPORTS) {
  test.describe(`quest ${viewport.width}`, { tag: "@3c-quest" }, () => {
    test("3c", async ({ browser }) => {
      test.setTimeout(420_000);

      const full = capturer(viewport.width, false);
      const still = capturer(viewport.width, true);

      const both = async (page: Page, name: string) => {
        await still(page, name);
        await full(page, name);
      };

      const { code, good, good2, good3, evil, act, voteOn, confirmAll } =
        await questTable(browser, {
          viewport,
          deviceScaleFactor: viewport.width < 600 ? 2 : 1,
        });
      const goodPage = good.scene;
      const evilPage = evil.scene;
      const goodHand = round(goodPage).locator("[data-hand]");
      const evilHand = round(evilPage).locator("[data-hand]");

      const watch = () =>
        goodPage.emulateMedia({ reducedMotion: "no-preference" });

      const phones = [goodPage, evilPage];

      const holdPhones = () => Promise.all(phones.map(holdClock));

      const reveal = async (outcome: string, name: string) => {
        for (const page of phones) {
          await expect(page.locator("[data-quest-reveal]")).toBeVisible(
            STAGE_TIMEOUT,
          );
          await page.clock.fastForward(RESULT_TIMELINE.end);
          await revealed(page, outcome);
        }

        await full(goodPage, name);
        await still(evilPage, name);
        await Promise.all(
          phones.map(async (page) => {
            await page.clock.resume();
            await expect(page.locator("[data-quest-reveal]")).toHaveCount(
              0,
              STAGE_TIMEOUT,
            );
          }),
        );
      };

      await confirmAll();

      await voteOn([good, good2], "approve");
      await expect(goodHand).toHaveAttribute("data-hand", "closed");
      await both(goodPage, "19-quest-hand-closed");

      await goodHand.getByRole("button", { name: "Show my cards" }).click();
      await expect(goodHand).toHaveAttribute("data-hand", "open");
      await both(goodPage, "20-quest-hand-good-role");

      await goodHand
        .getByRole("button", { name: "Success", exact: true })
        .click();
      await expect(goodHand).toHaveAttribute("data-hand", "played");
      await both(goodPage, "21-quest-played");

      await good2.held.close();
      await expect(round(evilPage).locator("[data-waiting]")).toContainText(
        `${good2.name} (away)`,
      );
      await both(evilPage, "22-quest-off-team-away");

      good2.held = (await holdSeat(good2.context, code)).page;
      await watch();
      await holdPhones();
      await act(good2, { type: "play_card", card: "success" });
      await reveal("success", "23-quest-reveal-success");

      await voteOn([good, evil, good2], "approve");
      await evilHand.getByRole("button", { name: "Show my cards" }).click();
      await expect(evilHand).toHaveAttribute("data-hand", "open");
      await both(evilPage, "24-quest-hand-evil-role");

      await evilHand.getByRole("button", { name: "Fail", exact: true }).click();
      await expect(evilHand).toHaveAttribute("data-hand", "played");
      await act(good, { type: "play_card", card: "success" });
      await watch();
      await holdPhones();
      await act(good2, { type: "play_card", card: "success" });
      await reveal("fail", "25-quest-reveal-fail");

      await voteOn([good, good2], "approve");
      await act(good, { type: "play_card", card: "success" });
      await act(good2, { type: "play_card", card: "success" });
      await continueFromAll(phones, "[data-quest-reveal]");
      const quests = goodPage.locator('[data-section="quests"]');
      const summary = quests.locator("button.sl-disclosure__summary");

      if ((await summary.getAttribute("aria-expanded")) !== "true") {
        await summary.click();
      }

      await expect(quests.locator(".sl-moon[data-status='fail']")).toHaveCount(
        1,
      );
      await both(goodPage, "26-quest-track-three");

      await voteOn([good, good2, good3], "approve");
      await watch();
      await holdPhones();

      for (const seat of [good, good2, good3]) {
        await act(seat, { type: "play_card", card: "success" });
      }

      await reveal("success", "27-quest-final-reveal");
      await expect(
        goodPage.locator("main[data-step='assassination']"),
      ).toBeVisible(STAGE_TIMEOUT);
    });
  });
}
