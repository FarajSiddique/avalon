import { mkdirSync } from "node:fs";
import path from "node:path";
import { expect, type Page } from "@playwright/test";
import { expectSceneBudget } from "./scene-budget";

export const OUT = path.join(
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

export function capturer(width: number, reduced: boolean) {
  const suffix = reduced ? "-reduced" : "";

  return async (page: Page, name: string, settle?: () => Promise<void>) => {
    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );

    expect(overflow, "horizontal overflow in px").toBeLessThanOrEqual(0);
    await expectSceneBudget(page);
    await page.evaluate(() => document.fonts.ready);

    if (!reduced) {
      await page.emulateMedia({ reducedMotion: "no-preference" });
    }

    await (settle ? settle() : page.waitForTimeout(reduced ? 400 : 1200));
    mkdirSync(OUT, { recursive: true });
    await page.screenshot({
      path: path.join(OUT, `${name}${suffix}-${width}.jpg`),
      type: "jpeg",
      quality: 82,
      fullPage: true,
      timeout: 60_000,
    });
    await page.emulateMedia({ reducedMotion: "reduce" });
  };
}

export function frameCapturer(width: number) {
  return async (page: Page, name: string) => {
    await expectSceneBudget(page);
    mkdirSync(OUT, { recursive: true });
    await page.screenshot({
      path: path.join(OUT, `${name}-${width}.jpg`),
      type: "jpeg",
      quality: 82,
      animations: "allow",
      timeout: 60_000,
    });
  };
}
