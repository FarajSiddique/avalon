import { expect, test, type Browser, type Page } from "@playwright/test";
import {
  continueFromAll,
  questTableKeeping,
  round,
  type Phone,
} from "./quest-table";
import {
  closePlayers,
  holdClock,
  releaseClock,
  STAGE_TIMEOUT,
} from "./room-helpers";
import { reconnect, socketSwitch } from "./socket-switch";

test.afterEach(closePlayers);

async function lateOnLastResult(browser: Browser) {
  const { seats, phones, act, now, voteOn, confirmAll, evil, good, good2 } =
    await questTableKeeping(
      browser,
      { viewport: { width: 390, height: 844 } },
      (seat, all) =>
        seat === all[0] || seat === all.find((s) => s.good && s !== all[0]),
      {
        beforeStart: async (_host, players) => {
          for (const player of players) {
            await player.context.addInitScript(socketSwitch);
          }
        },
      },
    );
  const [host, late] = phones;

  if (!host || !late) {
    throw new Error("A host phone and a late phone");
  }

  await confirmAll();

  const teams = [[good], [good, good2], [good]];

  for (const [index, partners] of teams.entries()) {
    await voteOn([evil, ...partners], "approve");

    if (index === teams.length - 1) {
      await holdClock(late.scene);
    }

    await act(evil, { type: "play_card", card: "fail" });

    for (const partner of partners) {
      await act(partner, { type: "play_card", card: "success" });
    }

    await continueFromAll(
      phones.flatMap((phone) =>
        phone === host || index < 2 ? [phone.scene] : [],
      ),
      "[data-quest-reveal]",
    );
  }

  expect((await now()).phase?.name).toBe("game_over");
  await expect(late.scene.locator("[data-quest-reveal]")).toBeVisible(
    STAGE_TIMEOUT,
  );

  return { seats, host, late };
}

async function resetFrom(host: Phone, late: Phone): Promise<void> {
  await round(host.scene)
    .getByRole("button", { name: "Back to lobby" })
    .click(STAGE_TIMEOUT);
  await expect.poll(() => late.views.at(-1)?.stage).toBe("lobby");
  await expect(host.scene.locator("[data-stage-host]")).toHaveAttribute(
    "data-stage",
    "lobby",
    STAGE_TIMEOUT,
  );
}

async function endsThenLobby(page: Page, seats: number): Promise<void> {
  await releaseClock(page);
  await expect(page.locator("[data-quest-reveal]")).toHaveCount(
    0,
    STAGE_TIMEOUT,
  );

  const verdict = page.locator("[data-verdict]");

  await expect(verdict).toHaveAttribute("data-verdict", "evil", STAGE_TIMEOUT);
  await expect(verdict).toHaveAttribute("data-reason", "three_quests_failed");
  await expect(page.locator("[data-tag] [data-role]")).toHaveCount(seats);

  const onward = round(page).getByRole("button", {
    name: "Back to lobby",
  });

  await expect(onward).toBeVisible();
  expect((await onward.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  await onward.click();
  await expect(page.locator("[data-stage-host]")).toHaveAttribute(
    "data-stage",
    "lobby",
    STAGE_TIMEOUT,
  );
  await expect(page.locator("[data-verdict]")).toHaveCount(0);
}

test("a seat still on the last quest result when the host resets sees the end screen, then the lobby", async ({
  browser,
}) => {
  test.setTimeout(240_000);

  const { seats, host, late } = await lateOnLastResult(browser);

  await resetFrom(host, late);
  await endsThenLobby(late.scene, seats.length);
});

test("a seat on the last quest result keeps it through a reconnect, before and after the host resets", async ({
  browser,
}) => {
  test.setTimeout(240_000);

  const { seats, host, late } = await lateOnLastResult(browser);
  const card = late.scene.locator("[data-quest-reveal]");

  await reconnect(late.scene);
  await expect(card).toBeVisible();
  await expect(late.scene.locator("[data-verdict]")).toHaveCount(0);

  await resetFrom(host, late);
  await reconnect(late.scene);
  await expect(card).toBeVisible();
  await expect(late.scene.locator("[data-verdict]")).toHaveCount(0);

  await endsThenLobby(late.scene, seats.length);
});
