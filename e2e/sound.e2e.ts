import { expect, test, type Page } from "@playwright/test";
import { closePlayers, createRoom, newPlayer } from "./room-helpers";

declare global {
  interface Window {
    __sound?: {
      contexts: () => number;
      loudest: (ms: number) => Promise<number>;
    };
    __hidden?: boolean;
  }
}

test.afterEach(closePlayers);

const TAP = `(() => {
  let active = false;
  const activate = (event) => {
    if (event.isTrusted) {
      active = true;
    }
  };

  Object.defineProperty(Document.prototype, "hidden", {
    configurable: true,
    get: () => window.__hidden === true,
  });
  window.addEventListener("pointerdown", activate, true);
  window.addEventListener("keydown", activate, true);
  Object.defineProperty(Navigator.prototype, "userActivation", {
    configurable: true,
    get: () => ({ hasBeenActive: active, isActive: active }),
  });

  const taps = [];
  const real = Object.getOwnPropertyDescriptor(
    BaseAudioContext.prototype,
    "destination",
  ).get;
  const tapped = new WeakMap();

  Object.defineProperty(BaseAudioContext.prototype, "destination", {
    configurable: true,
    get() {
      if (!(this instanceof AudioContext)) {
        return real.call(this);
      }

      if (!tapped.has(this)) {
        const input = new GainNode(this);
        const analyser = new AnalyserNode(this, { fftSize: 2048 });

        input.connect(real.call(this));
        input.connect(analyser);
        const tap = { input, analyser, samples: new Float32Array(2048) };

        tapped.set(this, tap);
        taps.push(tap);
      }

      return tapped.get(this).input;
    },
  });

  window.__sound = {
    contexts: () => taps.length,
    loudest: (ms) =>
      new Promise((resolve) => {
        let peak = 0;
        const end = performance.now() + ms;
        const read = () => {
          for (const tap of taps) {
            tap.analyser.getFloatTimeDomainData(tap.samples);

            for (const sample of tap.samples) {
              peak = Math.max(peak, Math.abs(sample));
            }
          }

          if (performance.now() < end) {
            setTimeout(read, 15);
          } else {
            resolve(peak);
          }
        };

        read();
      }),
  };
})();`;

function loudest(page: Page, ms: number): Promise<number> {
  return page.evaluate(
    (span) => window.__sound?.loudest(span) ?? Promise.resolve(-1),
    ms,
  );
}

function setHidden(page: Page, hidden: boolean): Promise<void> {
  return page.evaluate((value) => {
    window.__hidden = value;
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);
}

function contexts(page: Page): Promise<number> {
  return page.evaluate(() => window.__sound?.contexts() ?? -1);
}

test("sound is silent until switched on, plays in the room, and stops on mute, reload, a hidden tab and leave", async ({
  browser,
}) => {
  const { page } = await newPlayer(browser);

  await page.addInitScript({ content: TAP });
  await createRoom(page, "Wren");
  const sound = page.getByRole("button", { name: "Sound", exact: true });

  expect(await contexts(page)).toBe(0);

  await sound.click();
  await expect(sound).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => loudest(page, 400)).toBeGreaterThan(0.02);
  await page.waitForTimeout(1500);
  expect(await loudest(page, 2000)).toBeGreaterThan(0.002);

  await sound.click();
  await expect(sound).toHaveAttribute("aria-pressed", "false");
  await page.waitForTimeout(300);
  expect(await loudest(page, 1000)).toBe(0);

  await sound.click();
  await expect.poll(() => loudest(page, 400)).toBeGreaterThan(0.02);

  await page.reload();
  await expect(sound).toHaveAttribute("aria-pressed", "true");
  await page.waitForTimeout(1000);
  expect(await contexts(page)).toBe(0);

  await page.keyboard.press("Tab");
  await page.waitForTimeout(1000);
  expect(await contexts(page)).toBe(1);
  expect(await loudest(page, 2000)).toBeGreaterThan(0.002);

  await setHidden(page, true);
  await page.waitForTimeout(1500);
  expect(await loudest(page, 1000)).toBeLessThan(0.0005);
  await setHidden(page, false);
  await expect.poll(() => loudest(page, 1000)).toBeGreaterThan(0.002);

  await page.getByRole("button", { name: "Leave room" }).click();
  await page
    .getByRole("group", { name: "Leave the room?" })
    .getByRole("button", { name: "Leave" })
    .click();
  await page.waitForTimeout(2500);
  expect(await loudest(page, 1000)).toBeLessThan(0.0005);
});
