import { expect, test, type Page } from "@playwright/test";
import { closePlayers, createRoom, newPlayer } from "./room-helpers";

declare global {
  interface Window {
    __sound?: {
      contexts: () => number;
      loudest: (ms: number) => Promise<number>;
    };
    __hidden?: boolean;
    __cues?: Array<string>;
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
  const soundSwitch = page.getByRole("switch", { name: "Sound" });

  expect(await contexts(page)).toBe(0);

  await sound.click();
  await soundSwitch.click();
  await expect(soundSwitch).toHaveAttribute("aria-checked", "true");
  await expect.poll(() => loudest(page, 400)).toBeGreaterThan(0.02);
  await page.waitForTimeout(1500);
  expect(await loudest(page, 2000)).toBeGreaterThan(0.002);

  await soundSwitch.click();
  await expect(soundSwitch).toHaveAttribute("aria-checked", "false");
  await page.waitForTimeout(300);
  expect(await loudest(page, 1000)).toBe(0);

  await soundSwitch.click();
  await expect.poll(() => loudest(page, 400)).toBeGreaterThan(0.02);

  await page.reload();
  await expect(sound).toContainText("100%");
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

test("the volume slider sets how loud it is, makes no sound of its own, and is remembered", async ({
  browser,
}) => {
  const { page } = await newPlayer(browser);

  await page.addInitScript({ content: TAP });
  await page.addInitScript(() => {
    window.__cues = [];
    window.addEventListener("avalon:cue", (event) => {
      if (
        "detail" in event &&
        typeof event.detail === "object" &&
        event.detail !== null &&
        "cue" in event.detail
      ) {
        window.__cues?.push(String(event.detail.cue));
      }
    });
  });
  await createRoom(page, "Wren");
  const sound = page.getByRole("button", { name: "Sound", exact: true });
  const soundSwitch = page.getByRole("switch", { name: "Sound" });
  const volume = page.getByRole("slider", { name: "Volume" });
  const cues = () => page.evaluate(() => window.__cues?.length ?? 0);

  await sound.click();
  await expect(volume).toBeVisible();
  await expect(volume).toHaveValue("100");
  await soundSwitch.click();
  await expect.poll(() => loudest(page, 400)).toBeGreaterThan(0.02);
  await page.waitForTimeout(1500);
  const full = await loudest(page, 2000);

  const before = await cues();

  await volume.fill("40");
  await expect(sound).toContainText("40%");
  await page.waitForTimeout(300);
  const quiet = await loudest(page, 2000);

  expect(await cues()).toBe(before);
  expect(quiet).toBeGreaterThan(0);
  expect(quiet).toBeLessThan(full * 0.3);

  await volume.fill("0");
  await expect(soundSwitch).toHaveAttribute("aria-checked", "false");
  await expect(sound).toContainText("Off");
  await page.waitForTimeout(300);
  expect(await loudest(page, 1000)).toBe(0);
  expect(await cues()).toBe(before);

  await soundSwitch.click();
  await expect(soundSwitch).toHaveAttribute("aria-checked", "true");
  await expect(volume).toHaveValue("40");

  await page.keyboard.press("Escape");
  await expect(volume).toBeHidden();
  await expect(sound).toBeFocused();

  await page.reload();
  await expect(sound).toContainText("40%");
});
