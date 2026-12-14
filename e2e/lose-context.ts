import type { Page } from "@playwright/test";

const RESTORE_EVENT = "avalon:test-restore-context";

export const STALL_MS = 3100;

export async function loseContext(page: Page): Promise<void> {
  await page.evaluate((restoreEvent) => {
    const extension = document
      .querySelector<HTMLCanvasElement>("[data-stage-host] canvas")
      ?.getContext("webgl2")
      ?.getExtension("WEBGL_lose_context");

    if (!extension) {
      throw new Error("No WEBGL_lose_context");
    }

    window.addEventListener(restoreEvent, () => extension.restoreContext(), {
      once: true,
    });
    extension.loseContext();
  }, RESTORE_EVENT);
}

export async function restoreContext(page: Page): Promise<void> {
  await page.evaluate((restoreEvent) => {
    window.dispatchEvent(new Event(restoreEvent));
  }, RESTORE_EVENT);
}
