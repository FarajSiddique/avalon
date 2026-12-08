import { expect, test, type Page } from "@playwright/test";
import {
  closePlayers,
  holdClock,
  holdSeat,
  STAGE_TIMEOUT,
} from "./room-helpers";
import {
  continueFrom,
  expectTurnTitle,
  questTable,
  round,
} from "./quest-table";

/**
 * Phase 3c: the quest hand, played and locked, the view off the team, the
 * quest reveal and the end of scope, in one five-player game at 390px. The
 * room deals with a fixed seed here (AVALON_SEED, see playwright.config.ts),
 * but the game reads every seat's role from its own view, so it holds for
 * any deal (a preview deploy deals at random). Two phones draw the scene,
 * one Good and one Evil (see questTable).
 */

test.afterEach(closePlayers);

/**
 * A played hand shows no card and no card's name: only the locked line.
 * The room sends your own card back (`yourCard`); no page may show it.
 */
async function expectPlayedAndLocked(page: Page): Promise<void> {
  const hand = round(page).locator("[data-hand]");

  await expect(hand).toHaveAttribute("data-hand", "played");
  await expect(hand).toHaveText("Your card is played and locked.");
  await expect(page.locator(".sl-card")).toHaveCount(0);
  await expect(round(page).locator("[data-step-panel]")).not.toContainText(
    /Success|Fail/,
  );
}

test("a five-player game to three quest results and the end of scope", async ({
  browser,
}) => {
  test.setTimeout(600_000);
  const {
    code,
    good,
    good2,
    good3,
    evil,
    phones,
    act,
    now,
    voteOn,
    confirmAll,
  } = await questTable(browser, { viewport: { width: 390, height: 844 } });

  // The role card: your turn to look and confirm.
  for (const phone of phones) {
    await expectTurnTitle(phone.scene, "Your role");
  }

  await confirmAll();
  expect((await now()).phase?.name).toBe("team_building");

  // Quest 1. One team rejected, then two Good players go.
  await voteOn([good, good2], "reject", { titles: true });
  await voteOn([good, good2], "approve", { titles: true });

  const goodPage = good.scene;
  const evilPage = evil.scene;
  const goodHand = round(goodPage).locator("[data-hand]");

  await expect(goodPage.locator("main[data-step='quest']")).toBeVisible();
  await expect(round(goodPage)).toContainText("Play your card in secret");
  await expect(round(goodPage)).toContainText(
    "The cards are shuffled before they turn, so nobody learns whose was whose.",
  );
  await expectTurnTitle(goodPage, "Your quest card");

  // Closed until "Show my cards", the same for every player.
  await expect(goodHand).toHaveAttribute("data-hand", "closed");
  await expect(goodHand).toContainText("Make sure no one can see your screen.");
  await expect(goodPage.locator(".sl-card")).toHaveCount(0);

  // Open: a Good player's Fail is disabled and says why.
  await goodHand.getByRole("button", { name: "Show my cards" }).click();
  await expect(goodHand).toHaveAttribute("data-hand", "open");
  await expect(
    goodHand.getByRole("button", { name: "Success", exact: true }),
  ).toBeEnabled();
  await expect(goodHand.getByRole("button", { name: /^Fail/ })).toBeDisabled();
  await expect(goodHand).toContainText("Good players can only play Success.");

  // Hiding the tab closes the hand.
  await expectTurnTitle(goodPage, "Your quest card");
  await expect(goodHand).toHaveAttribute("data-hand", "closed");

  // Off the team: who is still to play.
  await expect(round(evilPage)).toContainText("The team is choosing");
  await expect(round(evilPage).locator("[data-hand]")).toHaveCount(0);
  await expect(round(evilPage).locator("[data-waiting]")).toHaveText(
    `0 of 2 have played. Waiting for ${good.name} and ${good2.name}.`,
  );
  await expectTurnTitle(evilPage, null);

  // Enter held down on "Show my cards" opens the hand and plays nothing:
  // its repeats land on the open hand and are ignored.
  await goodHand.getByRole("button", { name: "Show my cards" }).focus();
  await goodPage.keyboard.down("Enter");
  await expect(goodHand).toHaveAttribute("data-hand", "open");
  await goodPage.keyboard.down("Enter");
  await goodPage.keyboard.down("Enter");
  await goodPage.keyboard.up("Enter");
  await expect(goodHand).toHaveAttribute("data-hand", "open");
  await expect(round(evilPage).locator("[data-waiting]")).toHaveText(
    `0 of 2 have played. Waiting for ${good.name} and ${good2.name}.`,
  );
  await goodHand.getByRole("button", { name: "Success", exact: true }).click();
  await expectPlayedAndLocked(goodPage);
  await expectTurnTitle(goodPage, null);

  // The other team member's phone sleeps: the game waits for them.
  await good2.held.close();
  await expect(round(evilPage).locator("[data-waiting]")).toHaveText(
    `1 of 2 have played. Waiting for ${good2.name} (away).`,
  );
  await expect(
    evilPage.locator(`[data-tag="${good2.id}"]`).first(),
  ).toContainText("Away");

  const back = await holdSeat(good2.context, code);

  good2.held = back.page;
  await act(good2, { type: "play_card", card: "success" });

  for (const phone of phones) {
    const card = phone.scene.locator("[data-quest-reveal]");

    await expect(card).toHaveAttribute(
      "data-quest-reveal",
      "success",
      STAGE_TIMEOUT,
    );
    await expect(card.locator("[data-outcome]")).toHaveText(
      "Quest succeeded.No Fail cards were played.Good 1, Evil 0",
    );
    await expect(card.locator("[data-face='up']")).toHaveCount(2);
    await continueFrom(phone.scene, "[data-quest-reveal]");
  }

  // Quest 2: the Evil player is on the team and plays Fail.
  await voteOn([good, evil, good2], "approve", { titles: true });
  const evilHand = round(evilPage).locator("[data-hand]");

  await expectTurnTitle(evilPage, "Your quest card");
  await evilHand.getByRole("button", { name: "Show my cards" }).click();
  await expect(
    evilHand.getByRole("button", { name: "Success", exact: true }),
  ).toBeEnabled();
  await expect(
    evilHand.getByRole("button", { name: "Fail", exact: true }),
  ).toBeEnabled();
  await expect(evilHand).not.toContainText("Good players");
  await evilHand.getByRole("button", { name: "Fail", exact: true }).click();
  await expectPlayedAndLocked(evilPage);

  await goodHand.getByRole("button", { name: "Show my cards" }).click();
  await goodHand.getByRole("button", { name: "Success", exact: true }).click();
  await expectPlayedAndLocked(goodPage);

  // Played Success and played Fail draw the very same thing.
  expect(await goodHand.innerHTML()).toBe(await evilHand.innerHTML());

  // A new socket's first view shows no reveal, so a reconnect on Wren's
  // phone would lose the cards this test waits for: say so if it happens.
  let goodLinks = 0;

  goodPage.on("websocket", () => {
    goodLinks += 1;
  });

  // Both phones in full motion for the reveal, each on a clock the test
  // holds (see vote.e2e.ts), so nothing runs on while the runner is busy.
  for (const phone of phones) {
    await phone.scene.clock.install();
    await phone.scene.emulateMedia({ reducedMotion: "no-preference" });
  }

  await holdClock(goodPage);
  await holdClock(evilPage);
  await act(good2, { type: "play_card", card: "success" });

  const goodCard = goodPage.locator("[data-quest-reveal]");
  const evilCard = evilPage.locator("[data-quest-reveal]");

  await expect(goodCard).toHaveAttribute(
    "data-motion",
    "running",
    STAGE_TIMEOUT,
  );
  await expect(evilCard).toHaveAttribute(
    "data-motion",
    "running",
    STAGE_TIMEOUT,
  );

  // Skip on one phone: everything shows at once there.
  await evilPage.getByRole("button", { name: "Skip" }).click();
  await expect(evilCard).toHaveAttribute("data-motion", "still");
  await expect(evilCard.locator("[data-face='up']")).toHaveCount(3);
  await expect(evilCard.locator("[data-outcome]")).toHaveText(
    "Quest failed.1 Fail card was played.Good 1, Evil 1",
  );
  await evilPage.emulateMedia({ reducedMotion: "reduce" });
  await evilPage.clock.resume();

  // The other phone is still at the start: the cards turn one at a time,
  // and the words come only with the outcome.
  await expect(goodCard).toContainText("The cards turn over");
  await expect(goodCard.locator("[data-face='down']")).toHaveCount(3);
  // Jump the clock: each mark's timer fires once. runFor would also draw
  // every animation frame on the way, the full-motion scene in software:
  // 35 seconds for 1.1 on a CI runner, long enough for this phone's
  // socket to drop and come back, and a new socket's first view shows no
  // reveal (quest 3's card never came).
  await goodPage.clock.fastForward(700);
  await expect(goodCard.locator("[data-face='up']")).toHaveCount(1);
  await expect(goodCard.locator("[data-outcome]")).toHaveCount(0);
  await goodPage.clock.fastForward(1100);
  await expect(goodCard.locator("[data-face='up']")).toHaveCount(3);
  await expect(goodCard.locator("[data-outcome]")).toHaveCount(0);
  await goodPage.clock.fastForward(400);
  await expect(goodCard.locator("[data-outcome]")).toHaveText(
    "Quest failed.1 Fail card was played.Good 1, Evil 1",
  );
  await goodPage.clock.fastForward(1000);
  await expect(goodCard).toHaveAttribute("data-motion", "still");
  await goodPage.emulateMedia({ reducedMotion: "reduce" });
  await goodPage.clock.resume();

  for (const phone of phones) {
    await continueFrom(phone.scene, "[data-quest-reveal]");
  }

  // Quest 3. A reload during the reveal lands on its end, with no card.
  await voteOn([good, good2], "approve", { titles: true });
  await act(good, { type: "play_card", card: "success" });
  await act(good2, { type: "play_card", card: "success" });
  await expect(evilCard).toBeVisible(STAGE_TIMEOUT);
  await evilPage.reload();
  await expect(evilPage.locator("main[data-step='team_building']")).toBeVisible(
    STAGE_TIMEOUT,
  );
  await expect(evilCard).toHaveCount(0);
  await expect(
    evilPage.locator('[data-section="quests"] button.sl-disclosure__summary'),
  ).toContainText("Good 2, Evil 1");

  // The quest track after three results.
  expect(goodLinks, "Wren's phone reconnected, so it shows no reveal").toBe(0);
  await continueFrom(goodPage, "[data-quest-reveal]");
  const quests = goodPage.locator('[data-section="quests"]');
  const summary = quests.locator("button.sl-disclosure__summary");

  if ((await summary.getAttribute("aria-expanded")) !== "true") {
    await summary.click();
  }

  await expect(quests.locator(".sl-moon")).toHaveCount(5);
  expect(
    await quests
      .locator(".sl-moon")
      .evaluateAll((moons) => moons.map((m) => m.getAttribute("data-status"))),
  ).toEqual(["success", "fail", "success", "current", "upcoming"]);

  // Quest 4 succeeds: Good has three, and the game moves on to a phase not
  // drawn yet. The reveal plays first, then the holding panel. The Evil
  // phone leaves the vote's card open while the quest is played: that card
  // stays until Continue, the table keeps the quest's news back, and the
  // quest's reveal waits behind it.
  await voteOn([good, good2, good3], "approve", {
    titles: true,
    keepOpen: [evil],
  });
  const evilVote = evilPage.locator("[data-vote-reveal]");

  await expect(evilVote).toBeVisible(STAGE_TIMEOUT);

  for (const seat of [good, good2, good3]) {
    await act(seat, { type: "play_card", card: "success" });
  }

  expect((await now()).phase?.name).toBe("assassination");
  await expect(goodPage.locator("[data-quest-reveal]")).toBeVisible(
    STAGE_TIMEOUT,
  );
  await expect(evilVote).toBeVisible();
  await expect(evilPage.locator("[data-quest-reveal]")).toHaveCount(0);
  await expect(evilPage.locator("main")).toContainText(
    "The team goes on the quest.",
  );
  await expect(evilPage.locator("main")).not.toContainText("Good 3");
  await continueFrom(evilPage, "[data-vote-reveal]");

  for (const phone of phones) {
    const holding = phone.scene.locator("main[data-holding]");

    await expect(holding.locator("[data-quest-reveal]")).toHaveAttribute(
      "data-quest-reveal",
      "success",
      STAGE_TIMEOUT,
    );
    await expect(holding.locator("[data-outcome]")).toHaveText(
      "Quest succeeded.No Fail cards were played.Good 3, Evil 1",
    );
    await continueFrom(phone.scene, "[data-quest-reveal]");
    await expect(holding).toHaveText(
      "The game goes onThis part of the game isn’t ready yet. The next update finishes it.",
    );
  }
});
