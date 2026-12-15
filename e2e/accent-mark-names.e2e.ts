import { expect, test } from "@playwright/test";
import {
  closePlayers,
  createRoom,
  field,
  joinOnRawSocket,
  newPlayer,
  onStage,
  players,
} from "./room-helpers";

test.afterEach(closePlayers);

const ZOE_WITH_COMBINING_UMLAUT = "Zoe\u0308";
const LONG_NAME_WITH_SEPARATE_MARKS = "Ramo\u0301n Nun\u0303ez Pen\u0303a";

test("a name typed with separate accent marks joins as whole letters on room:join and on the join form, counts its length after joining, and then clashes with itself", async ({
  browser,
}) => {
  const host = await newPlayer(browser);
  const code = await createRoom(host.page, "Wren");
  const raw = await newPlayer(browser);

  await raw.page.goto("/api/health");

  expect(
    await joinOnRawSocket(raw.page, code, ZOE_WITH_COMBINING_UMLAUT),
  ).toEqual({ ok: true, code: null });
  await expect(players(host.page).filter({ hasText: "Zoë" })).toHaveCount(1);

  for (const again of [ZOE_WITH_COMBINING_UMLAUT, "Zoë"]) {
    expect(await joinOnRawSocket(raw.page, code, again)).toEqual({
      ok: false,
      code: "NAME_TAKEN",
    });
  }

  const guest = (await newPlayer(browser)).page;

  await guest.goto(`/room/${code}`);
  await onStage(guest, "lobby");
  const name = field(guest, "Your name");

  await name.fill("Abcdefghijklmnopq");
  await guest.getByRole("button", { name: "Join room" }).click();
  await expect(
    guest.getByRole("alert").filter({ hasText: "Use 16 characters or fewer." }),
  ).toBeVisible();

  expect(LONG_NAME_WITH_SEPARATE_MARKS).toHaveLength(19);
  await name.fill(LONG_NAME_WITH_SEPARATE_MARKS);
  await guest.getByRole("button", { name: "Join room" }).click();
  await expect(
    players(guest).filter({ hasText: "Ramón Nuñez Peña (you)" }),
  ).toHaveCount(1);
  await expect(
    players(host.page).filter({ hasText: "Ramón Nuñez Peña" }),
  ).toHaveCount(1);
  await expect(players(host.page)).toHaveCount(3);
});
