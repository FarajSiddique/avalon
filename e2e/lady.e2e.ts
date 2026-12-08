import { expect, test } from "@playwright/test";
import { ROLES, type Role } from "../src/shared/roles";
import { closePlayers } from "./room-helpers";
import { startFiveSeatGame } from "./socket-table";

test.afterEach(closePlayers);

test("only the Lady's holder learns the answer, and everyone sees who examined whom", async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const table = await startFiveSeatGame(browser, {
    optionalRoles: [],
    ladyOfTheLake: true,
  });
  const { seats } = table;
  let view = table.started;
  const holderId = view.ladyHolderId ?? "";

  for (const seat of seats) {
    await expect.poll(() => seat.views.at(-1)?.ladyHolderId).toBe(holderId);
  }

  view = await table.winQuest(view);
  view = await table.winQuest(view);
  expect(view.phase?.name).toBe("lady");

  const holder = table.seatOf(holderId);
  const eligible = seats.filter((s) => s !== holder).map((s) => s.id);

  for (const seat of seats) {
    await expect
      .poll(() => seat.views.at(-1)?.phase)
      .toEqual({ name: "lady", holderId, eligibleIds: eligible });
  }

  const [other] = seats.filter((s) => s !== holder);

  if (!other) {
    throw new Error("no other seat");
  }

  expect(
    (await table.act(other.page, { type: "lady_examine", targetId: holderId }))
      .result,
  ).toMatchObject({ ok: false, error: { code: "NOT_ALLOWED" } });
  expect(
    (await table.act(holder.page, { type: "lady_examine", targetId: holderId }))
      .result,
  ).toMatchObject({ ok: false, error: { code: "INVALID_PAYLOAD" } });

  const target = table.seatOf(eligible[0] ?? "");
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the role came from that seat's own view
  const alignment = ROLES[target.role as Role].alignment;

  await table.move(holder.page, { type: "lady_examine", targetId: target.id });

  for (const seat of seats) {
    await expect.poll(() => seat.views.at(-1)?.ladyHolderId).toBe(target.id);
    const last = seat.views.at(-1);

    expect(last?.ladyLog).toEqual([{ holderId, targetId: target.id }]);
    expect(last?.phase?.name).toBe("team_building");
    expect(last?.you.ladyResults).toEqual(
      seat === holder ? [{ playerId: target.id, alignment }] : [],
    );

    if (seat !== holder) {
      expect(seat.views.flatMap((v) => v.you.ladyResults ?? [])).toEqual([]);
    }
  }

  expect(
    (
      await table.act(holder.page, {
        type: "lady_examine",
        targetId: target.id,
      })
    ).result,
  ).toMatchObject({ ok: false, error: { code: "NOT_ALLOWED" } });
});
