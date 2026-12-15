import { mkdirSync, renameSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { capturer } from "./game-capture";
import {
  closePlayers,
  confirmAll,
  currentView,
  openGamePage,
  sendRequest,
  STAGE_TIMEOUT,
  startHeldGame,
  type HeldPlayer,
} from "./room-helpers";

test.afterEach(closePlayers);

const NAMES = [
  "Wren",
  "Ansel",
  "Bram",
  "Cora",
  "Dov",
  "Elsie",
  "Finch",
  "Greer",
  "Hale",
  "Ivo",
];

const SIZES = [
  { width: 390, height: 844 },
  { width: 390, height: 667 },
  { width: 1440, height: 900 },
  { width: 1440, height: 720 },
];

const PHONE = { width: 390, height: 667 };

const CLIPS = path.join(
  import.meta.dirname,
  "..",
  "docs",
  "design",
  "screenshots",
  "game",
);

function idOf(player: HeldPlayer): string {
  return player.views.at(-1)?.you.id ?? "";
}

async function captureSizes(page: Page, name: string): Promise<void> {
  for (const viewport of SIZES) {
    await page.setViewportSize(viewport);
    await capturer(viewport.width, true)(page, `${name}-h${viewport.height}`);
  }

  await page.setViewportSize(PHONE);
}

test.describe("ten seats", { tag: "@3d-ten" }, () => {
  test("3d", async ({ browser }) => {
    test.setTimeout(480_000);
    const table = await startHeldGame(browser, NAMES, {
      reducedMotion: "reduce",
      viewport: PHONE,
    });
    const { code, players } = table;

    await table.hostPage.close();
    await confirmAll(table.asTable());
    const first = players[0];
    const view = first ? await currentView(first.held, code) : null;
    const leader = players.find((p) => idOf(p) === view?.leaderId);
    const size = view?.phase?.teamSize;

    if (!view || !leader || !size) {
      throw new Error("No leader to propose");
    }

    const team = [
      leader,
      ...players.filter((p) => p !== leader).slice(-(size - 1)),
    ];
    const watch = await openGamePage(leader, code);
    const picks = watch.getByRole("list", { name: "Team" });

    for (const member of team) {
      await picks
        .getByRole("button", { name: new RegExp(`^${member.name}`) })
        .click();
    }

    await expect(picks.locator("[aria-pressed='true']")).toHaveCount(size);
    await captureSizes(watch, "ten-pick");
    await watch.setViewportSize(PHONE);

    for (const member of team) {
      await picks
        .getByRole("button", { name: new RegExp(`^${member.name}`) })
        .click();
    }

    await expect(picks.locator("[aria-pressed='true']")).toHaveCount(0);
    const filmed = await browser.newContext({
      storageState: await leader.context.storageState(),
      viewport: PHONE,
      deviceScaleFactor: 2,
      reducedMotion: "no-preference",
      recordVideo: { dir: test.info().outputPath("video"), size: PHONE },
    });
    const lead = await filmed.newPage();

    await lead.goto(`/room/${code}`);
    await expect(lead.locator("main[data-step='team_building']")).toBeVisible(
      STAGE_TIMEOUT,
    );
    const list = lead.getByRole("list", { name: "Team" });

    await expect(list.getByRole("button")).toHaveCount(NAMES.length);
    await lead.waitForTimeout(1500);

    for (const member of team) {
      await list
        .getByRole("button", { name: new RegExp(`^${member.name}`) })
        .click();
      await lead.waitForTimeout(700);
    }

    await expect(list.locator("[aria-pressed='true']")).toHaveCount(size);
    await lead.getByRole("button", { name: "Propose this team" }).click();
    await expect(lead.locator("main[data-step='team_vote']")).toBeVisible(
      STAGE_TIMEOUT,
    );
    await lead.waitForTimeout(2000);
    const video = lead.video();

    await filmed.close();

    if (video) {
      mkdirSync(CLIPS, { recursive: true });
      renameSync(await video.path(), path.join(CLIPS, "ten-propose-390.webm"));
    }

    await expect(watch.locator("main[data-step='team_vote']")).toBeVisible(
      STAGE_TIMEOUT,
    );
    await captureSizes(watch, "ten-vote");

    for (const player of players) {
      const sent = await sendRequest(player.held, code, "game:action", {
        type: "vote",
        vote: "approve",
      });

      expect(sent.result?.ok, JSON.stringify(sent.result)).toBe(true);
    }

    await expect(watch.locator("main[data-step='quest']")).toBeVisible(
      STAGE_TIMEOUT,
    );
    const continueButton = watch
      .getByRole("region", { name: "The round" })
      .getByRole("button", { name: "Continue", exact: true });

    while ((await watch.locator("[data-vote-reveal]").count()) > 0) {
      await continueButton.click();
      await watch.waitForTimeout(300);
    }

    await expect(
      watch.getByRole("button", { name: "Show my cards" }),
    ).toBeVisible();
    await captureSizes(watch, "ten-quest");
  });
});
