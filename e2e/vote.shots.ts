import { mkdirSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import {
  closePlayers,
  confirmAll,
  currentView,
  sendRequest,
  STAGE_TIMEOUT,
  startGame,
  voteTeams,
  type Table,
} from "./room-helpers";

/**
 * Regenerates docs/design/screenshots/game/<screen>-<width>.jpg for Phase
 * 3b: team building (as the leader and as someone else), the vote (with a
 * player away, and after voting), the rejected and approved reveals and
 * Vote history, at phone and desktop width, with full motion and, as
 * `<screen>-reduced`, with reduced motion 400ms after each opens. Run with
 * `pnpm build && pnpm screenshots`.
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

interface Seat {
  id: string;
  name: string;
  page: Page;
  index: number;
}

async function seatsOf(table: Table): Promise<Array<Seat>> {
  const seats: Array<Seat> = [];

  for (const [index, { page, name }] of table.players.entries()) {
    const view = await currentView(page, table.code);

    if (!view) {
      throw new Error(`No view for ${name}`);
    }

    seats.push({ id: view.you.id, name, page, index });
  }

  return seats;
}

async function leaderOf(table: Table, seats: Array<Seat>): Promise<Seat> {
  const view = seats[0] ? await currentView(seats[0].page, table.code) : null;
  const leader = seats.find((s) => s.id === view?.leaderId);

  if (!leader) {
    throw new Error("No leader");
  }

  return leader;
}

/** Close this phone's reveal card, if one is up. */
async function dismissReveal(page: Page): Promise<void> {
  const card = page.locator("[data-vote-reveal]");

  if ((await card.count()) > 0) {
    await page
      .getByRole("region", { name: "The round" })
      .getByRole("button", { name: "Continue", exact: true })
      .click();
    await expect(card).toHaveCount(0);
  }
}

// One five-player game at a time (see game.shots.ts).
test.describe.configure({ mode: "serial" });

for (const viewport of VIEWPORTS) {
  test.describe(`vote ${viewport.width}`, () => {
    for (const reduced of [false, true]) {
      const suffix = reduced ? "-reduced" : "";

      test(`3b${suffix}`, async ({ browser }) => {
        test.setTimeout(420_000);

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

          await page.waitForTimeout(reduced ? 400 : 1200);
          mkdirSync(OUT, { recursive: true });
          await page.screenshot({
            path: path.join(OUT, `${name}${suffix}-${viewport.width}.jpg`),
            type: "jpeg",
            quality: 82,
            fullPage: true,
            timeout: 60_000,
          });
          await page.emulateMedia({ reducedMotion: "reduce" });
        }

        const size = {
          viewport,
          deviceScaleFactor: viewport.width < 600 ? 2 : 1,
        };
        // Scenes hold still between captures (see game.shots.ts).
        const table = await startGame(browser, NAMES, {
          ...size,
          reducedMotion: "reduce",
        });

        await confirmAll(table);

        for (const { page } of table.players) {
          await expect(
            page.locator("main[data-step='team_building']"),
          ).toBeVisible(STAGE_TIMEOUT);
        }

        // Three teams rejected over the socket, so the vote on the screens
        // is the fourth: "Rejected 4 of 5".
        await voteTeams(table, ["reject", "reject", "reject"]);
        const seats = await seatsOf(table);
        const leader = await leaderOf(table, seats);
        // The phone that watches: the next seat after the leader.
        const watcher = seats[(leader.index + 1) % seats.length];
        // The phone that sleeps through the vote: the one after that.
        const sleeper = seats[(leader.index + 2) % seats.length];

        if (!watcher || !sleeper) {
          throw new Error("Five players expected");
        }

        const lead = leader.page;
        const watch = watcher.page;

        await dismissReveal(lead);
        await dismissReveal(watch);
        await expect(lead.locator("[data-team-list='pick']")).toBeVisible();
        await expect(lead.locator("[data-waiting]")).toHaveText(
          "0 of 2 chosen",
        );
        await capture(lead, "10-build-leader-none");

        const team = lead.getByRole("list", { name: "Team" });

        await team
          .getByRole("button", { name: new RegExp(`^${leader.name}`) })
          .click();
        await expect(lead.locator("[data-waiting]")).toHaveText(
          "1 of 2 chosen",
        );
        await capture(lead, "11-build-leader-part");

        await team
          .getByRole("button", { name: new RegExp(`^${watcher.name}`) })
          .click();
        await expect(lead.locator("[data-waiting]")).toHaveText(
          "2 of 2 chosen",
        );
        await capture(lead, "12-build-leader-complete");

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
        await sleeper.page.close();
        await expect(watch.locator("[data-waiting]")).toContainText(
          `${sleeper.name} (away)`,
        );
        await capture(watch, "14-vote-before-away");

        await watch
          .getByRole("button", { name: "Reject", exact: true })
          .click();
        await expect(
          watch
            .getByRole("region", { name: "The round" })
            .locator("[data-locked]"),
        ).toBeVisible();
        await capture(watch, "15-vote-voted");

        // The sleeper comes back; everyone else votes over the socket.
        const back = await table.players[sleeper.index]?.context.newPage();

        if (!back) {
          throw new Error("No sleeper");
        }

        await back.goto(`/room/${table.code}`);
        await expect(back.locator("main[data-step='team_vote']")).toBeVisible(
          STAGE_TIMEOUT,
        );

        // The watcher sees the reveal in full motion, start to end.
        if (!reduced) {
          await watch.emulateMedia({ reducedMotion: "no-preference" });
        }

        for (const seat of seats) {
          if (seat === watcher) {
            continue;
          }

          const sent = await sendRequest(
            seat === sleeper ? back : seat.page,
            table.code,
            "game:action",
            { type: "vote", vote: "reject" },
          );

          expect(sent.result?.ok).toBe(true);
        }

        const card = watch.locator("[data-vote-reveal]");

        await expect(card).toHaveAttribute(
          "data-vote-reveal",
          "rejected",
          STAGE_TIMEOUT,
        );
        await expect(card).toHaveAttribute("data-motion", "still");
        await expect(card).toContainText("One more rejection and Evil wins.");
        await capture(watch, "16-reveal-rejected");

        // The fifth team is approved.
        await dismissReveal(watch);
        await voteTeams(
          {
            code: table.code,
            players: table.players.map((p, index) =>
              index === sleeper.index ? { ...p, page: back } : p,
            ),
          },
          ["approve"],
        );

        if (!reduced) {
          await watch.emulateMedia({ reducedMotion: "no-preference" });
        }

        await expect(card).toHaveAttribute(
          "data-vote-reveal",
          "approved",
          STAGE_TIMEOUT,
        );
        await expect(card).toHaveAttribute("data-motion", "still");
        await capture(watch, "17-reveal-approved");

        await dismissReveal(watch);
        const history = watch.locator('[data-section="history"]');
        const summary = history.locator("button.sl-disclosure__summary");

        if ((await summary.getAttribute("aria-expanded")) !== "true") {
          await summary.click();
        }

        // On a phone the round's sheet may be collapsed to its peek.
        await history.getByRole("button", { name: /Quest 1, vote 5/ }).click();
        await expect(
          history.getByRole("list", { name: "Votes on quest 1, vote 5" }),
        ).toBeVisible();
        await capture(watch, "18-history-open");
      });
    }
  });
}
