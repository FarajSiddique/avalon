import { expect, test, type Page } from "@playwright/test";
import { seatKey } from "../src/client/session";
import {
  closePlayers,
  createRoom,
  field,
  joinRoom,
  newPlayer,
  onStage,
  players,
} from "./room-helpers";

/**
 * Kick, leave and rejoin in the lobby (issues 17 and 78), through the real Worker and
 * room object. Each player is a separate browser context, like a phone.
 */

// Close the players' contexts even when a test fails. Only the ones
// `newPlayer` made, so Playwright's own fixtures are left alone.
test.afterEach(closePlayers);

async function kick(host: Page, name: string) {
  await host.getByRole("button", { name: `Remove ${name}` }).click();
  await host
    .getByRole("group", { name: `Remove ${name}?` })
    .getByRole("button", { name: "Remove" })
    .click();
}

async function leave(page: Page) {
  await page.getByRole("button", { name: "Leave room" }).click();
  await page
    .getByRole("group", { name: "Leave the room?" })
    .getByRole("button", { name: "Leave" })
    .click();
}

/**
 * The landing page, where Create and Join are. Its form waits for the stage,
 * which can take a while when several browsers load the scene at once.
 */
async function expectHome(page: Page) {
  await expect(page.getByRole("button", { name: "Create a room" })).toBeVisible(
    { timeout: 30_000 },
  );
}

/** The removed notice, with one way out and no way back in. */
async function expectRemoved(page: Page) {
  const notice = page.getByRole("main").getByRole("alert");

  await expect(notice).toContainText("The host removed you from this room.");
  await expect(notice.getByRole("link")).toHaveText(["Back to home"]);
  await expect(notice.getByRole("button")).toHaveCount(0);
}

test("the host kicks a connected player, whose browser stays out of that room", async ({
  browser,
}) => {
  const host = await newPlayer(browser);
  const guest = await newPlayer(browser);
  const code = await createRoom(host.page, "Wren");

  await joinRoom(guest.page, code, "Ansel");
  await expect(players(host.page)).toHaveCount(2);

  // Only the host sees remove buttons, and never for their own seat.
  await expect(guest.page.getByRole("button", { name: /^Remove/ })).toHaveCount(
    0,
  );
  await expect(
    host.page.getByRole("button", { name: "Remove Wren" }),
  ).toHaveCount(0);

  // Cancel keeps the seat.
  await host.page.getByRole("button", { name: "Remove Ansel" }).click();
  await host.page.getByRole("button", { name: "Cancel" }).click();
  await expect(players(host.page)).toHaveCount(2);

  await kick(host.page, "Ansel");
  await expect(players(host.page)).toHaveCount(1);
  await expectRemoved(guest.page);
  expect(
    await guest.page.evaluate(
      (key) => window.localStorage.getItem(key),
      seatKey(code),
    ),
  ).toBeNull();

  // The same link in the same browser shows the notice, not the join form.
  await guest.page.goto(`/room/${code}`);
  await expectRemoved(guest.page);
  await expect(field(guest.page, "Your name")).toHaveCount(0);

  // Other rooms are unaffected.
  const other = await createRoom(guest.page, "Ansel");

  expect(other).not.toBe(code);

  // The room keeps no ban: another browser can take the same name, and the
  // new seat goes at the end.
  const fresh = await newPlayer(browser);

  await joinRoom(fresh.page, code, "Ansel");
  await expect(players(host.page)).toHaveCount(2);
  await expect(players(fresh.page).nth(1)).toContainText("Ansel (you)");

  // Back to home leaves the notice.
  await guest.page.goto(`/room/${code}`);
  await expectRemoved(guest.page);
  await guest.page.getByRole("link", { name: "Back to home" }).click();
  await expectHome(guest.page);
});

test("a seat kicked while away finds the join form when it wakes", async ({
  browser,
}) => {
  const host = await newPlayer(browser);
  const guest = await newPlayer(browser);
  const code = await createRoom(host.page, "Wren");

  await joinRoom(guest.page, code, "Ansel");
  await guest.page.close();
  await expect(players(host.page).nth(1)).toHaveAttribute(
    "data-connected",
    "false",
  );

  await kick(host.page, "Ansel");
  await expect(players(host.page)).toHaveCount(1);

  const woke = await guest.context.newPage();

  await woke.goto(`/room/${code}`);
  await onStage(woke, "lobby");
  await expect(field(woke, "Your name")).toBeVisible();
  await expect(
    woke.getByRole("main").getByRole("alert").filter({ hasText: /./ }),
  ).toContainText("That seat no longer exists");
});

test("leaving closes every tab of that seat and goes home", async ({
  browser,
}) => {
  const host = await newPlayer(browser);
  const guest = await newPlayer(browser);
  const code = await createRoom(host.page, "Wren");

  await joinRoom(guest.page, code, "Ansel");
  const secondTab = await guest.context.newPage();

  await secondTab.goto(`/room/${code}`);
  await onStage(secondTab, "lobby");
  await expect(players(secondTab).nth(1)).toContainText("Ansel (you)");

  // Stay keeps the seat.
  await guest.page.getByRole("button", { name: "Leave room" }).click();
  await guest.page.getByRole("button", { name: "Stay" }).click();
  await expect(players(host.page)).toHaveCount(2);

  await leave(guest.page);
  await expectHome(guest.page);
  await expectHome(secondTab);
  await expect(players(host.page)).toHaveCount(1);

  // The name is free at once.
  const other = await newPlayer(browser);

  await joinRoom(other.page, code, "Ansel");
  await expect(players(host.page)).toHaveCount(2);
});

test("a leaving host hands over at once, and the last seat out ends the room", async ({
  browser,
}) => {
  const wren = await newPlayer(browser);
  const ansel = await newPlayer(browser);
  const mira = await newPlayer(browser);
  const code = await createRoom(wren.page, "Wren");

  await joinRoom(ansel.page, code, "Ansel");
  await joinRoom(mira.page, code, "Mira");

  // Ansel is away, so host skips to the next connected seat: Mira.
  await ansel.page.close();
  await expect(players(wren.page).nth(1)).toHaveAttribute(
    "data-connected",
    "false",
  );

  await leave(wren.page);
  await expectHome(wren.page);
  await expect(players(mira.page)).toHaveCount(2);
  await expect(players(mira.page).nth(1)).toContainText("Host");
  await expect(
    mira.page.getByRole("button", { name: "Remove Ansel" }),
  ).toBeVisible();

  await kick(mira.page, "Ansel");
  await expect(players(mira.page)).toHaveCount(1);

  await leave(mira.page);
  await expectHome(mira.page);

  const late = await newPlayer(browser);

  await late.page.goto(`/room/${code}`);
  await onStage(late.page, "lobby");
  await expect(late.page.getByRole("main").getByRole("alert")).toContainText(
    "does not exist",
  );
});
