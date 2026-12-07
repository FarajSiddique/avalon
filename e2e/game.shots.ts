import { mkdirSync } from "node:fs";
import path from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { continueFrom, questTable, round } from "./quest-table";
import {
  closePlayers,
  confirmAll,
  currentView,
  holdSeat,
  onStage,
  rejectFiveTeams,
  sendRequest,
  STAGE_TIMEOUT,
  startGame,
  voteTeams,
  type Table,
} from "./room-helpers";

/**
 * Regenerates docs/design/screenshots/game/<screen>-<width>.jpg: the real
 * game's Phase 3a screens (the role card, the table shell, the holding
 * panel) and Phase 3b screens (team building, the vote, the reveals, Vote
 * history) and Phase 3c screens (the quest hand, played, off the team,
 * the quest reveals, the track and the holding panel) at phone and
 * desktop width, with full motion and, as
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

/**
 * Save one screen: no sideways scroll, fonts loaded, then
 * `<name><-reduced>-<width>.jpg`. Full motion only while capturing (the
 * scene animates only then); reduced motion is captured 400ms after open.
 */
function capturer(width: number, reduced: boolean) {
  const suffix = reduced ? "-reduced" : "";

  return async (page: Page, name: string) => {
    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );

    expect(overflow, "horizontal overflow in px").toBeLessThanOrEqual(0);
    await page.evaluate(() => document.fonts.ready);

    if (!reduced) {
      await page.emulateMedia({ reducedMotion: "no-preference" });
    }

    // Reduced motion: 400ms after open. Full motion: let it settle.
    await page.waitForTimeout(reduced ? 400 : 1200);
    mkdirSync(OUT, { recursive: true });
    await page.screenshot({
      path: path.join(OUT, `${name}${suffix}-${width}.jpg`),
      type: "jpeg",
      quality: 82,
      fullPage: true,
      // Five phones draw the scene in software: a busy runner is slow.
      timeout: 60_000,
    });
    await page.emulateMedia({ reducedMotion: "reduce" });
  };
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

        const capture = capturer(viewport.width, reduced);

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

// Phase 3b: team building, the vote, the reveals and Vote history. One
// run per width takes both captures of each screen, as 3c does: a still
// screen is the same either way, and each reveal plays on two phones at
// once, in full motion on the watcher's and reduced on the leader's.
for (const viewport of VIEWPORTS) {
  test.describe(`vote ${viewport.width}`, () => {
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
      const back = await table.players[sleeper.index]?.context.newPage();

      if (!back) {
        throw new Error("No sleeper");
      }

      await back.goto(`/room/${table.code}`);
      await expect(back.locator("main[data-step='team_vote']")).toBeVisible(
        STAGE_TIMEOUT,
      );

      // The watcher sees the reveal in full motion, start to end.
      await watch.emulateMedia({ reducedMotion: "no-preference" });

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
      await expect(lead.locator("[data-vote-reveal]")).toHaveAttribute(
        "data-vote-reveal",
        "rejected",
      );
      await full(watch, "16-reveal-rejected");
      await still(lead, "16-reveal-rejected");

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

/** This phone's quest reveal has played to its end. */
async function revealed(page: Page, outcome: string): Promise<void> {
  const card = page.locator("[data-quest-reveal]");

  await expect(card).toHaveAttribute(
    "data-quest-reveal",
    outcome,
    STAGE_TIMEOUT,
  );
  await expect(card).toHaveAttribute("data-motion", "still");
}

// Phase 3c: the quest hand, played, off the team, the quest reveals, the
// track after three results and the holding panel. Two phones draw the
// scene (one Good, one Evil); the other seats hold on plain pages. One run
// per width takes both captures of each screen: a still screen is the same
// either way (a page holds still between captures), and each reveal plays
// on both phones at once, in full motion on one and reduced on the other.
for (const viewport of VIEWPORTS) {
  test.describe(`quest ${viewport.width}`, () => {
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
      const goodPage = good.scene;
      const evilPage = evil.scene;
      const goodHand = round(goodPage).locator("[data-hand]");
      const evilHand = round(evilPage).locator("[data-hand]");

      /** The Good phone plays the next reveal in full motion. */
      const watch = () =>
        goodPage.emulateMedia({ reducedMotion: "no-preference" });

      /** Each phone's capture of the reveal, once it has played. */
      const reveal = async (outcome: string, name: string) => {
        await revealed(goodPage, outcome);
        await revealed(evilPage, outcome);
        await full(goodPage, name);
        await still(evilPage, name);
      };

      await confirmAll();

      // Quest 1: two Good players.
      await voteOn([good, good2], "approve");
      await expect(goodHand).toHaveAttribute("data-hand", "closed");
      await both(goodPage, "19-quest-hand-closed");

      await goodHand.getByRole("button", { name: "Show my cards" }).click();
      await expect(goodHand).toHaveAttribute("data-hand", "open");
      await both(goodPage, "20-quest-hand-good-role");

      await goodHand
        .getByRole("button", { name: "Success", exact: true })
        .click();
      await expect(goodHand).toHaveAttribute("data-hand", "played");
      await both(goodPage, "21-quest-played");

      // Off the team, with the other team member's phone asleep.
      await good2.held.close();
      await expect(round(evilPage).locator("[data-waiting]")).toContainText(
        `${good2.name} (away)`,
      );
      await both(evilPage, "22-quest-off-team-away");

      good2.held = (await holdSeat(good2.context, code)).page;
      await watch();
      await act(good2, { type: "play_card", card: "success" });
      await reveal("success", "23-quest-reveal-success");
      await continueFrom(goodPage, "[data-quest-reveal]");
      await continueFrom(evilPage, "[data-quest-reveal]");

      // Quest 2: the Evil player plays Fail.
      await voteOn([good, evil, good2], "approve");
      await evilHand.getByRole("button", { name: "Show my cards" }).click();
      await expect(evilHand).toHaveAttribute("data-hand", "open");
      await both(evilPage, "24-quest-hand-evil-role");

      await evilHand.getByRole("button", { name: "Fail", exact: true }).click();
      await expect(evilHand).toHaveAttribute("data-hand", "played");
      await act(good, { type: "play_card", card: "success" });
      await watch();
      await act(good2, { type: "play_card", card: "success" });
      await reveal("fail", "25-quest-reveal-fail");
      await continueFrom(goodPage, "[data-quest-reveal]");
      await continueFrom(evilPage, "[data-quest-reveal]");

      // Quest 3: three results, Good 2 to 1.
      await voteOn([good, good2], "approve");
      await act(good, { type: "play_card", card: "success" });
      await act(good2, { type: "play_card", card: "success" });
      await continueFrom(goodPage, "[data-quest-reveal]");
      await continueFrom(evilPage, "[data-quest-reveal]");
      const quests = goodPage.locator('[data-section="quests"]');
      const summary = quests.locator("button.sl-disclosure__summary");

      if ((await summary.getAttribute("aria-expanded")) !== "true") {
        await summary.click();
      }

      await expect(quests.locator(".sl-moon[data-status='fail']")).toHaveCount(
        1,
      );
      await both(goodPage, "26-quest-track-three");

      // Quest 4: Good's third. The reveal plays, then the holding panel.
      await voteOn([good, good2, good3], "approve");
      await watch();

      for (const seat of [good, good2, good3]) {
        await act(seat, { type: "play_card", card: "success" });
      }

      await reveal("success", "27-quest-final-reveal");
      await continueFrom(goodPage, "[data-quest-reveal]");
      await expect(goodPage.locator("main[data-holding]")).toContainText(
        "This part of the game",
      );
      await both(goodPage, "28-quest-holding-panel");
    });
  });
}
