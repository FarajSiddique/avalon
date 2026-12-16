import { expect, test } from "@playwright/test";
import { questTable, round } from "./quest-table";
import { closePlayers, STAGE_TIMEOUT } from "./room-helpers";

test.afterEach(closePlayers);

const OUT = process.env.EVIDENCE_DIR ?? "test-results/evidence";

for (const width of [390, 1440]) {
  for (const motion of ["full", "reduced"] as const) {
    test(`reveals close themselves ${width} ${motion}`, async ({ browser }) => {
      test.setTimeout(300_000);
      const viewport =
        width < 600
          ? { width: 390, height: 844 }
          : { width: 1440, height: 900 };
      const t = await questTable(browser, {
        viewport,
        deviceScaleFactor: 1,
        recordVideo: { dir: `${OUT}/raw`, size: viewport },
      });
      const page = t.good.scene;
      const tag = `${width}-${motion}`;
      const noContinue = round(page).getByRole("button", {
        name: "Continue",
        exact: true,
      });

      await page.emulateMedia({
        reducedMotion: motion === "full" ? "no-preference" : "reduce",
      });
      await t.confirmAll();

      const watchReveal = async (card: string, name: string) => {
        const reveal = page.locator(card);

        await expect(reveal).toBeVisible(STAGE_TIMEOUT);
        await expect(noContinue).toHaveCount(0);
        await expect(page.getByRole("button", { name: "Skip" })).toBeVisible();
        await page.waitForTimeout(motion === "full" ? 2600 : 300);
        await page.screenshot({ path: `${OUT}/${name}-${tag}.png` });
        await expect(reveal).toHaveCount(0, STAGE_TIMEOUT);
      };

      await page.waitForTimeout(1500);
      const approved = watchReveal("[data-vote-reveal]", "vote-approved");

      await t.voteOn([t.good, t.good2], "approve");
      await approved;

      const quest = watchReveal("[data-quest-reveal]", "quest-result");

      await t.act(t.good, { type: "play_card", card: "success" });
      await t.act(t.good2, { type: "play_card", card: "success" });
      await quest;
      await expect(page.locator("main[data-step='team_building']")).toBeVisible(
        STAGE_TIMEOUT,
      );
      await page.waitForTimeout(1500);

      const video = page.video();

      await page.context().close();
      await video?.saveAs(`${OUT}/reveals-${tag}.webm`);
    });
  }
}
