import { expect, test, type Locator, type Page } from "@playwright/test";
import { MAX_REJECTIONS } from "../src/shared/constants";
import { capturer, NAMES, SOFTWARE_WEBGL, VIEWPORTS } from "./game-capture";
import {
  closePlayers,
  confirmAll,
  holdSeat,
  onStage,
  openGamePage,
  rejectFiveTeams,
  STAGE_TIMEOUT,
  startHeldGame,
  type HeldPlayer,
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

/** A seat's role, from its own view. */
const roleOf = (player: HeldPlayer) => player.views.at(-1)?.you.role;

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
        reducedMotion: "reduce",
      } as const;
      // Only Wren's phone draws the scene throughout; the other seats hold
      // on plain pages (see startHeldGame). Scenes hold still between
      // captures: Wren's phone turns full motion on just before Start, so
      // the role screen's wait for the camera flight is tested, and holds
      // still again after the first capture.
      const table = await startHeldGame(browser, NAMES, size, (host) =>
        host.emulateMedia({ reducedMotion: "no-preference" }),
      );
      const { code, hostPage: page } = table;
      const [wren, ansel, bram, cora, dov] = table.players;

      if (!wren || !ansel || !bram || !cora || !dov) {
        throw new Error("Five players expected");
      }

      await expect(page.locator("main[data-role-stage]")).toHaveAttribute(
        "data-role-stage",
        "arrived",
        STAGE_TIMEOUT,
      );
      // capture() leaves the page holding still from here on.
      await capture(page, "01-role-closed");

      // Who holds Merlin and the Assassin (a deal is random), from each
      // seat's own view. Each held card is its own capture, on that seat's
      // game page, opened only for it.
      for (const [role, name] of [
        ["merlin", "02-role-held-merlin"],
        ["assassin", "03-role-held-assassin"],
      ] as const) {
        const player = table.players.find((p) => roleOf(p) === role);

        if (!player) {
          throw new Error(`Nobody is ${role}`);
        }

        const holder =
          player === wren ? page : await openGamePage(player, code);

        await pressOn(holder, holder.locator("main button.sl-skycard"));
        await expect(holder.getByText(/^You are /)).toBeVisible();
        await capture(holder, name);
        await holder.mouse.up();

        if (holder !== page) {
          await holder.close();
        }
      }

      // Continue opens once Wren has held the card.
      await pressOn(page, page.locator("main button.sl-skycard"));
      await expect(page.getByText(/^You are /)).toBeVisible();
      await page.mouse.up();
      await expect(
        page.getByRole("button", { name: "Continue to the table" }),
      ).toBeEnabled();
      await capture(page, "04-role-after-hold");

      // Confirmed, waiting on Dov, with Cora's phone asleep.
      await cora.held.close();
      await page.getByRole("button", { name: "Continue to the table" }).click();
      await confirmAll(table.asTable(), [ansel.held, bram.held]);
      await expect(page.locator("#role-continue-why")).toHaveText(
        "You’re ready. Waiting for Cora (away) and Dov.",
      );
      await capture(page, "05-role-confirmed-away");

      cora.held = (await holdSeat(cora.context, code)).page;
      await confirmAll(table.asTable(), [cora.held, dov.held]);
      await onStage(page, "table");
      await expect(page.locator("[data-turn-line]")).toBeVisible();
      await capture(page, "06-table-shell");

      await pressOn(page, page.locator("main button[data-role-peek]"));
      await expect(page.locator("[data-role-peek-card]")).toBeVisible();
      await capture(page, "07-table-your-role-held");
      await page.mouse.up();
      await expect(page.locator("[data-role-peek-card]")).toHaveCount(0);

      await rejectFiveTeams(table.asTable());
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
