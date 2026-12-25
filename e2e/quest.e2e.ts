import { expect, test, type Page } from "@playwright/test";
import {
  closePlayers,
  holdClock,
  holdSeat,
  releaseClock,
  STAGE_TIMEOUT,
} from "./room-helpers";
import {
  continueFrom,
  continueFromAll,
  expectTurnTitle,
  questTable,
  round,
} from "./quest-table";

test.afterEach(closePlayers);

async function expectPlayedAndLocked(page: Page): Promise<void> {
  const hand = round(page).locator("[data-hand]");

  await expect(hand).toHaveAttribute("data-hand", "played");
  await expect(hand).toHaveText("Your card is played and locked.");
  await expect(page.locator(".sl-card")).toHaveCount(0);
  await expect(round(page).locator("[data-step-panel]")).not.toContainText(
    /Success|Fail/,
  );
}

test("a five-player game to three quest results and the assassination", async ({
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

  for (const phone of phones) {
    await expectTurnTitle(phone.scene, "Your role");
  }

  await confirmAll();
  expect((await now()).phase?.name).toBe("team_building");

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

  await expect(goodHand).toHaveAttribute("data-hand", "closed");
  await expect(goodHand).toContainText("Make sure no one can see your screen.");
  await expect(goodPage.locator(".sl-card")).toHaveCount(0);

  await goodHand.getByRole("button", { name: "Show my cards" }).click();
  await expect(goodHand).toHaveAttribute("data-hand", "open");
  await expect(
    goodHand.getByRole("button", { name: "Success", exact: true }),
  ).toBeEnabled();
  await expect(goodHand.getByRole("button", { name: /^Fail/ })).toBeDisabled();
  await expect(goodHand).toContainText("Good players can only play Success.");

  await expectTurnTitle(goodPage, "Your quest card");
  await expect(goodHand).toHaveAttribute("data-hand", "closed");

  await expect(round(evilPage)).toContainText("The team is choosing");
  await expect(round(evilPage).locator("[data-hand]")).toHaveCount(0);
  await expect(round(evilPage).locator("[data-waiting]")).toHaveText(
    `0 of 2 have played. Waiting for ${good.name} and ${good2.name}.`,
  );
  await expectTurnTitle(evilPage, null);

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

  await Promise.all(
    phones.map(async (phone) => {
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
    }),
  );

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

  expect(await goodHand.innerHTML()).toBe(await evilHand.innerHTML());

  let goodLinks = 0;

  goodPage.on("websocket", () => {
    goodLinks += 1;
  });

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

  await evilPage.getByRole("button", { name: "Skip" }).click();
  await expect(evilCard).toHaveAttribute("data-motion", "still");
  await expect(evilCard.locator("[data-face='up']")).toHaveCount(3);
  await expect(evilCard.locator("[data-outcome]")).toHaveText(
    "Quest failed.1 Fail card was played.Good 1, Evil 1",
  );
  await evilPage.emulateMedia({ reducedMotion: "reduce" });
  await releaseClock(evilPage);

  await expect(goodCard).toContainText("The cards turn over");
  await expect(goodCard.locator("[data-face='down']")).toHaveCount(3);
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
  await releaseClock(goodPage);

  await continueFromAll(
    phones.map((phone) => phone.scene),
    "[data-quest-reveal]",
  );

  await voteOn([good, good2], "approve", { titles: true });
  await holdClock(goodPage);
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

  expect(goodLinks, "Wren's phone reconnected, so it shows no reveal").toBe(0);
  await expect(goodCard).toBeVisible();
  await releaseClock(goodPage);
  await expect(goodCard).toHaveCount(0, STAGE_TIMEOUT);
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

  await holdClock(evilPage);
  await voteOn([good, good2, good3], "approve", {
    titles: true,
    keepOpen: [evil],
  });
  const evilVote = evilPage.locator("[data-vote-reveal]");

  await expect(evilVote).toBeVisible(STAGE_TIMEOUT);

  for (const phone of phones) {
    if (phone.scene !== evilPage) {
      await holdClock(phone.scene);
    }
  }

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
  await evilPage.clock.fastForward(5000);
  await expect(evilVote).toHaveCount(0);

  await Promise.all(
    phones.map(async (phone) => {
      const card = phone.scene.locator("[data-quest-reveal]");

      await expect(card).toHaveAttribute(
        "data-quest-reveal",
        "success",
        STAGE_TIMEOUT,
      );
      await expect(card.locator("[data-outcome]")).toHaveText(
        "Quest succeeded.No Fail cards were played.Good 3, Evil 1",
      );
      await releaseClock(phone.scene);
      await continueFrom(phone.scene, "[data-quest-reveal]");
      await expect(
        phone.scene.locator("main[data-step='assassination']"),
      ).toBeVisible(STAGE_TIMEOUT);
    }),
  );
});
