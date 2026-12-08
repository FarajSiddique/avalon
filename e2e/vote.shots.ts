import { expect, test, type Page } from "@playwright/test";
import { capturer, NAMES, SOFTWARE_WEBGL, VIEWPORTS } from "./game-capture";
import {
  closePlayers,
  confirmAll,
  currentView,
  holdSeat,
  sendRequest,
  STAGE_TIMEOUT,
  startGame,
  voteTeams,
  type Table,
} from "./room-helpers";

/**
 * Phase 3b screens: team building, the vote, the reveals and Vote history
 * (see e2e/game-capture.ts).
 */

test.use(SOFTWARE_WEBGL);

test.afterEach(closePlayers);

// One game at a time in this file: more pages drawing the scene in
// software starve the runner (see e2e/game-capture.ts).
test.describe.configure({ mode: "serial" });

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

/**
 * Close this phone's reveal cards, if any are up: each vote it has not
 * seen yet waits behind the one before.
 */
async function dismissReveal(page: Page): Promise<void> {
  const card = page.locator("[data-vote-reveal]");
  const heading = card.getByRole("heading");

  while ((await card.count()) > 0) {
    const was = await heading.textContent();
    const left = await page.locator("[data-tally]").textContent();

    await page
      .getByRole("region", { name: "The round" })
      .getByRole("button", { name: "Continue", exact: true })
      .click();
    // The next card, or none.
    await expect
      .poll(async () =>
        (await card.count()) === 0
          ? null
          : `${await heading.textContent()}${await page.locator("[data-tally]").textContent()}`,
      )
      .not.toBe(`${was}${left}`);
  }
}

// Phase 3b: team building, the vote, the reveals and Vote history. One
// run per width takes both captures of each screen, as 3c does: a still
// screen is the same either way, and each reveal plays on two phones at
// once, in full motion on the watcher's and reduced on the leader's.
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
      };
      // Scenes hold still between captures, as in 3a.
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
      // Only the leader's, the watcher's and (until it sleeps) the
      // sleeper's phones draw the scene from here: the other two seats hold
      // on plain pages, as in 3c, so the runner can draw the reveals.
      const held = new Map<Seat, Page>();

      for (const seat of seats) {
        const context = table.players[seat.index]?.context;

        if (seat === leader || seat === watcher || seat === sleeper) {
          continue;
        }

        if (!context) {
          throw new Error(`No browser for ${seat.name}`);
        }

        held.set(seat, (await holdSeat(context, table.code)).page);
        await seat.page.close();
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

      await watch.getByRole("button", { name: "Reject", exact: true }).click();
      await expect(
        watch
          .getByRole("region", { name: "The round" })
          .locator("[data-locked]"),
      ).toBeVisible();
      await capture(watch, "15-vote-voted");

      // The sleeper comes back; everyone else votes over the socket.
      const sleeperContext = table.players[sleeper.index]?.context;

      if (!sleeperContext) {
        throw new Error("No sleeper");
      }

      const back = (await holdSeat(sleeperContext, table.code)).page;

      // The watcher sees the reveal in full motion, start to end.
      await watch.emulateMedia({ reducedMotion: "no-preference" });

      for (const seat of seats) {
        if (seat === watcher) {
          continue;
        }

        const sent = await sendRequest(
          seat === sleeper ? back : (held.get(seat) ?? seat.page),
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
      await expect(lead.locator("[data-vote-reveal]")).toHaveAttribute(
        "data-vote-reveal",
        "rejected",
      );
      await full(watch, "16-reveal-rejected");
      await still(lead, "16-reveal-rejected");

      // The fifth team is approved.
      await dismissReveal(watch);
      await dismissReveal(lead);
      await voteTeams(
        {
          code: table.code,
          players: table.players.map((p, index) =>
            index === sleeper.index ? { ...p, page: back } : p,
          ),
        },
        ["approve"],
      );

      await watch.emulateMedia({ reducedMotion: "no-preference" });
      await expect(card).toHaveAttribute(
        "data-vote-reveal",
        "approved",
        STAGE_TIMEOUT,
      );
      await expect(card).toHaveAttribute("data-motion", "still");
      await expect(lead.locator("[data-vote-reveal]")).toHaveAttribute(
        "data-vote-reveal",
        "approved",
      );
      await full(watch, "17-reveal-approved");
      await still(lead, "17-reveal-approved");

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
  });
}
