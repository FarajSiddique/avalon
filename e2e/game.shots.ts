import { mkdirSync } from "node:fs";
import path from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  closePlayers,
  confirmAll,
  onStage,
  rejectFiveTeams,
  STAGE_TIMEOUT,
  startGame,
} from "./room-helpers";

/**
 * Regenerates docs/design/screenshots/game/<screen>-<width>.jpg: the real
 * game's Phase 3a screens (the role card, the table shell, the holding
 * panel) at phone and desktop width, with full motion and, as
 * `<screen>-reduced`, with reduced motion 400ms after each opens. Run with
 * `pnpm build && pnpm screenshots`.
 *
 * Every capture of a held role has "role" in its name, so the evidence
 * comment stacks them one above the other, never side by side.
 */

test.use({
  launchOptions: {
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  },
});

test.afterEach(closePlayers);

const OUT = path.join(
  import.meta.dirname,
  "..",
  "docs",
  "design",
  "screenshots",
  "game",
);

const VIEWPORTS = [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
] as const;

const NAMES = ["Wren", "Ansel", "Bram", "Cora", "Dov"];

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

// One five-player game at a time. Two or four at once (10 or 20 pages
// drawing the scene in software) starve the runner: scenes never start and
// captures time out.
test.describe.configure({ mode: "serial" });

for (const viewport of VIEWPORTS) {
  test.describe(`game ${viewport.width}`, () => {
    for (const reduced of [false, true]) {
      const suffix = reduced ? "-reduced" : "";

      test(`3a${suffix}`, async ({ browser }) => {
        test.setTimeout(360_000);

        async function capture(page: Page, name: string) {
          const overflow = await page.evaluate(
            () =>
              document.documentElement.scrollWidth -
              document.documentElement.clientWidth,
          );

          expect(overflow, "horizontal overflow in px").toBeLessThanOrEqual(0);
          await page.evaluate(() => document.fonts.ready);

          // Full motion only while capturing: the scene animates only then.
          if (!reduced) {
            await page.emulateMedia({ reducedMotion: "no-preference" });
          }

          // Reduced motion: 400ms after open. Full motion: let it settle.
          await page.waitForTimeout(reduced ? 400 : 1200);
          mkdirSync(OUT, { recursive: true });
          await page.screenshot({
            path: path.join(OUT, `${name}${suffix}-${viewport.width}.jpg`),
            type: "jpeg",
            quality: 82,
            fullPage: true,
            // Five phones draw the scene in software: a busy runner is slow.
            timeout: 60_000,
          });
          await page.emulateMedia({ reducedMotion: "reduce" });
        }

        const size = {
          viewport,
          deviceScaleFactor: viewport.width < 600 ? 2 : 1,
        };
        // Scenes hold still between captures. A runner has no GPU: a scene
        // animating in software takes the CPU the other pages need to draw
        // a frame at all, and the run times out. In the full-motion run,
        // Wren's phone turns full motion on just before Start, so the role
        // screen's wait for the camera flight is tested; it holds still
        // again after the first capture.
        const table = await startGame(
          browser,
          NAMES,
          { ...size, reducedMotion: "reduce" },
          undefined,
          reduced
            ? undefined
            : (host) => host.emulateMedia({ reducedMotion: "no-preference" }),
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
            throw new Error(
              `Nobody is ${role}: ${[...roles.keys()].join(", ")}`,
            );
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

        // Confirmed, waiting on Dov, with Cora's phone asleep.
        await page
          .getByRole("button", { name: "Continue to the table" })
          .click();
        await confirmAll(table, [ansel.page, bram.page]);
        await cora.page.close();
        await expect(page.locator("#role-continue-why")).toHaveText(
          "You’re ready. Waiting for Cora (away) and Dov.",
        );
        await capture(page, "05-role-confirmed-away");

        const back = await cora.context.newPage();

        await back.goto(`/room/${table.code}`);
        await expect(
          back.getByRole("heading", { name: "Your role" }),
        ).toBeVisible(STAGE_TIMEOUT);
        await confirmAll(table, [back, dov.page]);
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
        // The vote that ended the game shows first, until Continue.
        await page
          .locator("main[data-holding]")
          .getByRole("button", { name: "Continue" })
          .click();
        await expect(page.locator("[data-vote-reveal]")).toHaveCount(0);
        await capture(page, "08-holding-panel");
      });
    }
  });
}
