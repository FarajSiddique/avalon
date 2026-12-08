import { expect, test, type Page } from "@playwright/test";
import { capturer, SOFTWARE_WEBGL, VIEWPORTS } from "./game-capture";
import { continueFrom, questTable, round } from "./quest-table";
import { closePlayers, holdSeat, STAGE_TIMEOUT } from "./room-helpers";

/**
 * Phase 3c screens: the quest hand, played, off the team, the quest
 * reveals, the track after three results and the holding panel (see
 * e2e/game-capture.ts).
 */

test.use(SOFTWARE_WEBGL);

test.afterEach(closePlayers);

// One game at a time in this file: more pages drawing the scene in
// software starve the runner (see e2e/game-capture.ts).
test.describe.configure({ mode: "serial" });

/** This phone's quest reveal has played to its end. */
async function revealed(page: Page, outcome: string): Promise<void> {
  const card = page.locator("[data-quest-reveal]");

  await expect(card).toHaveAttribute(
    "data-quest-reveal",
    outcome,
    STAGE_TIMEOUT,
  );
  // About three seconds of reveal: a busy runner can take longer to end it.
  await expect(card).toHaveAttribute("data-motion", "still", STAGE_TIMEOUT);
}

// Phase 3c: the quest hand, played, off the team, the quest reveals, the
// track after three results and the holding panel. Two phones draw the
// scene (one Good, one Evil); the other seats hold on plain pages. One run
// per width takes both captures of each screen: a still screen is the same
// either way (a page holds still between captures), and each reveal plays
// on both phones at once, in full motion on one and reduced on the other.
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

      /** The Good phone plays the next reveal in full motion. */
      const watch = () =>
        goodPage.emulateMedia({ reducedMotion: "no-preference" });

      /** Each phone's capture of the reveal, once it has played. */
      const reveal = async (outcome: string, name: string) => {
        await revealed(goodPage, outcome);
        await revealed(evilPage, outcome);
        await full(goodPage, name);
        await still(evilPage, name);
      };

      await confirmAll();

      // Quest 1: two Good players.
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

      // Off the team, with the other team member's phone asleep.
      await good2.held.close();
      await expect(round(evilPage).locator("[data-waiting]")).toContainText(
        `${good2.name} (away)`,
      );
      await both(evilPage, "22-quest-off-team-away");

      good2.held = (await holdSeat(good2.context, code)).page;
      await watch();
      await act(good2, { type: "play_card", card: "success" });
      await reveal("success", "23-quest-reveal-success");
      await continueFrom(goodPage, "[data-quest-reveal]");
      await continueFrom(evilPage, "[data-quest-reveal]");

      // Quest 2: the Evil player plays Fail.
      await voteOn([good, evil, good2], "approve");
      await evilHand.getByRole("button", { name: "Show my cards" }).click();
      await expect(evilHand).toHaveAttribute("data-hand", "open");
      await both(evilPage, "24-quest-hand-evil-role");

      await evilHand.getByRole("button", { name: "Fail", exact: true }).click();
      await expect(evilHand).toHaveAttribute("data-hand", "played");
      await act(good, { type: "play_card", card: "success" });
      await watch();
      await act(good2, { type: "play_card", card: "success" });
      await reveal("fail", "25-quest-reveal-fail");
      await continueFrom(goodPage, "[data-quest-reveal]");
      await continueFrom(evilPage, "[data-quest-reveal]");

      // Quest 3: three results, Good 2 to 1.
      await voteOn([good, good2], "approve");
      await act(good, { type: "play_card", card: "success" });
      await act(good2, { type: "play_card", card: "success" });
      await continueFrom(goodPage, "[data-quest-reveal]");
      await continueFrom(evilPage, "[data-quest-reveal]");
      const quests = goodPage.locator('[data-section="quests"]');
      const summary = quests.locator("button.sl-disclosure__summary");

      if ((await summary.getAttribute("aria-expanded")) !== "true") {
        await summary.click();
      }

      await expect(quests.locator(".sl-moon[data-status='fail']")).toHaveCount(
        1,
      );
      await both(goodPage, "26-quest-track-three");

      // Quest 4: Good's third. The reveal plays, then the holding panel.
      await voteOn([good, good2, good3], "approve");
      await watch();

      for (const seat of [good, good2, good3]) {
        await act(seat, { type: "play_card", card: "success" });
      }

      await reveal("success", "27-quest-final-reveal");
      await continueFrom(goodPage, "[data-quest-reveal]");
      await expect(goodPage.locator("main[data-holding]")).toContainText(
        "This part of the game",
      );
      await both(goodPage, "28-quest-holding-panel");
    });
  });
}
