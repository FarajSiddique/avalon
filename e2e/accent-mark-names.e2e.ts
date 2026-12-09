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

const ZOE_WITH_COMBINING_UMLAUT = "Zoë";
const JOSE_WITH_COMBINING_ACUTE = "José";

test("a name typed with separate accent marks joins as whole letters on room:join and on the join form, and then clashes with itself", async ({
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
  await field(guest, "Your name").fill(JOSE_WITH_COMBINING_ACUTE);
  await guest.getByRole("button", { name: "Join room" }).click();
  await expect(players(guest).filter({ hasText: "José (you)" })).toHaveCount(1);
  await expect(players(host.page).filter({ hasText: "José" })).toHaveCount(1);
  await expect(players(host.page)).toHaveCount(3);
});
