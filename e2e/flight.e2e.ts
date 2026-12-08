import { expect, test, type Page } from "@playwright/test";
import {
  STAGE_TIMEOUT,
  closePlayers,
  field,
  newPlayer,
  onStage,
  openLanding,
} from "./room-helpers";

test.afterEach(closePlayers);

test.use({ viewport: { width: 1440, height: 900 } });

async function watchStage(page: Page): Promise<void> {
  await page.addInitScript(() => {
    new MutationObserver(() => {
      const root = document.documentElement;
      const phase = document
        .querySelector("[data-stage-host]")
        ?.getAttribute("data-stage");

      if (phase && !root.dataset.phases?.endsWith(` ${phase}`)) {
        root.dataset.phases = `${root.dataset.phases ?? ""} ${phase}`;
      }
    }).observe(document, {
      attributes: true,
      attributeFilter: ["data-stage"],
      subtree: true,
    });
  });
}

async function markHost(page: Page): Promise<void> {
  await page
    .locator("[data-stage-host]")
    .evaluate((el) => el.setAttribute("data-test-mark", "landing"));
}

const phases = (page: Page) =>
  page.evaluate(() => document.documentElement.dataset.phases ?? "");

async function expectSameStage(page: Page): Promise<void> {
  await expect(page.locator("[data-stage-host] canvas")).toHaveCount(1);
  await expect(page.locator("[data-stage-host]")).toHaveAttribute(
    "data-test-mark",
    "landing",
  );
}

test.describe("with full motion", () => {
  test.use({ reducedMotion: "no-preference" });

  test("creating a room flies into the lobby on one stage", async ({
    page,
  }) => {
    await watchStage(page);
    await openLanding(page);
    await markHost(page);
    await field(page, "Your name").fill("Wren");
    await page.getByRole("button", { name: "Create a room" }).click();
    await expect(page.getByTestId("room-code")).toHaveText(/^[A-Z]{4}$/);
    await onStage(page, "lobby");
    expect(await phases(page)).toMatch(/hero.* flying.* lobby$/);
    await expectSameStage(page);
  });

  test("joining by code flies to the join form with the table behind", async ({
    browser,
    page,
  }) => {
    const { page: host } = await newPlayer(browser, {
      reducedMotion: "reduce",
    });

    await openLanding(host);
    await field(host, "Your name").fill("Wren");
    await host.getByRole("button", { name: "Create a room" }).click();
    await onStage(host, "lobby");
    const code = await host.getByTestId("room-code").innerText();

    await watchStage(page);
    await openLanding(page);
    await markHost(page);
    await field(page, "Have a room code?").fill(code);
    await page.getByRole("button", { name: "Join", exact: true }).click();
    await expect(field(page, "Your name")).toBeVisible(STAGE_TIMEOUT);
    await onStage(page, "lobby");
    expect(await phases(page)).toMatch(/hero.* flying.* lobby$/);
    await expectSameStage(page);
  });
});

test("with reduced motion the camera cuts to the lobby", async ({ page }) => {
  await watchStage(page);
  await openLanding(page);
  await markHost(page);
  await field(page, "Your name").fill("Wren");
  await page.getByRole("button", { name: "Create a room" }).click();
  await onStage(page, "lobby");
  expect(await phases(page)).not.toContain("flying");
  await expectSameStage(page);
});
