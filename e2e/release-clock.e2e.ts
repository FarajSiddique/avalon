import { expect, test, type Page } from "@playwright/test";
import { holdClock, releaseClock } from "./room-helpers";

async function framesIn(page: Page, ms: number): Promise<number> {
  const before = await page.evaluate(() => window.frameCount ?? 0);

  await page.waitForTimeout(ms);

  return (await page.evaluate(() => window.frameCount ?? 0)) - before;
}

declare global {
  interface Window {
    frameCount?: number;
    queuedFrames?: Map<number, FrameRequestCallback>;
    queuedId?: number;
  }
}

test("a held page stops its frames, a released page draws on the browser's own", async ({
  page,
}) => {
  await page.goto("/api/health");
  await page.evaluate(() => {
    const count = () => {
      window.frameCount = (window.frameCount ?? 0) + 1;
      requestAnimationFrame(count);
    };

    requestAnimationFrame(count);
  });

  for (let round = 0; round < 2; round += 1) {
    await holdClock(page);
    await framesIn(page, 100);
    expect(await framesIn(page, 300)).toBe(0);

    await releaseClock(page);
    await expect.poll(() => framesIn(page, 100)).toBeGreaterThan(0);
    expect(
      await page.evaluate(
        () =>
          window.requestAnimationFrame ===
          window.heldFrames?.requestAnimationFrame,
      ),
    ).toBe(false);
  }
});

test("a frame queued on a released page can be cancelled after the next hold", async ({
  page,
}) => {
  await page.goto("/api/health");
  await holdClock(page);
  await releaseClock(page);
  await page.evaluate(() => {
    const browser = window.__pwClock?.builtins;

    if (!browser) {
      throw new Error("No Playwright clock");
    }

    const queued = new Map<number, FrameRequestCallback>();

    browser.requestAnimationFrame = (draw) => {
      queued.set(queued.size + 1, draw);

      return queued.size;
    };

    browser.cancelAnimationFrame = (id) => {
      queued.delete(id);
    };

    window.queuedFrames = queued;
    window.queuedId = requestAnimationFrame(() => {});
  });
  expect(await page.evaluate(() => window.queuedFrames?.size)).toBe(1);

  await holdClock(page);
  await page.evaluate(() => cancelAnimationFrame(window.queuedId ?? 0));
  expect(await page.evaluate(() => window.queuedFrames?.size)).toBe(0);
});
