import { renameSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { capturer, NAMES, VIEWPORTS } from "./game-capture";
import {
  closePlayers,
  confirmAll,
  createRoom,
  field,
  newPlayer,
  onStage,
  openLanding,
  players,
  seatOnPlainPage,
  STAGE_TIMEOUT,
  startHeldGame,
} from "./room-helpers";

test.afterEach(closePlayers);

const stage = (page: Page) => page.locator("[data-stage-host]");
const picker = (page: Page) => page.getByRole("dialog", { name: "Your look" });

async function settled(page: Page): Promise<void> {
  await expect(stage(page)).not.toHaveAttribute("data-moving", /.*/, {
    timeout: 20_000,
  });
  await expect(stage(page)).not.toHaveAttribute("data-stage", "flying", {
    timeout: 20_000,
  });
}

async function keepVideo(page: Page): Promise<void> {
  const video = page.video();

  await page.context().close();

  if (video) {
    renameSync(await video.path(), test.info().outputPath("video.webm"));
  }
}

function keepMoving(width: number) {
  const capture = capturer(width, false);

  return async (page: Page, name: string) => {
    await capture(page, name);
    await page.emulateMedia({ reducedMotion: "no-preference" });
  };
}

async function expectYourTag(page: Page, shown: boolean): Promise<void> {
  const tag = page.locator("[data-tag]", {
    has: page.locator(".sl-name-tag__you"),
  });

  await expect(tag).toHaveCSS("visibility", shown ? "visible" : "hidden");
}

async function expectEveryTagHidden(page: Page, count: number): Promise<void> {
  const tags = page.locator("[data-tag]");

  await expect(tags).toHaveCount(count);

  for (const tag of await tags.all()) {
    await expect(tag).toHaveCSS("visibility", "hidden");
  }
}

for (const viewport of VIEWPORTS) {
  test.describe(`framing ${viewport.width}`, { tag: "@203-framing" }, () => {
    const scale = viewport.width < 600 ? 2 : 1;
    const filmed = () =>
      ({
        viewport,
        deviceScaleFactor: scale,
        reducedMotion: "no-preference",
        recordVideo: { dir: test.info().outputPath("raw"), size: viewport },
      }) as const;

    test("create flight", async ({ browser }) => {
      test.setTimeout(180_000);
      const capture = keepMoving(viewport.width);
      const { page } = await newPlayer(browser, filmed());

      await openLanding(page);
      await capture(page, "framing-landing");
      await field(page, "Your name").fill("Wren");
      await page.getByRole("button", { name: "Create a room" }).click();
      await onStage(page, "lobby");
      await expect(players(page)).toHaveCount(1);
      await settled(page);
      await capture(page, "framing-lobby-created");
      await keepVideo(page);
    });

    test("join and look", async ({ browser }) => {
      test.setTimeout(240_000);
      const capture = keepMoving(viewport.width);
      const host = await newPlayer(browser, {
        viewport,
        deviceScaleFactor: scale,
        reducedMotion: "reduce",
      });
      const code = await createRoom(host.page, "Wren");
      const { page } = await newPlayer(browser, filmed());

      await page.goto(`/room/${code}`);
      await onStage(page, "lobby");
      await field(page, "Your name").fill("Ansel");
      await page.getByRole("button", { name: "Join room" }).click();
      await expect(
        players(page).filter({ hasText: "Ansel (you)" }),
      ).toHaveCount(1, STAGE_TIMEOUT);
      await settled(page);
      await expectYourTag(page, true);
      await capture(page, "framing-lobby-joined");

      await page.getByRole("button", { name: /^Your look/ }).click();
      await expect(picker(page)).toBeVisible();
      await expect(stage(page)).toHaveAttribute("data-shot", "portrait");
      await settled(page);
      await capture(page, "framing-portrait-starter");
      await picker(page).locator('[data-look="headwear:wizard"]').click();
      await expect(
        picker(page).locator('[data-look="headwear:wizard"]'),
      ).toHaveAttribute("aria-pressed", "true");
      await settled(page);
      await expectEveryTagHidden(page, 2);

      const sheet = await picker(page).boundingBox();
      const slot = await page
        .locator('[data-stage-slot="lobby"]')
        .boundingBox();

      if (!sheet || !slot) {
        throw new Error("The sheet and the portrait area must be on screen");
      }

      if (viewport.width < 1024) {
        expect(slot.y + slot.height).toBeLessThanOrEqual(sheet.y + 1);
      } else {
        expect(slot.x + slot.width).toBeLessThanOrEqual(sheet.x + 1);
      }

      await capture(page, "framing-portrait-wizard");
      const otherLook = await picker(page)
        .locator('[data-look^="body:"][aria-pressed="false"]')
        .getAttribute("data-look");
      const otherBody = picker(page).locator(`[data-look="${otherLook}"]`);

      await otherBody.click();
      await expect(otherBody).toHaveAttribute("aria-pressed", "true");
      await settled(page);
      await expectEveryTagHidden(page, 2);
      await capture(page, "framing-portrait-other-body");

      await picker(page).getByRole("button", { name: "Done" }).click();
      await expect(picker(page)).toHaveCount(0);
      await expect(stage(page)).toHaveAttribute("data-shot", "lobby");
      await settled(page);
      await expectYourTag(page, true);
      await capture(page, "framing-portrait-closed");
      await keepVideo(page);
    });

    test("look between two", async ({ browser }) => {
      test.setTimeout(240_000);
      const still = {
        viewport,
        deviceScaleFactor: scale,
        reducedMotion: "reduce",
      } as const;
      const capture = capturer(viewport.width, false);
      const host = await newPlayer(browser, still);
      const code = await createRoom(host.page, "Wren");
      const { page } = await newPlayer(browser, still);

      await page.goto(`/room/${code}`);
      await onStage(page, "lobby");
      await field(page, "Your name").fill("Ansel");
      await page.getByRole("button", { name: "Join room" }).click();
      await expect(
        players(page).filter({ hasText: "Ansel (you)" }),
      ).toHaveCount(1, STAGE_TIMEOUT);
      const third = await newPlayer(browser, still);

      await seatOnPlainPage(third.context, code, "room:join", "Bram");
      await expect(players(page)).toHaveCount(3);
      await settled(page);
      await page.getByRole("button", { name: /^Your look/ }).click();
      await picker(page).locator('[data-look="headwear:wizard"]').click();
      await expect(stage(page)).toHaveAttribute("data-shot", "portrait");
      await settled(page);
      await expectEveryTagHidden(page, 3);
      await capture(page, "framing-portrait-between");
    });

    test("lobby to table", async ({ browser }) => {
      test.setTimeout(300_000);
      const capture = keepMoving(viewport.width);
      const table = await startHeldGame(
        browser,
        NAMES,
        { ...filmed(), reducedMotion: "reduce" },
        async (host) => {
          await host.emulateMedia({ reducedMotion: "no-preference" });
          await host.getByRole("button", { name: /^Your look/ }).click();
          await picker(host).locator('[data-look="headwear:wizard"]').click();
          await expect(stage(host)).toHaveAttribute("data-shot", "portrait");
          await settled(host);
          await picker(host).getByRole("button", { name: "Done" }).click();
          await expect(stage(host)).toHaveAttribute("data-shot", "lobby");
          await settled(host);
        },
      );
      const page = table.hostPage;

      await onStage(page, "role");
      await settled(page);
      await capture(page, "framing-role");
      await confirmAll(table.asTable());
      await onStage(page, "table");
      await expect(page.locator("[data-turn-line]")).toBeVisible(STAGE_TIMEOUT);
      await settled(page);
      await capture(page, "framing-table");
      await keepVideo(page);
    });
  });
}
