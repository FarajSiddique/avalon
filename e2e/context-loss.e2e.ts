import { expect, test, type Page } from "@playwright/test";
import { tableViews } from "../src/components/table/table-fixtures";
import { mockedRoom, startEnding } from "./mock-room";
import { round } from "./quest-table";
import { loseContext, restoreContext, STALL_MS } from "./lose-context";
import { dropWebGL } from "./no-webgl";
import { closePlayers, newPlayer, STAGE_TIMEOUT } from "./room-helpers";
import { NARROW, readStats, settledCounts, statsTable } from "./scene-stats";

test.afterEach(closePlayers);

const STEP = 100;

async function framesDrawn(page: Page): Promise<number> {
  return (await readStats(page))?.frames ?? 0;
}

async function expectDrawingAgain(page: Page): Promise<void> {
  const before = await framesDrawn(page);

  await expect
    .poll(async () => {
      await page.clock.fastForward(STEP);

      return framesDrawn(page);
    }, STAGE_TIMEOUT)
    .toBeGreaterThan(before);
  await expect(page.locator("[data-no-webgl]")).toHaveCount(0);
}

async function waitForRecovery(page: Page): Promise<void> {
  await expect
    .poll(async () => {
      await page.clock.fastForward(STEP);

      return page.locator("[data-stage-recovery]").count();
    }, STAGE_TIMEOUT)
    .toBe(0);
}

test("a graphics reset mid-ending shows the end state, then the table comes back", async ({
  browser,
}) => {
  const { page } = await newPlayer(browser, {
    viewport: NARROW,
    reducedMotion: "no-preference",
  });

  await startEnding(page, "hit", true, true);
  await page.clock.fastForward(1000);
  await expect(page.locator("[data-verdict]")).toHaveAttribute(
    "data-verdict",
    "pending",
  );

  await loseContext(page);

  const notice = page.locator("[data-stage-recovery='lost']");
  const lobby = round(page).getByRole("button", { name: "Back to lobby" });

  await expect(notice).toBeVisible(STAGE_TIMEOUT);
  await expect(notice).toContainText("Bringing the table back");
  await expect(page.locator("[data-verdict]")).toHaveAttribute(
    "data-verdict",
    "evil",
  );
  await expect(lobby).toBeEnabled();
  await expect(page.locator("[data-no-webgl]")).toHaveCount(0);

  await restoreContext(page);
  await waitForRecovery(page);
  await expectDrawingAgain(page);

  await page.clock.fastForward(8000);
  await expect(page.locator("[data-verdict]")).toHaveAttribute(
    "data-verdict",
    "evil",
  );
  await expect(lobby).toBeEnabled();
});

test("a table that stays away for 3 s offers to reload it and the sheet keeps working", async ({
  browser,
}) => {
  const { page } = await newPlayer(browser, {
    viewport: NARROW,
    reducedMotion: "no-preference",
  });

  await startEnding(page, "hit", true, true);
  await loseContext(page);
  await expect(page.locator("[data-stage-recovery='lost']")).toBeVisible(
    STAGE_TIMEOUT,
  );

  await page.clock.fastForward(STALL_MS);

  const stalled = page.locator("[data-stage-recovery='stalled']");
  const reload = stalled.getByRole("button", { name: "Reload table" });

  await expect(stalled).toBeVisible();
  await expect(stalled).toContainText("3D table still away");

  const box = await reload.boundingBox();

  expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  await expect(
    round(page).getByRole("button", { name: "Back to lobby" }),
  ).toBeEnabled();
  await expect(
    round(page).getByRole("button", { name: "Replay ending" }),
  ).toBeEnabled();

  await reload.click();
  await waitForRecovery(page);
  await expect(page.locator("[data-stage-host] canvas")).toHaveCount(1);
  await expectDrawingAgain(page);
});

test("a reload that cannot get new graphics keeps the room and offers to reload again", async ({
  browser,
}) => {
  const { page } = await newPlayer(browser, {
    viewport: NARROW,
    reducedMotion: "no-preference",
  });

  await startEnding(page, "hit", true, true);
  await loseContext(page);
  await expect(page.locator("[data-stage-recovery='lost']")).toBeVisible(
    STAGE_TIMEOUT,
  );
  await page.clock.fastForward(STALL_MS);
  await dropWebGL(page);

  await page.getByRole("button", { name: "Reload table" }).click();

  await expect(page.locator("[data-stage-recovery='stalled']")).toBeVisible(
    STAGE_TIMEOUT,
  );
  await expect(page.locator("[data-no-webgl]")).toHaveCount(0);
  await expect(
    round(page).getByRole("button", { name: "Back to lobby" }),
  ).toBeEnabled();
  await expect(
    page.getByRole("button", { name: "Reload table" }),
  ).toBeVisible();
});

test("the reload control leaves the room's controls tappable on a short phone", async ({
  browser,
}) => {
  const { page } = await newPlayer(browser, {
    viewport: { width: 390, height: 667 },
    reducedMotion: "no-preference",
  });

  await mockedRoom(page, tableViews.propose, { clock: "frozen", stats: true });
  await expect(
    page.getByRole("button", { name: "Propose this team" }),
  ).toBeVisible(STAGE_TIMEOUT);

  await loseContext(page);
  await page.clock.fastForward(STALL_MS);
  await expect(
    page.getByRole("button", { name: "Reload table" }),
  ).toBeVisible();

  for (const name of [/Quests/, /Vote history/]) {
    const row = page.getByRole("button", { name });

    await row.click();
    await expect(row).toHaveAttribute("aria-expanded", "true");
    await row.click();
  }
});

test("a graphics reset during team building keeps the team pick and recovers", async ({
  browser,
}) => {
  const { page } = await newPlayer(browser, {
    viewport: NARROW,
    reducedMotion: "no-preference",
  });

  await mockedRoom(page, tableViews.propose, { clock: "frozen", stats: true });

  const propose = page.getByRole("button", { name: "Propose this team" });

  await expect(propose).toBeVisible(STAGE_TIMEOUT);

  await loseContext(page);
  await expect(page.locator("[data-stage-recovery='lost']")).toBeVisible(
    STAGE_TIMEOUT,
  );
  await expect(propose).toBeVisible();

  await restoreContext(page);
  await waitForRecovery(page);
  await expectDrawingAgain(page);
  await expect(propose).toBeVisible();
});

test("games after a graphics reset give back their GPU objects", async ({
  browser,
}) => {
  test.setTimeout(480_000);
  const table = await statsTable(browser, 5, [NARROW]);
  const [scene] = table.pages;

  if (!scene) {
    throw new Error("No scene page");
  }

  const after: Array<Awaited<ReturnType<typeof settledCounts>>> = [];

  for (let game = 1; game <= 2; game += 1) {
    if (game > 1) {
      await table.startAgain();
      await loseContext(scene);
      await expect(scene.locator("[data-stage-recovery='lost']")).toBeVisible(
        STAGE_TIMEOUT,
      );
      await restoreContext(scene);
      await expect(scene.locator("[data-stage-recovery]")).toHaveCount(
        0,
        STAGE_TIMEOUT,
      );
    }

    await table.confirmAll();
    await table.winQuests(3);
    await table.onStep("assassination");
    await table.assassinate(game % 2 === 1);
    await table.backToLobby();
    after.push(await settledCounts(scene));
  }

  test.info().annotations.push({
    type: "after each game",
    description: JSON.stringify(after),
  });

  const [first, second] = after;

  if (!first || !second) {
    throw new Error("Two games");
  }

  expect(
    {
      geometries: second.geometries,
      textures: second.textures,
      programs: second.programs,
    },
    `GPU objects after a reset vs before: ${JSON.stringify(after)}`,
  ).toEqual({
    geometries: first.geometries,
    textures: first.textures,
    programs: first.programs,
  });
});
