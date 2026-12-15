import { expect, test } from "@playwright/test";
import { closePlayers, newPlayer, openLanding } from "./room-helpers";

test.afterEach(closePlayers);

test("the running scene is drawn again before the page paints a resize", async ({
  browser,
}) => {
  const { page } = await newPlayer(browser, {
    reducedMotion: "no-preference",
  });

  await openLanding(page);
  await expect(page.locator("[data-stage-host] canvas")).toHaveCount(1);

  const reads = await page.evaluate(async () => {
    const backstage = document.querySelector<HTMLElement>(".sl-backstage");
    const host = document.querySelector<HTMLElement>("[data-stage-host]");
    const canvas = host?.querySelector("canvas");

    if (!backstage || !host || !canvas) {
      return [];
    }

    const probe = document.createElement("canvas");

    probe.width = 32;
    probe.height = 32;
    const pen = probe.getContext("2d", { willReadFrequently: true });
    const brightest: Array<number> = [];
    let read: (() => void) | undefined;
    const observer = new ResizeObserver(() => {
      if (!pen) {
        return;
      }

      pen.clearRect(0, 0, 32, 32);
      pen.drawImage(canvas, 0, 0, 32, 32);
      const { data } = pen.getImageData(0, 0, 32, 32);
      let most = 0;

      for (let i = 0; i < data.length; i += 4) {
        most = Math.max(most, data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0);
      }

      brightest.push(most);
      read?.();
    });
    const observed = () =>
      new Promise<void>((done) => {
        read = done;
      });

    let next = observed();

    observer.observe(host);
    await next;
    const base = backstage.getBoundingClientRect().height;

    for (let i = 1; i <= 6; i++) {
      next = observed();
      backstage.style.height = `${base + (i % 2) * 48}px`;
      await next;
    }

    observer.disconnect();
    backstage.style.height = "";

    return brightest;
  });

  expect(reads.length).toBeGreaterThanOrEqual(6);
  expect(
    reads.every((most) => most > 8),
    JSON.stringify(reads),
  ).toBe(true);
});
