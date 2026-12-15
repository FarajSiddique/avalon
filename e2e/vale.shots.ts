import { mkdirSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import {
  closePlayers,
  field,
  newPlayer,
  onStage,
  openLanding,
} from "./room-helpers";

const OUT = path.join(
  import.meta.dirname,
  "..",
  "docs",
  "design",
  "screenshots",
  "vale",
);

const VIEWPORTS = [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
] as const;

test.afterEach(closePlayers);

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

async function capture(page: Page, name: string, width: number) {
  mkdirSync(OUT, { recursive: true });
  await page.screenshot({
    path: path.join(OUT, `${name}-${width}.jpg`),
    type: "jpeg",
    quality: 82,
  });
}

async function nextFrames(page: Page, frames: number) {
  await page.evaluate(
    (count) =>
      new Promise<void>((done) => {
        let left = count;

        const step = () => {
          left -= 1;

          if (left <= 0) {
            done();
          } else {
            requestAnimationFrame(step);
          }
        };

        requestAnimationFrame(step);
      }),
    frames,
  );
}

for (const viewport of VIEWPORTS) {
  test.describe(`vale ${viewport.width}`, () => {
    test.use({
      viewport,
      deviceScaleFactor: viewport.width < 600 ? 2 : 1,
    });

    test("01-create", { tag: "@vale" }, async ({ page }) => {
      test.setTimeout(180_000);
      const errors = watchErrors(page);

      await openLanding(page);
      await nextFrames(page, 30);
      await capture(page, "01-landing", viewport.width);
      await field(page, "Your name").fill("Wren");
      await page.getByRole("button", { name: "Create a room" }).click();
      await expect(page.getByTestId("room-code")).toHaveText(/^[A-Z]{4}$/);
      await onStage(page, "lobby");
      await nextFrames(page, 30);
      await capture(page, "02-lobby", viewport.width);
      expect(errors, "console errors").toEqual([]);
    });

    test("02-join", { tag: "@vale" }, async ({ page, browser }) => {
      test.setTimeout(180_000);
      const errors = watchErrors(page);
      const { page: host } = await newPlayer(browser, {
        reducedMotion: "reduce",
      });

      await openLanding(host);
      await field(host, "Your name").fill("Wren");
      await host.getByRole("button", { name: "Create a room" }).click();
      await onStage(host, "lobby");
      const code = await host.getByTestId("room-code").innerText();

      await host.close();
      await openLanding(page);
      await field(page, "Have a room code?").fill(code);
      await page.getByRole("button", { name: "Join", exact: true }).click();
      await onStage(page, "lobby");
      await nextFrames(page, 30);
      await capture(page, "03-join-form", viewport.width);
      await field(page, "Your name").fill("Ansel");
      await page.getByRole("button", { name: "Join room" }).click();
      await expect(page.getByTestId("player")).toHaveCount(2);
      await nextFrames(page, 30);
      await capture(page, "04-joined-lobby", viewport.width);
      expect(errors, "console errors").toEqual([]);
    });
  });
}
