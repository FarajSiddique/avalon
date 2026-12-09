import { expect, test } from "@playwright/test";
import {
  closePlayers,
  createRoom,
  newPlayer,
  players,
  seatOnPlainPage,
  sendRequest,
} from "./room-helpers";

test.afterEach(closePlayers);

test("lobby intents on a raw socket still land, and the lobby stays open", async ({
  browser,
}) => {
  const host = await newPlayer(browser);
  const code = await createRoom(host.page, "Wren");
  const guest = await newPlayer(browser);
  const { page } = await seatOnPlainPage(
    guest.context,
    code,
    "room:join",
    "Ansel",
  );

  await expect(players(host.page)).toHaveCount(2);

  for (const ready of [true, false, true]) {
    const { result, view } = await sendRequest(page, code, "lobby:ready", {
      ready,
    });

    expect(result?.ok).toBe(true);
    expect(view?.stage).toBe("lobby");
    expect(view?.players.find((p) => p.name === "Ansel")?.ready).toBe(ready);
  }

  await expect(players(host.page).filter({ hasText: "Ansel" })).toHaveCount(1);
  await expect(host.page.getByRole("alert")).toHaveCount(0);
});
