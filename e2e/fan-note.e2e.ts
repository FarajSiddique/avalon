import { expect, test, type Page } from "@playwright/test";
import { closePlayers, openLanding } from "./room-helpers";

test.afterEach(closePlayers);

const about = (page: Page) => page.getByRole("button", { name: "About" });

const sheet = (page: Page) =>
  page.getByRole("dialog", { name: "Made for the love of the game" });

test("the landing says it is fan-made and not affiliated with the publishers", async ({
  page,
}) => {
  await openLanding(page);

  await expect(
    page.getByText(
      "Fan-made and non-commercial. Not affiliated with the publishers.",
    ),
  ).toBeVisible();
  await expect(about(page)).toBeVisible();
  await expect(sheet(page)).toBeHidden();
});

test("About opens the full note, and Escape closes it back onto About", async ({
  page,
}) => {
  await openLanding(page);
  await about(page).click();

  await expect(sheet(page)).toBeVisible();
  await expect(sheet(page)).toContainText(
    "not affiliated with or endorsed by the official publishers",
  );
  await expect(
    sheet(page).getByRole("button", { name: "Back to the fire" }),
  ).toBeFocused();

  await page.keyboard.press("Escape");

  await expect(sheet(page)).toBeHidden();
  await expect(about(page)).toBeFocused();
});

test("the note closes from its button and from a tap outside it", async ({
  page,
}) => {
  await openLanding(page);

  await about(page).click();
  await sheet(page).getByRole("button", { name: "Back to the fire" }).click();
  await expect(sheet(page)).toBeHidden();

  await about(page).click();
  await expect(sheet(page)).toBeVisible();
  await page.mouse.click(8, 8);
  await expect(sheet(page)).toBeHidden();
});

test("About is a full touch target on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openLanding(page);

  const box = await about(page).boundingBox();

  expect(box?.width).toBeGreaterThanOrEqual(44);
  expect(box?.height).toBeGreaterThanOrEqual(44);
});
