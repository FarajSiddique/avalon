import { expect, type Page } from "@playwright/test";

export const menuButton = (page: Page) => page.locator("[data-game-menu]");

export const menu = (page: Page) =>
  page.getByRole("dialog", { name: "Menu", exact: true });

export const endRow = (page: Page) =>
  menu(page).getByRole("button", { name: "End game", exact: true });

export const rulesRow = (page: Page) =>
  menu(page).getByRole("button", { name: "Rules", exact: true });

export const guide = (page: Page) =>
  page.getByRole("dialog", { name: "How to play" });

export async function openMenu(page: Page): Promise<void> {
  await menuButton(page).click();
  await expect(menu(page)).toBeVisible();
}
