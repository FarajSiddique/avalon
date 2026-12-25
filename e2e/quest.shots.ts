import { expect, test, type Locator, type Page } from "@playwright/test";
import { capturer, VIEWPORTS } from "./game-capture";
import { RESULT_TIMELINE } from "../src/components/table/timelines";
import { continueFromAll, questTable, round, type Phone } from "./quest-table";
import {
  closePlayers,
  holdClock,
  holdSeat,
  newPlayer,
  onStage,
  releaseClock,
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

function hand(phone: Phone): Locator {
  return round(phone.scene).locator("[data-hand]");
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
      const options = {
        viewport,
        deviceScaleFactor: viewport.width < 600 ? 2 : 1,
        reducedMotion: "reduce" as const,
      };
      const goodHand = () => hand(good);
      const evilHand = () => hand(evil);
      const phones = [good, evil];

      const watch = () =>
        good.scene.emulateMedia({ reducedMotion: "no-preference" });

      const holdPhones = () =>
        Promise.all(phones.map((phone) => holdClock(phone.scene)));

      const unclocked = async (phone: Phone) => {
        const { page } = await newPlayer(browser, {
          ...options,
          storageState: await phone.context.storageState(),
        });

        await releaseClock(phone.scene);
        await phone.scene.close();
        await page.goto(`/room/${code}`);
        await onStage(page, "table");
        phone.scene = page;
      };

      const reveal = async (outcome: string, name: string) => {
        for (const { scene } of phones) {
          await expect(scene.locator("[data-quest-reveal]")).toBeVisible(
            STAGE_TIMEOUT,
          );
          await scene.clock.fastForward(RESULT_TIMELINE.end);
          await revealed(scene, outcome);
        }

        await full(good.scene, name);
        await still(evil.scene, name);

        for (const phone of phones) {
          await unclocked(phone);
        }
      };

      await confirmAll();

      await voteOn([good, good2], "approve");
      await expect(goodHand()).toHaveAttribute("data-hand", "closed");
      await both(good.scene, "19-quest-hand-closed");

      await goodHand().getByRole("button", { name: "Show my cards" }).click();
      await expect(goodHand()).toHaveAttribute("data-hand", "open");
      await both(good.scene, "20-quest-hand-good-role");

      await goodHand()
        .getByRole("button", { name: "Success", exact: true })
        .click();
      await expect(goodHand()).toHaveAttribute("data-hand", "played");
      await both(good.scene, "21-quest-played");

      await good2.held.close();
      await expect(round(evil.scene).locator("[data-waiting]")).toContainText(
        `${good2.name} (away)`,
      );
      await both(evil.scene, "22-quest-off-team-away");

      good2.held = (await holdSeat(good2.context, code)).page;
      await watch();
      await holdPhones();
      await act(good2, { type: "play_card", card: "success" });
      await reveal("success", "23-quest-reveal-success");

      await voteOn([good, evil, good2], "approve");
      await evilHand().getByRole("button", { name: "Show my cards" }).click();
      await expect(evilHand()).toHaveAttribute("data-hand", "open");
      await both(evil.scene, "24-quest-hand-evil-role");

      await evilHand()
        .getByRole("button", { name: "Fail", exact: true })
        .click();
      await expect(evilHand()).toHaveAttribute("data-hand", "played");
      await act(good, { type: "play_card", card: "success" });
      await watch();
      await holdPhones();
      await act(good2, { type: "play_card", card: "success" });
      await reveal("fail", "25-quest-reveal-fail");

      await voteOn([good, good2], "approve");
      await act(good, { type: "play_card", card: "success" });
      await act(good2, { type: "play_card", card: "success" });
      await continueFromAll(
        phones.map((phone) => phone.scene),
        "[data-quest-reveal]",
      );
      const quests = good.scene.locator('[data-section="quests"]');
      const summary = quests.locator("button.sl-disclosure__summary");

      if ((await summary.getAttribute("aria-expanded")) !== "true") {
        await summary.click();
      }

      await expect(quests.locator(".sl-moon[data-status='fail']")).toHaveCount(
        1,
      );
      await both(good.scene, "26-quest-track-three");

      await voteOn([good, good2, good3], "approve");
      await watch();
      await holdPhones();

      for (const seat of [good, good2, good3]) {
        await act(seat, { type: "play_card", card: "success" });
      }

      await reveal("success", "27-quest-final-reveal");
      await expect(
        good.scene.locator("main[data-step='assassination']"),
      ).toBeVisible(STAGE_TIMEOUT);
    });
  });
}
