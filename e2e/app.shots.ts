import { mkdirSync } from "node:fs";
import path from "node:path";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { drawFrames } from "./frames";
import { holdJoinAnswer } from "./hold-join";
import { pickLook } from "./look-helpers";
import { SEAT_KEY_PREFIX } from "../src/client/storage-keys";
import { withoutWebGL } from "./no-webgl";

const OUT = path.join(
  import.meta.dirname,
  "..",
  "docs",
  "design",
  "screenshots",
  "app",
);

const VIEWPORTS = [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
] as const;

const STAGE_TIMEOUT = { timeout: 90_000 };

function watchErrors(page: Page): Array<string> {
  const errors: Array<string> = [];

  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") {
      errors.push(message.text());
    }
  });

  return errors;
}

async function capture(
  page: Page,
  name: string,
  width: number,
  { fullPage = true } = {},
) {
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );

  expect(overflow, "horizontal overflow in px").toBeLessThanOrEqual(0);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(1000);
  mkdirSync(OUT, { recursive: true });
  await page.screenshot({
    path: path.join(OUT, `${name}-${width}.jpg`),
    type: "jpeg",
    quality: 82,
    fullPage,
  });
}

for (const viewport of VIEWPORTS) {
  test.describe(`app ${viewport.width}`, () => {
    const options = {
      viewport,
      deviceScaleFactor: viewport.width < 600 ? 2 : 1,
      hasTouch: false,
      permissions: ["clipboard-read", "clipboard-write"],
    };

    test.use(options);

    async function guestPage(browser: Browser): Promise<Page> {
      const context = await browser.newContext({
        ...options,
        reducedMotion: "reduce",
      });

      return context.newPage();
    }

    test("01-landing", { tag: "@landing" }, async ({ page }) => {
      test.setTimeout(180_000);
      const errors = watchErrors(page);

      await page.goto("/");
      const stage = page.locator("[data-stage-host]");

      await expect(stage.locator("canvas")).toHaveCount(1, STAGE_TIMEOUT);
      await expect(stage).toHaveAttribute("data-stage", "hero", STAGE_TIMEOUT);
      await capture(page, "01-landing", viewport.width);
      expect(errors, "console errors").toEqual([]);
    });

    test("01-landing errors", { tag: "@landing" }, async ({ page }) => {
      test.setTimeout(180_000);
      await page.goto("/");
      const stage = page.locator("[data-stage-host]");

      await expect(stage).toHaveAttribute("data-stage", "hero", STAGE_TIMEOUT);
      await page.getByRole("button", { name: "Create a room" }).click();
      await expect(page.getByText("Enter your name first.")).toBeVisible();
      await capture(page, "01-landing-name-missing", viewport.width);

      await page.reload();
      await expect(stage).toHaveAttribute("data-stage", "hero", STAGE_TIMEOUT);
      await page.getByRole("button", { name: "Join", exact: true }).click();
      await expect(page.getByText("A room code is 4 letters.")).toBeVisible();
      await capture(page, "01-landing-code-missing", viewport.width);
    });

    test("01-landing-big-screen", { tag: "@landing" }, async ({ page }) => {
      test.setTimeout(180_000);
      const errors = watchErrors(page);

      await page.goto("/");
      const stage = page.locator("[data-stage-host]");

      await expect(stage).toHaveAttribute("data-stage", "hero", STAGE_TIMEOUT);
      await page.getByRole("button", { name: "Show on a big screen" }).click();
      await expect(page.getByText("A room code is 4 letters.")).toBeVisible();
      await capture(page, "01-landing-big-screen-code-missing", viewport.width);
      expect(errors, "console errors").toEqual([]);
    });

    test("01-landing-about", { tag: "@landing" }, async ({ page }) => {
      test.setTimeout(180_000);
      const errors = watchErrors(page);

      await page.goto("/");
      const stage = page.locator("[data-stage-host]");

      await expect(stage).toHaveAttribute("data-stage", "hero", STAGE_TIMEOUT);
      await page.getByRole("button", { name: "About" }).click();
      await expect(
        page.getByRole("dialog", { name: "Made for the love of the game" }),
      ).toBeVisible();
      await capture(page, "01-landing-about-open", viewport.width, {
        fullPage: false,
      });
      expect(errors, "console errors").toEqual([]);
    });

    test("01-landing-sound", { tag: "@landing" }, async ({ page }) => {
      test.setTimeout(180_000);
      const errors = watchErrors(page);

      await page.goto("/");
      const stage = page.locator("[data-stage-host]");
      const sound = page.getByRole("button", { name: "Sound", exact: true });
      const soundSwitch = page.getByRole("switch", { name: "Sound" });
      const volume = page.getByRole("slider", { name: "Volume" });

      await expect(stage).toHaveAttribute("data-stage", "hero", STAGE_TIMEOUT);
      await sound.click();
      await soundSwitch.click();
      await volume.fill("35");
      await expect(sound).toContainText("35%");
      await capture(page, "01-landing-sound-open", viewport.width, {
        fullPage: false,
      });
      await soundSwitch.click();
      await expect(soundSwitch).toHaveAttribute("aria-checked", "false");
      await capture(page, "01-landing-sound-muted", viewport.width, {
        fullPage: false,
      });
      expect(errors, "console errors").toEqual([]);
    });

    test("02-how-to-play", { tag: "@landing" }, async ({ page }) => {
      const errors = watchErrors(page);

      await page.goto("/how-to-play");
      await expect(
        page.getByRole("heading", { level: 1, name: "How to play" }),
      ).toBeVisible();
      await capture(page, "02-how-to-play", viewport.width);
      expect(errors, "console errors").toEqual([]);
    });

    test("02-landing-no-webgl", { tag: "@landing" }, async ({ page }) => {
      await withoutWebGL(page);
      await page.goto("/");
      await expect(
        page.getByRole("heading", { name: "This game needs 3D graphics" }),
      ).toBeVisible();
      await capture(page, "02-landing-no-webgl", viewport.width);
    });

    test("03 to 05: the room", { tag: "@room" }, async ({ page, browser }) => {
      test.setTimeout(180_000);
      const errors = watchErrors(page);
      const players = page.getByTestId("player");

      await page.goto("/");
      await page.getByLabel("Your name").fill("Wren");
      await page.getByRole("button", { name: "Create a room" }).click();
      const code = page.getByTestId("room-code");

      await expect(code).toHaveText(/^[A-Z]{4}$/, STAGE_TIMEOUT);
      await expect(players).toHaveCount(1);
      await expect(page.getByTestId("connection")).toHaveAttribute(
        "data-online",
        "true",
      );
      await capture(page, "03-room-one-player", viewport.width);

      await page.getByRole("button", { name: "Copy room link" }).click();
      await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
      await capture(page, "03-room-link-copied", viewport.width);

      const guest = await guestPage(browser);
      const held = await holdJoinAnswer(guest.context());

      await guest.goto(`/room/${await code.innerText()}`);
      await expect(guest.locator("[data-stage-host]")).toHaveAttribute(
        "data-stage",
        "lobby",
        STAGE_TIMEOUT,
      );
      await capture(guest, "06-room-join-form", viewport.width);
      await guest.getByRole("button", { name: "Join room" }).click();
      await expect(guest.getByText("Enter your name first.")).toBeVisible();
      await capture(guest, "06-room-join-name-missing", viewport.width);
      await guest.getByLabel("Your name").fill("Ansel");
      await guest.getByRole("button", { name: "Join room" }).click();
      await expect(players).toHaveCount(2);
      await held.stateSent;
      await expect(
        guest.getByRole("button", { name: "Join room" }),
      ).toBeDisabled();
      await capture(guest, "06-room-join-pending-reduced", viewport.width);
      await guest.emulateMedia({ reducedMotion: "no-preference" });
      await capture(guest, "06-room-join-pending", viewport.width);
      await guest.emulateMedia({ reducedMotion: "reduce" });
      held.release();
      await expect(guest.getByTestId("player")).toHaveCount(2);
      await expect(players.nth(1)).toHaveAttribute("data-connected", "true");
      await capture(page, "04-room-two-players", viewport.width);
      await capture(guest, "07-lobby-guest", viewport.width);

      await guest.getByRole("button", { name: "How to play" }).click();
      await expect(
        guest.getByRole("dialog", { name: "How to play" }),
      ).toBeVisible();
      await capture(guest, "07-lobby-guide-sheet", viewport.width);
      await guest.keyboard.press("Escape");

      await guest.getByRole("button", { name: /^Your look/ }).click();
      await expect(guest.locator("[data-stage-host]")).toHaveAttribute(
        "data-shot",
        "portrait",
      );
      await capture(guest, "08-lobby-look-picker", viewport.width);
      await guest.getByRole("button", { name: "Done" }).click();

      await guest.context().close();
      await expect(players.nth(1)).toHaveAttribute("data-connected", "false");
      await capture(page, "05-room-guest-away", viewport.width);
      expect(errors, "console errors").toEqual([]);
    });

    test("09-room-removed", { tag: "@room" }, async ({ page, browser }) => {
      test.setTimeout(180_000);
      const players = page.getByTestId("player");

      await page.goto("/");
      await expect(page.locator("[data-stage-host]")).toHaveAttribute(
        "data-stage",
        "hero",
        STAGE_TIMEOUT,
      );
      await page.getByLabel("Your name").fill("Wren");
      await page.getByRole("button", { name: "Create a room" }).click();
      const code = page.getByTestId("room-code");

      await expect(code).toHaveText(/^[A-Z]{4}$/, STAGE_TIMEOUT);
      const guest = await guestPage(browser);

      await guest.goto(`/room/${await code.innerText()}`);
      await expect(guest.locator("[data-stage-host]")).toHaveAttribute(
        "data-stage",
        "lobby",
        STAGE_TIMEOUT,
      );
      await guest.getByLabel("Your name").fill("Ansel");
      await guest.getByRole("button", { name: "Join room" }).click();
      await expect(players).toHaveCount(2, STAGE_TIMEOUT);

      const list = page.getByRole("button", { name: /^Around the fire/ });

      if ((await list.getAttribute("aria-expanded")) === "false") {
        await list.click();
      }

      await page.getByRole("button", { name: "Remove Ansel" }).click();
      await page
        .getByRole("group", { name: "Remove Ansel?" })
        .getByRole("button", { name: "Remove" })
        .click();
      await expect(guest.getByRole("main").getByRole("alert")).toContainText(
        "The host removed you",
      );
      await guest.reload();
      await expect(
        guest.getByRole("link", { name: "Back to home" }),
      ).toBeVisible(STAGE_TIMEOUT);
      await capture(guest, "09-room-removed", viewport.width);
      await guest.context().close();
    });

    test("10-lobby-look", { tag: "@room" }, async ({ browser }, info) => {
      test.setTimeout(180_000);
      const host = await guestPage(browser);

      await host.goto("/");
      await expect(host.locator("[data-stage-host]")).toHaveAttribute(
        "data-stage",
        "hero",
        STAGE_TIMEOUT,
      );
      await host.getByLabel("Your name").fill("Wren");
      await host.getByRole("button", { name: "Create a room" }).click();
      const code = host.getByTestId("room-code");

      await expect(code).toHaveText(/^[A-Z]{4}$/, STAGE_TIMEOUT);
      const room = `/room/${await code.innerText()}`;
      const joining = await guestPage(browser);

      await joining.goto(room);
      await expect(joining.locator("[data-stage-host]")).toHaveAttribute(
        "data-stage",
        "lobby",
        STAGE_TIMEOUT,
      );
      await joining.getByLabel("Your name").fill("Ansel");
      await joining.getByRole("button", { name: "Join room" }).click();
      const seen = host.locator("[data-tag]", { hasText: "Ansel" });

      await expect(seen).toHaveAttribute("data-look", /\//, STAGE_TIMEOUT);
      const key = `${SEAT_KEY_PREFIX}${await code.innerText()}`;
      const readToken = () =>
        joining.evaluate((name) => window.localStorage.getItem(name), key);

      await expect.poll(readToken, STAGE_TIMEOUT).toBeTruthy();
      const token = await readToken();

      await joining.context().close();
      const recorded = await browser.newContext({
        ...options,
        reducedMotion: "reduce",
        recordVideo: { dir: info.outputDir, size: viewport },
      });

      await recorded.addInitScript(
        ([name, value]) => window.localStorage.setItem(name, value),
        [key, token ?? ""] as const,
      );
      const page = await recorded.newPage();
      const errors = watchErrors(page);
      const opener = page.getByRole("button", { name: /^Your look/ });

      await page.goto(room);
      await expect(page.locator("[data-stage-host]")).toHaveAttribute(
        "data-stage",
        "lobby",
        STAGE_TIMEOUT,
      );
      await expect(opener).toBeVisible(STAGE_TIMEOUT);
      await opener.click();
      const picker = page.getByRole("dialog", { name: "Your look" });

      await expect(page.locator("[data-stage-host]")).toHaveAttribute(
        "data-shot",
        "portrait",
      );
      await capture(page, "10-lobby-look-open", viewport.width);

      const choose = (look: string) => pickLook(picker, look);

      await choose("headwear:wizard");
      await capture(page, "10-lobby-look-wizard", viewport.width);

      for (const look of [
        "cloak:white",
        "body:male",
        "skin:frost",
        "emblem:moon",
      ]) {
        await choose(look);
      }

      await expect(seen).not.toHaveAttribute("data-look", /\/white\/wizard\//);
      await capture(page, "10-lobby-look-draft", viewport.width);
      await picker.getByRole("button", { name: "Done" }).click();
      await expect(picker).toHaveCount(0);
      await expect(opener).toBeFocused();
      await expect(seen).toHaveAttribute(
        "data-look",
        "male/frost/white/wizard/moon",
      );
      await capture(page, "10-lobby-look-done", viewport.width);
      await capture(host, "10-lobby-look-host-sees", viewport.width);
      const video = page.video();

      await recorded.close();
      await video?.saveAs(path.join(info.outputDir, "video.webm"));
      await video?.delete();
      await host.context().close();
      expect(errors, "console errors").toEqual([]);
    });

    test("11-lobby-look-close", { tag: "@room" }, async ({ browser }, info) => {
      test.setTimeout(180_000);
      const host = await guestPage(browser);

      await host.goto("/");
      await expect(host.locator("[data-stage-host]")).toHaveAttribute(
        "data-stage",
        "hero",
        STAGE_TIMEOUT,
      );
      await host.getByLabel("Your name").fill("Wren");
      await host.getByRole("button", { name: "Create a room" }).click();
      const code = host.getByTestId("room-code");

      await expect(code).toHaveText(/^[A-Z]{4}$/, STAGE_TIMEOUT);
      const room = `/room/${await code.innerText()}`;
      const key = `${SEAT_KEY_PREFIX}${await code.innerText()}`;
      const readToken = () =>
        host.evaluate((name) => window.localStorage.getItem(name), key);

      await expect.poll(readToken, STAGE_TIMEOUT).toBeTruthy();
      const token = await readToken();

      await host.context().close();
      const recorded = await browser.newContext({
        ...options,
        reducedMotion: "reduce",
        recordVideo: { dir: info.outputDir, size: viewport },
      });

      await recorded.addInitScript(
        ([name, value]) => window.localStorage.setItem(name, value),
        [key, token ?? ""] as const,
      );
      const page = await recorded.newPage();
      const errors = watchErrors(page);
      const stage = page.locator("[data-stage-host]");
      const panel = page.getByRole("region", { name: "Room", exact: true });
      const opener = page.getByRole("button", { name: /^Your look/ });
      const picker = page.getByRole("dialog", { name: "Your look" });
      const sound = page.getByRole("button", { name: "Sound", exact: true });
      const soundSwitch = page.getByRole("switch", { name: "Sound" });
      const volume = page.getByRole("slider", { name: "Volume" });
      const panelState = () =>
        panel.evaluate((el) => ({
          opacity: getComputedStyle(el).opacity,
          running: el.getAnimations().length,
        }));

      const settleOn = async (shot: string) => {
        await expect(stage).toHaveAttribute("data-shot", shot, STAGE_TIMEOUT);
        await expect(stage).not.toHaveAttribute("data-moving", STAGE_TIMEOUT);
        await drawFrames(page, 10);
      };

      await page.goto(room);
      await expect(stage).toHaveAttribute("data-stage", "lobby", STAGE_TIMEOUT);
      await expect(opener).toBeVisible(STAGE_TIMEOUT);
      await expect
        .poll(panelState, STAGE_TIMEOUT)
        .toEqual({ opacity: "1", running: 0 });
      await opener.click();
      await expect(picker).toBeVisible();
      await sound.click();
      await soundSwitch.click();
      await expect(soundSwitch).toHaveAttribute("aria-checked", "true");
      await settleOn("portrait");
      await page.keyboard.press("Tab");
      await expect(volume).toBeFocused();
      await capture(page, "11-lobby-look-sound-open", viewport.width);
      await page.keyboard.press("Escape");
      await expect(sound).toBeFocused();
      await capture(page, "11-lobby-look-sound", viewport.width);
      await page.keyboard.press("Escape");
      await expect(picker).toHaveCount(0);
      await expect(opener).toBeFocused();
      await expect.poll(panelState).toEqual({ opacity: "1", running: 0 });
      await settleOn("lobby");
      await capture(page, "11-lobby-look-closed", viewport.width);
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await settleOn("lobby");
      await opener.click();
      await expect(picker).toBeVisible();
      await settleOn("portrait");
      await sound.click();
      await soundSwitch.click();
      await expect(soundSwitch).toHaveAttribute("aria-checked", "false");
      await sound.click();
      await expect
        .poll(panelState, STAGE_TIMEOUT)
        .toEqual({ opacity: "0", running: 0 });
      await page.keyboard.press("Escape");
      await expect(picker).toHaveCount(0);
      await expect(opener).toBeFocused();
      expect(await panelState()).toEqual({ opacity: "1", running: 0 });
      await settleOn("lobby");
      const video = page.video();

      await recorded.close();
      await video?.saveAs(path.join(info.outputDir, "video.webm"));
      await video?.delete();
      expect(errors, "console errors").toEqual([]);
    });
  });
}
