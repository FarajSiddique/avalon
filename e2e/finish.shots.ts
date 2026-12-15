import { renameSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { SCENE_SETTINGS_KEY } from "../src/client/storage-keys";
import { capturer, VIEWPORTS } from "./game-capture";
import { continueFrom, questTableKeeping, round } from "./quest-table";
import {
  closePlayers,
  newPlayer,
  onStage,
  openLanding,
  players,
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
  await expect
    .poll(() =>
      page.evaluate((key) => localStorage.getItem(key), SCENE_SETTINGS_KEY),
    )
    .toBe(JSON.stringify({ table: finish }));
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

      for (const finish of order) {
        await chooseFinish(page, finish, "table");
        await expect(
          page.locator("main[data-step='team_building']"),
        ).toBeVisible(STAGE_TIMEOUT);
        await capture(page, `92-finish-table-${finish}`);
      }

      await page.emulateMedia({ reducedMotion: "no-preference" });
      await voteOn([good, good2], "approve", { keepOpen: [phone] });
      await expect(page.locator("[data-vote-reveal]")).toBeVisible(
        STAGE_TIMEOUT,
      );
      await capture(page, `93-finish-vote-${played}`);
      await continueFrom(page, "[data-vote-reveal]");

      const hand = round(page).locator("[data-hand]");

      await page.emulateMedia({ reducedMotion: "no-preference" });

      await hand.getByRole("button", { name: "Show my cards" }).click();
      await hand.getByRole("button", { name: "Success", exact: true }).click();
      await expect(hand).toHaveAttribute("data-hand", "played");
      await act(good2, { type: "play_card", card: "success" });
      const reveal = page.locator("[data-quest-reveal]");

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
