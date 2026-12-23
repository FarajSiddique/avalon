import { renameSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { SCENE_SETTINGS_KEY } from "../src/client/storage-keys";
import { capturer, VIEWPORTS } from "./game-capture";
import {
  RESULT_TIMELINE,
  REVEAL_TIMELINE,
} from "../src/components/table/timelines";
import { questTableKeeping, round } from "./quest-table";
import {
  closePlayers,
  holdClock,
  newPlayer,
  onStage,
  openLanding,
  players,
  releaseClock,
  STAGE_TIMEOUT,
} from "./room-helpers";

test.afterEach(closePlayers);

test.describe.configure({ mode: "serial" });

const FINISHES = ["Starfall", "Moonwell", "Briarwood"] as const;

type Finish = (typeof FINISHES)[number];

const playedOn = (width: number): Finish =>
  width < 600 ? "Moonwell" : "Briarwood";

async function chooseFinish(
  page: Page,
  finish: Finish,
  stage: string,
): Promise<void> {
  await page.evaluate(
    ([key, table]) => localStorage.setItem(key, JSON.stringify({ table })),
    [SCENE_SETTINGS_KEY, finish] as const,
  );
  await page.reload();
  await onStage(page, stage);
}

interface Colour {
  r: number;
  g: number;
  b: number;
}

const SHADE_MARGIN = 3;

async function sceneColour(page: Page): Promise<Colour> {
  const png = await page.locator("[data-stage-host] canvas").screenshot();

  return page.evaluate(async (data) => {
    const image = new Image();

    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const canvas = document.createElement("canvas");

    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext("2d");

    if (!ctx) {
      throw new Error("No 2D canvas to read the scene with");
    }

    ctx.drawImage(image, 0, 0);
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let r = 0;
    let g = 0;
    let b = 0;

    for (let i = 0; i < pixels.length; i += 4) {
      r += pixels[i] ?? 0;
      g += pixels[i + 1] ?? 0;
      b += pixels[i + 2] ?? 0;
    }

    const count = pixels.length / 4;

    return { r: r / count, g: g / count, b: b / count };
  }, png.toString("base64"));
}

for (const viewport of VIEWPORTS) {
  test.describe(`finish ${viewport.width}`, { tag: "@201-finish" }, () => {
    test("201 table finishes", async ({ browser }) => {
      test.setTimeout(480_000);

      const capture = capturer(viewport.width, false);
      const played = playedOn(viewport.width);
      const order = [...FINISHES.filter((f) => f !== played), played];
      const size = {
        viewport,
        deviceScaleFactor: viewport.width < 600 ? 2 : 1,
      };
      const landing = await newPlayer(browser, size);

      await openLanding(landing.page);

      for (const finish of order) {
        await chooseFinish(landing.page, finish, "hero");
        await capture(landing.page, `90-finish-landing-${finish}`);
      }

      await landing.context.close();

      const { act, good, good2, phones, voteOn, confirmAll } =
        await questTableKeeping(
          browser,
          {
            ...size,
            recordVideo: {
              dir: test.info().outputPath("raw"),
              size: viewport,
            },
          },
          (seat, all) => seat === all.find((s) => s.good),
          {
            beforeStart: async (host) => {
              for (const finish of order) {
                await chooseFinish(host, finish, "lobby");
                await expect(players(host)).toHaveCount(5);
                await capture(host, `91-finish-lobby-${finish}`);
              }
            },
          },
        );
      const phone = phones[0];

      if (!phone) {
        throw new Error("The first Good player has no game page");
      }

      const page = phone.scene;

      await confirmAll();

      const drawn = new Map<Finish, Colour>();

      for (const finish of order) {
        await chooseFinish(page, finish, "table");
        await expect(
          page.locator("main[data-step='team_building']"),
        ).toBeVisible(STAGE_TIMEOUT);
        await capture(page, `92-finish-table-${finish}`);
        drawn.set(finish, await sceneColour(page));
      }

      const blueness = (finish: Finish) => {
        const colour = drawn.get(finish);

        return colour ? colour.b - colour.r : Number.NaN;
      };

      test.info().annotations.push({
        type: "mean scene colour per finish",
        description: JSON.stringify(Object.fromEntries(drawn)),
      });
      expect(blueness("Moonwell")).toBeGreaterThan(
        blueness("Starfall") + SHADE_MARGIN,
      );
      expect(blueness("Starfall")).toBeGreaterThan(
        blueness("Briarwood") + SHADE_MARGIN,
      );

      await page.emulateMedia({ reducedMotion: "no-preference" });
      await holdClock(page);
      await voteOn([good, good2], "approve", { keepOpen: [phone] });
      await expect(page.locator("[data-vote-reveal]")).toBeVisible(
        STAGE_TIMEOUT,
      );
      await page.clock.fastForward(REVEAL_TIMELINE.end);
      await capture(page, `93-finish-vote-${played}`);
      await releaseClock(page);
      await expect(page.locator("[data-vote-reveal]")).toHaveCount(
        0,
        STAGE_TIMEOUT,
      );

      const hand = round(page).locator("[data-hand]");

      await page.emulateMedia({ reducedMotion: "no-preference" });

      await hand.getByRole("button", { name: "Show my cards" }).click();
      await hand.getByRole("button", { name: "Success", exact: true }).click();
      await expect(hand).toHaveAttribute("data-hand", "played");
      await holdClock(page);
      await act(good2, { type: "play_card", card: "success" });
      const reveal = page.locator("[data-quest-reveal]");

      await expect(reveal).toBeVisible(STAGE_TIMEOUT);
      await page.clock.fastForward(RESULT_TIMELINE.end);

      await expect(reveal).toHaveAttribute(
        "data-quest-reveal",
        "success",
        STAGE_TIMEOUT,
      );
      await expect(reveal).toHaveAttribute(
        "data-motion",
        "still",
        STAGE_TIMEOUT,
      );
      await capture(page, `94-finish-quest-${played}`);

      const video = page.video();

      await phone.context.close();

      if (video) {
        renameSync(await video.path(), test.info().outputPath("video.webm"));
      }
    });
  });
}
