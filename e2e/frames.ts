import type { Page } from "@playwright/test";

export async function drawFrames(page: Page, count: number): Promise<void> {
  await page.evaluate(
    (frames) =>
      new Promise<void>((done) => {
        let drawn = 0;

        const tick = () => {
          drawn += 1;

          if (drawn >= frames) {
            done();
          } else {
            requestAnimationFrame(tick);
          }
        };

        requestAnimationFrame(tick);
      }),
    count,
  );
}

export async function holdFrames(page: Page, millis: number): Promise<void> {
  await page.evaluate(
    (hold) =>
      new Promise<void>((done) => {
        let start: number | null = null;
        let drawn = 0;

        const tick = (now: number) => {
          start ??= now;
          drawn += 1;

          if (drawn >= 2 && now - start >= hold) {
            done();
          } else {
            requestAnimationFrame(tick);
          }
        };

        requestAnimationFrame(tick);
      }),
    millis,
  );
}
