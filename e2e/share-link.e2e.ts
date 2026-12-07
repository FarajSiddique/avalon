import { expect, test, type Browser, type Page } from "@playwright/test";
import {
  closePlayers,
  createRoom,
  field,
  newPlayer,
  onStage,
  players,
} from "./room-helpers";

/**
 * The lobby's room badge sends the room's link, not only its code: copied on
 * a computer, through the share sheet on a phone, copied when that fails.
 */

test.afterEach(closePlayers);

const CLIPBOARD = ["clipboard-read", "clipboard-write"];

const PHONE = {
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
  permissions: CLIPBOARD,
};

/** Give the page a share sheet that records each link and then succeeds or fails. */
async function fakeShareSheet(page: Page, outcome: "share" | "refuse") {
  const shared: Array<string> = [];

  await page.exposeFunction("__recordShare", (url: string) => {
    shared.push(url);
  });
  // A string, so it runs as is in the page.
  await page.addInitScript({
    content: `Object.defineProperty(Navigator.prototype, "share", {
      configurable: true,
      value: async (data) => {
        await window.__recordShare(data.url);
        ${outcome === "refuse" ? 'throw new DOMException("No share", "NotAllowedError");' : ""}
      },
    });`,
  });

  return shared;
}

const clipboard = (page: Page) =>
  page.evaluate(() => navigator.clipboard.readText());

/** The link opens the join form for that room in a fresh context, and joins. */
async function joinFromLink(browser: Browser, link: string, code: string) {
  const { page } = await newPlayer(browser);

  await page.goto(link);
  await onStage(page, "lobby");
  await expect(page.getByTestId("room-code")).toHaveText(code);
  await field(page, "Your name").fill("Ansel");
  await page.getByRole("button", { name: "Join room" }).click();
  await expect(players(page).filter({ hasText: "Ansel (you)" })).toHaveCount(1);
}

test("Copy puts the room's link on the clipboard, and the link joins", async ({
  browser,
}) => {
  const host = await newPlayer(browser, { permissions: CLIPBOARD });
  const code = await createRoom(host.page, "Wren");
  const link = `${new URL(host.page.url()).origin}/room/${code}`;

  await host.page.getByRole("button", { name: "Copy room link" }).click();
  await expect(host.page.getByRole("button", { name: "Copied" })).toBeVisible();
  expect(await clipboard(host.page)).toBe(link);

  await joinFromLink(browser, link, code);
  await expect(players(host.page)).toHaveCount(2);
});

test("a phone shares the link through the share sheet", async ({ browser }) => {
  const host = await newPlayer(browser, PHONE);
  const shared = await fakeShareSheet(host.page, "share");
  const code = await createRoom(host.page, "Wren");
  const link = `${new URL(host.page.url()).origin}/room/${code}`;

  await host.page.getByRole("button", { name: "Share room link" }).click();
  await expect(host.page.getByRole("button", { name: "Shared" })).toBeVisible();
  expect(shared).toEqual([link]);

  const [sent] = shared;

  await joinFromLink(browser, sent ?? "", code);
});

test("a phone copies the link when the share sheet fails", async ({
  browser,
}) => {
  const host = await newPlayer(browser, PHONE);
  const shared = await fakeShareSheet(host.page, "refuse");
  const code = await createRoom(host.page, "Wren");
  const link = `${new URL(host.page.url()).origin}/room/${code}`;

  await host.page.getByRole("button", { name: "Share room link" }).click();
  await expect(host.page.getByRole("button", { name: "Copied" })).toBeVisible();
  expect(shared).toEqual([link]);
  expect(await clipboard(host.page)).toBe(link);
});

test("a refused copy says so, shows the link, and the next tap copies", async ({
  browser,
}) => {
  const host = await newPlayer(browser, PHONE);

  await fakeShareSheet(host.page, "refuse");
  const code = await createRoom(host.page, "Wren");
  const link = `${new URL(host.page.url()).origin}/room/${code}`;
  // Refuse clipboard writes, as Safari does once a failed share spent the tap.
  const cdp = await host.context.newCDPSession(host.page);
  const { targetInfo } = await cdp.send("Target.getTargetInfo");
  const setClipboard = (setting: "denied" | "granted") =>
    cdp.send("Browser.setPermission", {
      browserContextId: targetInfo.browserContextId,
      origin: new URL(link).origin,
      permission: { name: "clipboard-write" },
      setting,
    });

  await setClipboard("denied");
  await host.page.getByRole("button", { name: "Share room link" }).click();
  const status = host.page
    .getByRole("status")
    .filter({ hasText: "Couldn’t copy" });

  await expect(status).toBeVisible();
  await expect(status).toContainText(link);
  await expect(host.page.getByRole("button", { name: "Copied" })).toHaveCount(
    0,
  );

  // The next tap copies straight away, without the share sheet.
  await setClipboard("granted");
  await host.page.getByRole("button", { name: "Copy room link" }).click();
  await expect(host.page.getByRole("button", { name: "Copied" })).toBeVisible();
  await expect(status).toHaveCount(0);
  expect(await clipboard(host.page)).toBe(link);
});
