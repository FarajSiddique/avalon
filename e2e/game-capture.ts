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
 * Each run is one five-player game. The screenshots project runs two at a
 * time at most (`workers: 2` in playwright.config.ts): more pages drawing
 * the scene in software starve the runner. Only 3a keeps five phones
 * drawing the scene throughout (3b keeps three and 3c two; the other seats
 * hold on plain pages), so two games at once still draw. The desktop run
 * comes first: it is the longer one, so the two workers end together.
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
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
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

    // Reduced motion: 400ms after open. Full motion: let it settle.
    await page.waitForTimeout(reduced ? 400 : 1200);
    mkdirSync(OUT, { recursive: true });
    await page.screenshot({
      path: path.join(OUT, `${name}${suffix}-${width}.jpg`),
      type: "jpeg",
      quality: 82,
      fullPage: true,
      // Five phones draw the scene in software: a busy runner is slow.
      timeout: 60_000,
    });
    await page.emulateMedia({ reducedMotion: "reduce" });
  };
}
