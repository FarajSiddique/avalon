import { expect, test, type Page } from "@playwright/test";
import { REVEAL_TIMELINE } from "../src/components/table/timelines";
import { capturer, NAMES, VIEWPORTS } from "./game-capture";
import {
  closePlayers,
  confirmAll,
  currentView,
  holdClock,
  holdSeat,
  openGamePage,
  passReveal,
  releaseClock,
  sendRequest,
  STAGE_TIMEOUT,
  startHeldGame,
  voteTeams,
} from "./room-helpers";

test.afterEach(closePlayers);

test.describe.configure({ mode: "serial" });

async function dismissReveal(page: Page): Promise<void> {
  const card = page.locator("[data-vote-reveal]");
  const heading = card.getByRole("heading");

  while ((await card.count()) > 0) {
    const was = await heading.textContent();
    const left = await page.locator("[data-tally]").textContent();

    await passReveal(page);
    await expect
      .poll(async () =>
        (await card.count()) === 0
          ? null
          : `${await heading.textContent()}${await page.locator("[data-tally]").textContent()}`,
      )
      .not.toBe(`${was}${left}`);
  }
}

for (const viewport of VIEWPORTS) {
  test.describe(`vote ${viewport.width}`, { tag: "@3b-vote" }, () => {
    test("3b", async ({ browser }) => {
      test.setTimeout(420_000);

      const full = capturer(viewport.width, false);
      const still = capturer(viewport.width, true);

      const capture = async (page: Page, name: string) => {
        await still(page, name);
        await full(page, name);
      };

      const size = {
        viewport,
        deviceScaleFactor: viewport.width < 600 ? 2 : 1,
        reducedMotion: "reduce",
      } as const;
      const table = await startHeldGame(browser, NAMES, size);
      const { code, players } = table;

      await table.hostPage.close();
      await confirmAll(
        table.asTable(),
        players.map((p) => p.held),
      );
      await voteTeams(table.asTable(), ["reject", "reject", "reject"]);
      const now = await currentView(players[0]?.held ?? table.hostPage, code);
      const at = players.findIndex(
        (p) => p.views.at(-1)?.you.id === now?.leaderId,
      );
      const leader = players[at];
      const watcher = players[(at + 1) % players.length];
      const sleeper = players[(at + 2) % players.length];

      if (at === -1 || !leader || !watcher || !sleeper) {
        throw new Error(`No leader: ${now?.leaderId}`);
      }

      const lead = await openGamePage(leader, code);
      const watch = await openGamePage(watcher, code);
      const pages = [watch, lead];

      const holdPages = () => Promise.all(pages.map((page) => holdClock(page)));

      const settlePages = async () => {
        for (const page of pages) {
          await expect(page.locator("[data-vote-reveal]")).toBeVisible(
            STAGE_TIMEOUT,
          );
          await page.clock.fastForward(REVEAL_TIMELINE.end);
        }
      };

      const releasePages = () =>
        Promise.all(
          pages.map(async (page) => {
            await releaseClock(page);
            await expect(page.locator("[data-vote-reveal]")).toHaveCount(
              0,
              STAGE_TIMEOUT,
            );
          }),
        );
      const sleeping = await openGamePage(sleeper, code);

      await sleeper.held.close();

      for (const page of [lead, watch, sleeping]) {
        await expect(
          page.locator("main[data-step='team_building']"),
        ).toBeVisible(STAGE_TIMEOUT);
      }

      await dismissReveal(lead);
      await dismissReveal(watch);
      await expect(lead.locator("[data-team-list='pick']")).toBeVisible();
      await expect(lead.locator("[data-waiting]")).toHaveText("0 of 2 chosen");
      await capture(lead, "10-build-leader-none");

      const team = lead.getByRole("list", { name: "Team" });

      await team
        .getByRole("button", { name: new RegExp(`^${leader.name}`) })
        .click();
      await expect(lead.locator("[data-waiting]")).toHaveText("1 of 2 chosen");
      await capture(lead, "11-build-leader-part");

      await team
        .getByRole("button", { name: new RegExp(`^${watcher.name}`) })
        .click();
      await expect(lead.locator("[data-waiting]")).toHaveText("2 of 2 chosen");
      await capture(lead, "12-build-leader-complete");

      if (viewport.width < 1024) {
        const fold = watch.locator("[data-panel-fold]");

        await expect(fold).toHaveAttribute("aria-expanded", "false");
        await fold.click();
        await expect(fold).toHaveAttribute("aria-expanded", "true");
      }

      await expect(
        watch
          .getByRole("list", { name: "Team" })
          .locator("[data-chosen='true']"),
      ).toHaveCount(2);
      await capture(watch, "13-build-watching");

      await lead.getByRole("button", { name: "Propose this team" }).click();
      await expect(watch.locator("main[data-step='team_vote']")).toBeVisible(
        STAGE_TIMEOUT,
      );
      await sleeping.close();
      await expect(watch.locator("[data-waiting]")).toContainText(
        `${sleeper.name} (away)`,
      );
      await capture(watch, "14-vote-before-away");

      await watch.getByRole("button", { name: "Reject", exact: true }).click();
      await expect(
        watch
          .getByRole("region", { name: "The round" })
          .locator("[data-locked]"),
      ).toBeVisible();
      await capture(watch, "15-vote-voted");

      sleeper.held = (await holdSeat(sleeper.context, code)).page;

      await watch.emulateMedia({ reducedMotion: "no-preference" });
      await holdPages();

      for (const player of players) {
        if (player === watcher) {
          continue;
        }

        const sent = await sendRequest(player.held, code, "game:action", {
          type: "vote",
          vote: "reject",
        });

        expect(sent.result?.ok).toBe(true);
      }

      const card = watch.locator("[data-vote-reveal]");

      await expect(card).toHaveAttribute(
        "data-vote-reveal",
        "rejected",
        STAGE_TIMEOUT,
      );
      await settlePages();
      await expect(card).toHaveAttribute("data-motion", "still");
      await expect(card).toContainText("One more rejection and Evil wins.");
      await expect(lead.locator("[data-vote-reveal]")).toHaveAttribute(
        "data-vote-reveal",
        "rejected",
      );
      await full(watch, "16-reveal-rejected");
      await still(lead, "16-reveal-rejected");

      await releasePages();
      await holdPages();
      await voteTeams(table.asTable(), ["approve"]);

      await watch.emulateMedia({ reducedMotion: "no-preference" });
      await expect(card).toHaveAttribute(
        "data-vote-reveal",
        "approved",
        STAGE_TIMEOUT,
      );
      await settlePages();
      await expect(card).toHaveAttribute("data-motion", "still");
      await expect(lead.locator("[data-vote-reveal]")).toHaveAttribute(
        "data-vote-reveal",
        "approved",
      );
      await full(watch, "17-reveal-approved");
      await still(lead, "17-reveal-approved");

      await releasePages();
      await holdClock(watch);
      const history = watch.locator('[data-section="history"]');
      const summary = history.locator("button.sl-disclosure__summary");

      if ((await summary.getAttribute("aria-expanded")) !== "true") {
        await summary.click();
      }

      await history.getByRole("button", { name: /Quest 1, vote 5/ }).click();
      await expect(
        history.getByRole("list", { name: "Votes on quest 1, vote 5" }),
      ).toBeVisible();
      await capture(watch, "18-history-open");
    });
  });
}
