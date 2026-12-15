import { mkdirSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { SCENE_SETTINGS_KEY } from "../src/client/storage-keys";
import { VIEWPORTS } from "./game-capture";
import { loseContext, restoreContext } from "./lose-context";
import {
  closePlayers,
  createRoom,
  newPlayer,
  onStage,
  STAGE_TIMEOUT,
} from "./room-helpers";

test.afterEach(closePlayers);

const OUT = path.join(
  import.meta.dirname,
  "..",
  "docs",
  "design",
  "screenshots",
  "lighting",
);

const SEEDED = JSON.stringify({
  moon: 1.9,
  fill: 1.8,
  mist: 0,
  fog: 0.25,
  bloom: 1.9,
  table: "Briarwood",
  head: 0.9,
  savedBy: "an older build",
});

async function stored(page: Page): Promise<string | null> {
  return page.evaluate((key) => localStorage.getItem(key), SCENE_SETTINGS_KEY);
}

async function seed(page: Page): Promise<void> {
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [
    SCENE_SETTINGS_KEY,
    SEEDED,
  ] as const);
}

async function frames(page: Page, count: number): Promise<void> {
  await page.evaluate(
    (total) =>
      new Promise<void>((resolve) => {
        let drawn = 0;

        const step = () => {
          drawn += 1;

          if (drawn >= total) {
            resolve();
          } else {
            requestAnimationFrame(step);
          }
        };

        requestAnimationFrame(step);
      }),
    count,
  );
}

async function recover(page: Page): Promise<void> {
  await loseContext(page);
  await expect(page.locator("[data-stage-recovery='lost']")).toBeVisible(
    STAGE_TIMEOUT,
  );
  await restoreContext(page);
  await expect(page.locator("[data-stage-recovery]")).toHaveCount(
    0,
    STAGE_TIMEOUT,
  );
  await onStage(page);
}

for (const viewport of VIEWPORTS) {
  const width = viewport.width;
  const options = {
    viewport,
    deviceScaleFactor: width < 600 ? 2 : 1,
  };

  const capture = async (page: Page, name: string) => {
    await page.evaluate(() => document.fonts.ready);
    await frames(page, 30);
    mkdirSync(OUT, { recursive: true });
    await page.screenshot({
      path: path.join(OUT, `${name}-${width}.jpg`),
      type: "jpeg",
      quality: 82,
      timeout: 60_000,
    });
  };

  test.describe(`lighting ${width}`, { tag: "@199-lighting" }, () => {
    test.use(options);

    test("saved", async ({ browser }) => {
      test.setTimeout(300_000);
      const { page } = await newPlayer(browser, {
        ...options,
        reducedMotion: "reduce",
      });

      await page.goto("/");
      await onStage(page, "hero");
      expect(await stored(page)).toBeNull();
      await capture(page, "landing-default");

      await createRoom(page, "Wren");
      await capture(page, "lobby-default");
      expect(await stored(page)).toBeNull();

      await seed(page);
      await page.reload();
      await onStage(page, "lobby");
      await capture(page, "lobby-seeded");

      await recover(page);
      await capture(page, "lobby-recovered");

      await page.goto("/");
      await onStage(page, "hero");
      await capture(page, "landing-seeded");
      expect(await stored(page)).toBe(SEEDED);
    });

    test("flow", async ({ page }) => {
      test.setTimeout(300_000);
      await page.addInitScript(
        ([key, value]) => {
          if (localStorage.getItem(key) === null) {
            localStorage.setItem(key, value);
          }
        },
        [SCENE_SETTINGS_KEY, SEEDED] as const,
      );
      await page.goto("/");
      await onStage(page, "hero");
      await frames(page, 45);
      await createRoom(page, "Wren");
      await frames(page, 45);
      await page.reload();
      await onStage(page, "lobby");
      await frames(page, 45);
      await recover(page);
      await frames(page, 45);
      expect(await stored(page)).toBe(SEEDED);
    });
  });
}
