import { renameSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { capturer } from "./game-capture";
import { pickLook, showLookPart } from "./look-helpers";
import { closePlayers, createRoom, newPlayer } from "./room-helpers";
import { SAVED_LOOK_KEY } from "../src/client/storage-keys";
import { DEFAULT_AVATAR } from "../src/shared/avatar";

test.afterEach(closePlayers);

const picker = (page: Page) => page.getByRole("dialog", { name: "Your look" });

async function settled(page: Page): Promise<void> {
  await expect(page.locator("[data-stage-host]")).not.toHaveAttribute(
    "data-moving",
    /.*/,
    { timeout: 20_000 },
  );
}

async function openSound(page: Page): Promise<() => Promise<void>> {
  await page.getByRole("button", { name: "Sound", exact: true }).click();

  return async () => {
    await expect(page.locator(".sl-sound__panel")).toHaveCSS(
      "transform",
      "none",
    );
    await settled(page);
  };
}

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]) {
  test.describe(`wardrobe ${viewport.width}`, { tag: "@look-menu" }, () => {
    test("the look menu", async ({ browser }) => {
      test.setTimeout(300_000);
      const still = capturer(viewport.width, false);

      const capture = async (shot: Page, name: string) => {
        await still(shot, name);
        await shot.emulateMedia({ reducedMotion: "no-preference" });
      };

      const phone = viewport.width < 1024;
      const { page } = await newPlayer(browser, {
        viewport,
        deviceScaleFactor: phone ? 2 : 1,
        reducedMotion: "reduce",
        recordVideo: { dir: test.info().outputPath("raw"), size: viewport },
      });

      await page.addInitScript(
        ({ key, look }) => {
          if (!window.localStorage.getItem(key)) {
            window.localStorage.setItem(key, look);
          }
        },
        { key: SAVED_LOOK_KEY, look: JSON.stringify(DEFAULT_AVATAR) },
      );
      await createRoom(page, "Wren");
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await settled(page);
      await page.getByRole("button", { name: /^Your look/ }).click();
      const sheet = picker(page);

      await expect(sheet).toBeVisible();
      await settled(page);
      await capture(page, "40-look-open");

      await showLookPart(sheet, "headwear");
      await capture(page, "41-look-headwear");
      await pickLook(sheet, "headwear:wizard");
      await settled(page);
      await capture(page, "42-look-wizard");

      await pickLook(sheet, "cloak:white");
      await settled(page);

      if (phone) {
        await capture(page, "43-look-cloak");
        await showLookPart(sheet, "emblem");
        await capture(page, "44-look-emblem");
        await showLookPart(sheet, "body");
        await capture(page, "45-look-body");
      }

      await pickLook(sheet, "skin:gilded");
      await settled(page);
      await capture(page, "46-look-wizard-white-gilded");
      await sheet.getByRole("button", { name: "Undo" }).click();
      await sheet.getByRole("button", { name: "Undo" }).click();
      await settled(page);
      await capture(page, "47-look-undone-twice");
      await sheet.getByRole("button", { name: "Done" }).click();
      await expect(sheet).toHaveCount(0);
      await settled(page);
      await capture(page, "48-look-done");
      await page.getByRole("button", { name: /^Your look/ }).click();
      await showLookPart(sheet, "headwear");
      await expect(
        sheet.locator('[data-look="headwear:wizard"]'),
      ).toBeInViewport({ ratio: 1 });
      await settled(page);
      await capture(page, "49-look-reopened-wizard");
      await still(page, "50-look-sound-open", await openSound(page));

      const video = page.video();

      await page.close();

      if (video) {
        renameSync(await video.path(), test.info().outputPath("video.webm"));
      }
    });

    if (viewport.width === 390) {
      test("the docked look sheet at 667x256 with sound open", async ({
        browser,
      }) => {
        const docked = { width: 667, height: 256 };
        const still = capturer(docked.width, false);
        const { page } = await newPlayer(browser, {
          viewport: docked,
          deviceScaleFactor: 2,
        });

        await createRoom(page, "Wren");
        await settled(page);
        await page.getByRole("button", { name: /^Your look/ }).click();
        await expect(picker(page)).toBeVisible();
        await settled(page);
        await still(page, "51-look-docked-sound-open", await openSound(page));
      });
    }
  });
}
