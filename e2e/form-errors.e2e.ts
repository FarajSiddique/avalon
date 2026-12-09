import { expect, test, type Page } from "@playwright/test";
import {
  closePlayers,
  createRoom,
  field,
  newPlayer,
  onStage,
  openLanding,
  players,
} from "./room-helpers";

test.afterEach(closePlayers);

const alert = (page: Page, text: string) =>
  page.getByRole("alert").filter({ hasText: text });

test("an empty name on Create shows the app's own error and stays on the landing", async ({
  page,
}) => {
  await openLanding(page);
  const name = field(page, "Your name");

  await expect(name).toHaveAttribute("autocomplete", "off");
  await expect(name).toHaveAttribute("name", "table-name");
  await page.getByRole("button", { name: "Create a room" }).click();

  await expect(alert(page, "Enter your name first.")).toBeVisible();
  await expect(name).toHaveAttribute("aria-invalid", "true");
  await expect(name).toBeFocused();
  await onStage(page, "hero");

  await name.pressSequentially("A");
  await expect(alert(page, "Enter your name first.")).toHaveCount(0);
  await expect(name).toHaveAttribute("aria-invalid", "false");
});

test("an empty code on Join shows the app's own error and stays on the landing", async ({
  page,
}) => {
  await openLanding(page);
  const code = field(page, "Have a room code?");

  await page.getByRole("button", { name: "Join", exact: true }).click();

  await expect(alert(page, "A room code is 4 letters.")).toBeVisible();
  await expect(code).toHaveAttribute("aria-invalid", "true");
  await expect(code).toBeFocused();
  await onStage(page, "hero");

  await code.pressSequentially("K");
  await expect(alert(page, "A room code is 4 letters.")).toHaveCount(0);
  await expect(code).toHaveAttribute("aria-invalid", "false");
});

test("an empty name on Join room shows the app's own error, then a name joins", async ({
  page,
  browser,
}) => {
  const code = await createRoom(page, "Arthur");
  const guest = (await newPlayer(browser)).page;

  await guest.goto(`/room/${code}`);
  await onStage(guest, "lobby");
  const name = field(guest, "Your name");

  await expect(name).toHaveAttribute("autocomplete", "off");
  await expect(name).toHaveAttribute("name", "table-name");
  await guest.getByRole("button", { name: "Join room" }).click();

  await expect(alert(guest, "Enter your name first.")).toBeVisible();
  await expect(name).toHaveAttribute("aria-invalid", "true");
  await expect(name).toBeFocused();
  await expect(players(page)).toHaveCount(1);

  await name.fill("Gawain");
  await expect(alert(guest, "Enter your name first.")).toHaveCount(0);
  await guest.getByRole("button", { name: "Join room" }).click();
  await expect(players(guest).filter({ hasText: "Gawain (you)" })).toHaveCount(
    1,
  );
});

test("a malformed name on Create is marked on the field and clears on edit", async ({
  page,
}) => {
  await openLanding(page);
  const name = field(page, "Your name");

  await name.fill("!!!");
  await page.getByRole("button", { name: "Create a room" }).click();

  await expect(alert(page, "That name is not valid.")).toBeVisible();
  await expect(name).toHaveAttribute("aria-invalid", "true");
  await expect(name).toBeFocused();
  await onStage(page, "hero");

  await name.fill("Wren");
  await expect(alert(page, "That name is not valid.")).toHaveCount(0);
  await expect(name).toHaveAttribute("aria-invalid", "false");
});

test("on Join room a malformed or taken name is marked, and editing clears it for good", async ({
  page,
  browser,
}) => {
  const code = await createRoom(page, "Arthur");
  const guest = (await newPlayer(browser)).page;
  const join = guest.getByRole("button", { name: "Join room" });

  await guest.goto(`/room/${code}`);
  await onStage(guest, "lobby");
  const name = field(guest, "Your name");

  await name.fill("!!!");
  await join.click();
  await expect(alert(guest, "That name is not valid.")).toBeVisible();
  await expect(name).toHaveAttribute("aria-invalid", "true");
  await expect(name).toBeFocused();

  await name.fill("Arthur");
  await expect(alert(guest, "That name is not valid.")).toHaveCount(0);
  await join.click();
  await expect(
    alert(guest, "Someone in the room has that name."),
  ).toBeVisible();
  await expect(name).toHaveAttribute("aria-invalid", "true");

  await name.fill("");
  await expect(alert(guest, "Someone in the room has that name.")).toHaveCount(
    0,
  );
  await join.click();
  await expect(alert(guest, "Enter your name first.")).toBeVisible();

  await name.pressSequentially("Gawain");
  await expect(guest.getByRole("alert").filter({ hasText: /\S/ })).toHaveCount(
    0,
  );
  await expect(name).toHaveAttribute("aria-invalid", "false");
  await join.click();
  await expect(players(guest).filter({ hasText: "Gawain (you)" })).toHaveCount(
    1,
  );
});

test("a taken-name reply that lands after the name was edited stays hidden", async ({
  page,
  browser,
}) => {
  const code = await createRoom(page, "Arthur");
  const guest = (await newPlayer(browser)).page;
  const held: Array<() => void> = [];

  await guest.routeWebSocket(/\/api\/socket\//, (client) => {
    const server = client.connectToServer();

    server.onMessage((frame) => {
      if (
        typeof frame === "string" &&
        frame.includes("Someone in the room has that name.")
      ) {
        held.push(() => client.send(frame));

        return;
      }

      client.send(frame);
    });
  });
  await guest.goto(`/room/${code}`);
  await onStage(guest, "lobby");
  const name = field(guest, "Your name");
  const taken = alert(guest, "Someone in the room has that name.");

  await name.fill("Arthur");
  await guest.getByRole("button", { name: "Join room" }).click();
  await expect.poll(() => held.length).toBe(1);
  await name.fill("Gawain");
  held[0]?.();
  await expect(taken).toHaveCount(0);
  await expect(name).toHaveAttribute("aria-invalid", "false");
  await guest.waitForTimeout(500);
  await expect(taken).toHaveCount(0);
  await expect(name).toHaveAttribute("aria-invalid", "false");
});
