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

const HANGUL_FILLER = String.fromCodePoint(0x31_64);
const HALFWIDTH_FILLER = String.fromCodePoint(0xff_a0);

test("a name made only of invisible fillers is refused on room:join and on the join form, and real names in any script still join", async ({
  browser,
}) => {
  const host = await newPlayer(browser);
  const code = await createRoom(host.page, "Wren");
  const raw = await newPlayer(browser);

  await raw.page.goto("/api/health");

  for (const blank of [
    HANGUL_FILLER,
    `${HANGUL_FILLER}${HALFWIDTH_FILLER}`,
    `${HANGUL_FILLER} ${HANGUL_FILLER}`,
  ]) {
    expect(await joinOnRawSocket(raw.page, code, blank)).toEqual({
      ok: false,
      code: "INVALID_PAYLOAD",
    });
  }

  expect(await joinOnRawSocket(raw.page, code, "한별")).toEqual({
    ok: true,
    code: null,
  });

  const guest = (await newPlayer(browser)).page;

  await guest.goto(`/room/${code}`);
  await onStage(guest, "lobby");
  const name = field(guest, "Your name");

  await name.fill(HANGUL_FILLER);
  await guest.getByRole("button", { name: "Join room" }).click();
  await expect(
    guest.getByRole("alert").filter({ hasText: "That name is not valid." }),
  ).toBeVisible();

  await name.fill("Zoë");
  await guest.getByRole("button", { name: "Join room" }).click();
  await expect(players(guest).filter({ hasText: "Zoë (you)" })).toHaveCount(1);
  await expect(players(host.page)).toHaveCount(3);
});
