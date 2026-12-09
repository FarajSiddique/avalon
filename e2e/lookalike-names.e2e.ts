import { expect, test } from "@playwright/test";
import {
  closePlayers,
  createRoom,
  joinOnRawSocket,
  newPlayer,
  players,
} from "./room-helpers";

test.afterEach(closePlayers);

const HANGUL_FILLER = String.fromCodePoint(0x31_64);

test("a look-alike of a seated name is refused on room:join, and a different name in another script is seated", async ({
  browser,
}) => {
  const host = await newPlayer(browser);
  const code = await createRoom(host.page, "White Cloak");
  const guest = await newPlayer(browser);

  await guest.page.goto("/api/health");

  expect(await joinOnRawSocket(guest.page, code, "white cloαk")).toEqual({
    ok: false,
    code: "NAME_TAKEN",
  });
  expect(await joinOnRawSocket(guest.page, code, "White Clоak")).toEqual({
    ok: false,
    code: "NAME_TAKEN",
  });
  expect(await joinOnRawSocket(guest.page, code, "WΗITE CLOAK")).toEqual({
    ok: false,
    code: "NAME_TAKEN",
  });
  expect(
    await joinOnRawSocket(guest.page, code, `White Cloak${HANGUL_FILLER}`),
  ).toEqual({
    ok: false,
    code: "NAME_TAKEN",
  });
  expect(await joinOnRawSocket(guest.page, code, "Иван")).toEqual({
    ok: true,
    code: null,
  });
  await expect(players(host.page)).toHaveCount(2);
});
