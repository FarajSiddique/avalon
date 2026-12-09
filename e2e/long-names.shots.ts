import { expect, test, type Page } from "@playwright/test";
import { capturer, VIEWPORTS } from "./game-capture";
import {
  closePlayers,
  confirmAll,
  onStage,
  openGamePage,
  sendRequest,
  startHeldGame,
  type HeldPlayer,
} from "./room-helpers";

test.afterEach(closePlayers);

test.describe.configure({ mode: "serial" });

const NAMES = "ABCDEFGHIJ"
  .split("")
  .map((letter) => `${"W".repeat(15)}${letter}`);

const ROLES = ["merlin", "assassin", "percival"] as const;

async function press(page: Page, selector: string): Promise<void> {
  const box = await page.locator(selector).boundingBox();

  if (!box) {
    throw new Error(`Nothing to press at ${selector}`);
  }

  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
}

for (const viewport of VIEWPORTS) {
  test.describe(
    `long names ${viewport.width}`,
    { tag: "@3e-long-names" },
    () => {
      test("role cards", async ({ browser }) => {
        test.setTimeout(360_000);
        const capture = capturer(viewport.width, true);
        const table = await startHeldGame(
          browser,
          NAMES,
          {
            viewport,
            deviceScaleFactor: viewport.width < 600 ? 2 : 1,
            reducedMotion: "reduce",
          },
          async (host) => {
            const code = new URL(host.url()).pathname.split("/").at(-1) ?? "";
            const sent = await sendRequest(host, code, "lobby:settings", {
              optionalRoles: ["percival", "morgana"],
              ladyOfTheLake: false,
            });

            expect(sent.result?.ok).toBe(true);
          },
        );
        const { code, players } = table;

        await table.hostPage.close();
        const pages = new Map<HeldPlayer, Page>();

        for (const role of ROLES) {
          const player = players.find((p) => p.views.at(-1)?.you.role === role);

          if (!player) {
            throw new Error(`Nobody is ${role}`);
          }

          const page = await openGamePage(player, code);

          pages.set(player, page);
          await press(page, "main button.sl-skycard");
          await expect(page.getByText(/^You are /)).toBeVisible();
          await capture(page, `long-names-${role}`);
          await page.mouse.up();
        }

        await confirmAll(table.asTable());
        const merlin = [...pages.values()][0];

        if (!merlin) {
          throw new Error("No Merlin page");
        }

        await onStage(merlin, "table");
        await press(merlin, "main button[data-role-peek]");
        await expect(merlin.locator("[data-role-peek-card]")).toBeVisible();
        await capture(merlin, "long-names-peek-merlin");
        await merlin.mouse.up();
      });
    },
  );
}
