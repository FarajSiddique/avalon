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
