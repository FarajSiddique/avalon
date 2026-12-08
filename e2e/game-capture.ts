import { mkdirSync } from "node:fs";
import path from "node:path";
import { expect, type Page } from "@playwright/test";

/**
 * What the game's screenshot runs share (game.shots.ts for Phase 3a,
 * vote.shots.ts for 3b, quest.shots.ts for 3c). Each writes
 * docs/design/screenshots/game/<screen>-<width>.jpg at phone and desktop
 * width, with full motion and, as `<screen>-reduced`, with reduced motion
 * 400ms after each opens. Run with `pnpm build && pnpm screenshots`.
 *
 * The three are separate files so a runner's two workers share them: each
 * file runs one game at a time. A page drawing the scene in software keeps
 * a runner busy for seconds at every change, so every seat holds on a plain
 * page (startHeldGame in room-helpers.ts) and a game page opens only for a
 * phone being captured: 3a keeps one (two while a held role card is
 * captured), 3b three and 3c two. Two games at once still draw.
 *
 * Every capture of a held role has "role" in its name, so the evidence
 * comment stacks them one above the other, never side by side.
 */

/** Software WebGL: a runner has no GPU. */
export const SOFTWARE_WEBGL = {
  launchOptions: {
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  },
};

const OUT = path.join(
  import.meta.dirname,
  "..",
  "docs",
  "design",
  "screenshots",
  "game",
);

export const VIEWPORTS = [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
] as const;

export const NAMES = ["Wren", "Ansel", "Bram", "Cora", "Dov"];

/**
 * Save one screen: no sideways scroll, fonts loaded, then
 * `<name><-reduced>-<width>.jpg`. Full motion only while capturing (the
 * scene animates only then); reduced motion is captured 400ms after open.
 */
export function capturer(width: number, reduced: boolean) {
  const suffix = reduced ? "-reduced" : "";

  return async (page: Page, name: string) => {
    const t0 = Date.now();
    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );

    expect(overflow, "horizontal overflow in px").toBeLessThanOrEqual(0);
    await page.evaluate(() => document.fonts.ready);

    if (!reduced) {
      await page.emulateMedia({ reducedMotion: "no-preference" });
    }

    const t1 = Date.now();

    // Reduced motion: 400ms after open. Full motion: let it settle.
    await page.waitForTimeout(reduced ? 400 : 1200);
    const t2 = Date.now();

    mkdirSync(OUT, { recursive: true });
    await page.screenshot({
      path: path.join(OUT, `${name}${suffix}-${width}.jpg`),
      type: "jpeg",
      quality: 82,
      fullPage: await page.evaluate(
        () => document.documentElement.scrollHeight > window.innerHeight,
      ),
      // A busy runner draws the scene in software slowly.
      timeout: 60_000,
    });
    const t3 = Date.now();

    await page.emulateMedia({ reducedMotion: "reduce" });
    console.log(
      `TIMING ${new Date().toISOString().slice(11, 19)} ${width} ${name}${suffix}: pre ${t1 - t0} wait ${t2 - t1} shot ${t3 - t2} post ${Date.now() - t3}`,
    );
  };
}
