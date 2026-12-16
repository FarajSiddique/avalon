import { expect, test } from "@playwright/test";
import {
  continueFrom,
  continueFromAll,
  questTableKeeping,
  round,
} from "./quest-table";
import { closePlayers, holdClock, STAGE_TIMEOUT } from "./room-helpers";

test.afterEach(closePlayers);

test("a seat still on the last quest result when the host resets sees the end screen, then the lobby", async ({
  browser,
}) => {
  test.setTimeout(240_000);

  const { seats, phones, act, now, voteOn, confirmAll, evil, good, good2 } =
    await questTableKeeping(
      browser,
      { viewport: { width: 390, height: 844 } },
      (seat, all) =>
        seat === all[0] || seat === all.find((s) => s.good && s !== all[0]),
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

  const lateScene = late.scene;

  await expect(lateScene.locator("[data-quest-reveal]")).toBeVisible(
    STAGE_TIMEOUT,
  );
  await round(host.scene)
    .getByRole("button", { name: "Back to lobby" })
    .click(STAGE_TIMEOUT);
  await expect.poll(() => late.views.at(-1)?.stage).toBe("lobby");
  await expect(host.scene.locator("[data-stage-host]")).toHaveAttribute(
    "data-stage",
    "lobby",
    STAGE_TIMEOUT,
  );

  await lateScene.clock.resume();
  await continueFrom(lateScene, "[data-quest-reveal]");

  const verdict = lateScene.locator("[data-verdict]");

  await expect(verdict).toHaveAttribute("data-verdict", "evil", STAGE_TIMEOUT);
  await expect(verdict).toHaveAttribute("data-reason", "three_quests_failed");
  await expect(lateScene.locator("[data-tag] [data-role]")).toHaveCount(
    seats.length,
  );

  const onward = round(lateScene).getByRole("button", {
    name: "Back to lobby",
  });

  await expect(onward).toBeVisible();
  expect((await onward.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  await onward.click();
  await expect(lateScene.locator("[data-stage-host]")).toHaveAttribute(
    "data-stage",
    "lobby",
    STAGE_TIMEOUT,
  );
  await expect(lateScene.locator("[data-verdict]")).toHaveCount(0);
});
