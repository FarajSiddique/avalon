import { expect, test, type Locator, type Page } from "@playwright/test";
import { MAX_REJECTIONS } from "../src/shared/constants";
import { capturer, NAMES, SOFTWARE_WEBGL, VIEWPORTS } from "./game-capture";
import {
  closePlayers,
  confirmAll,
  holdSeat,
  onStage,
  rejectFiveTeams,
  STAGE_TIMEOUT,
  startGame,
} from "./room-helpers";

/**
 * Phase 3a screens: the role card, the table shell and the holding panel
 * (see e2e/game-capture.ts).
 */

test.use(SOFTWARE_WEBGL);

test.afterEach(closePlayers);

// One game at a time in this file: more pages drawing the scene in
// software starve the runner (see e2e/game-capture.ts).
test.describe.configure({ mode: "serial" });

async function pressOn(page: Page, target: Locator): Promise<void> {
  const box = await target.boundingBox();

  if (!box) {
    throw new Error("Nothing to press");
  }

  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
}

/** Hold the role card, read the role's name, let go. */
async function roleOf(page: Page): Promise<string> {
  const card = page.locator("main button.sl-skycard");

  await pressOn(page, card);
  const said = page.getByText(/^You are /);

  await expect(said).toBeVisible();
  // The name follows the screen-reader-only "You are " in the same line.
  const line = ((await said.locator("..").textContent()) ?? "").replaceAll(
    /\s+/g,
    " ",
  );

  await page.mouse.up();
  await expect(card).toHaveAttribute("aria-pressed", "false");

  return line.replace(/^\s*You are /, "").trim();
}

for (const viewport of VIEWPORTS) {
  test.describe(`game ${viewport.width}`, { tag: "@3a-role" }, () => {
    // One run per width takes both captures of each screen, as 3b and 3c
    // do: a still screen is the same either way. Full motion first: it
    // leaves the page holding still.
    test("3a", async ({ browser }) => {
      test.setTimeout(360_000);

      const full = capturer(viewport.width, false);
      const still = capturer(viewport.width, true);

      const capture = async (page: Page, name: string) => {
        await full(page, name);
        await still(page, name);
      };

      const size = {
        viewport,
        deviceScaleFactor: viewport.width < 600 ? 2 : 1,
      };
      // Scenes hold still between captures. A runner has no GPU: a scene
      // animating in software takes the CPU the other pages need to draw
      // a frame at all, and the run times out. Wren's phone turns
      // full motion on just before Start, so the role screen's wait for
      // the camera flight is tested; it holds still again after the
      // first capture.
      const table = await startGame(
        browser,
        NAMES,
        { ...size, reducedMotion: "reduce" },
        undefined,
        (host) => host.emulateMedia({ reducedMotion: "no-preference" }),
      );
      const [wren, ansel, bram, cora, dov] = table.players;

      if (!wren || !ansel || !bram || !cora || !dov) {
        throw new Error("Five players expected");
      }

      const page = wren.page;

      await expect(page.locator("main[data-role-stage]")).toHaveAttribute(
        "data-role-stage",
        "arrived",
        STAGE_TIMEOUT,
      );
      // capture() leaves the page holding still from here on.
      await capture(page, "01-role-closed");

      // Who holds Merlin and the Assassin (a deal is random). Each held
      // card is its own capture.
      const roles = new Map<string, Page>();

      for (const player of table.players) {
        roles.set(await roleOf(player.page), player.page);
      }

      for (const [role, name] of [
        ["Merlin", "02-role-held-merlin"],
        ["Assassin", "03-role-held-assassin"],
      ] as const) {
        const holder = roles.get(role);

        if (!holder) {
          throw new Error(`Nobody is ${role}: ${[...roles.keys()].join(", ")}`);
        }

        await pressOn(holder, holder.locator("main button.sl-skycard"));
        await expect(holder.getByText(/^You are /)).toBeVisible();
        await capture(holder, name);
        await holder.mouse.up();
      }

      // Wren held the card above: Continue is open.
      await expect(
        page.getByRole("button", { name: "Continue to the table" }),
      ).toBeEnabled();
      await capture(page, "04-role-after-hold");

      // Only Wren's phone draws the scene from here: Ansel, Bram and Dov
      // hold on plain pages, and Cora's phone sleeps. Five pages drawing
      // the table in software take the runner the evidence job needs.
      const [anselHeld, bramHeld, dovHeld] = await Promise.all(
        [ansel, bram, dov].map(
          async (player) => (await holdSeat(player.context, table.code)).page,
        ),
      );

      for (const player of [ansel, bram, cora, dov]) {
        await player.page.close();
      }

      if (!anselHeld || !bramHeld || !dovHeld) {
        throw new Error("Three held seats expected");
      }

      // Confirmed, waiting on Dov, with Cora's phone asleep.
      await page.getByRole("button", { name: "Continue to the table" }).click();
      await confirmAll(table, [anselHeld, bramHeld]);
      await expect(page.locator("#role-continue-why")).toHaveText(
        "You’re ready. Waiting for Cora (away) and Dov.",
      );
      await capture(page, "05-role-confirmed-away");

      const back = (await holdSeat(cora.context, table.code)).page;

      await confirmAll(table, [back, dovHeld]);
      await onStage(page, "table");
      await expect(page.locator("[data-turn-line]")).toBeVisible();
      await capture(page, "06-table-shell");

      await pressOn(page, page.locator("main button[data-role-peek]"));
      await expect(page.locator("[data-role-peek-card]")).toBeVisible();
      await capture(page, "07-table-your-role-held");
      await page.mouse.up();
      await expect(page.locator("[data-role-peek-card]")).toHaveCount(0);

      await rejectFiveTeams({
        code: table.code,
        players: [wren, ansel, bram, { ...cora, page: back }, dov],
      });
      await expect(page.locator("main[data-holding]")).toBeVisible(
        STAGE_TIMEOUT,
      );

      // Each of the five votes shows in turn, until its Continue.
      for (let count = 1; count <= MAX_REJECTIONS; count++) {
        await expect(page.locator("[data-tally]")).toContainText(
          count < MAX_REJECTIONS
            ? `Rejected ${count} of ${MAX_REJECTIONS}.`
            : "Five teams rejected in a row.",
          STAGE_TIMEOUT,
        );
        await page
          .locator("main[data-holding]")
          .getByRole("button", { name: "Continue" })
          .click();
      }

      await expect(page.locator("[data-vote-reveal]")).toHaveCount(0);
      await capture(page, "08-holding-panel");
    });
  });
}
