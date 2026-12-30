import { expect, test, type Page } from "@playwright/test";
import type { GameView } from "../src/shared/views";
import { drawFrames } from "./frames";
import { finishTransitions, mockedRoom } from "./mock-room";
import { crowded, PHASE_VIEWS } from "./phase-views";
import { closePlayers, newPlayer, STAGE_TIMEOUT } from "./room-helpers";

const SMALL_PHONE = { width: 320, height: 568 };
const MIN_TARGET = 44;
const CORNER = 24;

test.afterEach(closePlayers);

async function openPanel(page: Page, view: GameView): Promise<void> {
  await expect(
    page.locator(`main[data-step="${view.phase.name}"][data-sheet="open"]`),
  ).toBeVisible();
  const folded = page.locator("[data-panel-fold='folded']");

  if ((await folded.count()) > 0) {
    await folded.click();
  }

  await drawFrames(page, 2);
  await finishTransitions(page);
  await drawFrames(page, 2);
}

function coveredPoints(page: Page): Promise<number> {
  return page.locator("[data-role-peek]").evaluate((button, corner) => {
    const box = button.getBoundingClientRect();
    const middle = (box.left + box.right) / 2;
    const points = [box.left + corner, middle, box.right - corner].flatMap(
      (x) =>
        [box.top + 1, (box.top + box.bottom) / 2, box.bottom - 1].map((y) => ({
          x,
          y,
        })),
    );

    return points.filter(
      ({ x, y }) => !button.contains(document.elementFromPoint(x, y)),
    ).length;
  }, CORNER);
}

async function holdRole(page: Page): Promise<void> {
  const button = page.locator("[data-role-peek]");
  const card = page.locator("[data-role-peek-card]");

  await button.hover();
  await page.mouse.down();
  await expect(card).toBeVisible();
  await page.mouse.up();
  await expect(card).toHaveCount(0);
}

async function reachPanelButtons(page: Page): Promise<void> {
  const buttons = page.locator(
    "section[aria-label='The round'] button:not([disabled], [aria-disabled='true']):visible",
  );

  for (const button of await buttons.all()) {
    await button.click({ trial: true });
  }
}

for (const { title, dress } of [
  { title: "short names", dress: (view: GameView) => view },
  { title: "long names and a timer", dress: crowded },
]) {
  test(`at 320x568 the open panel never covers "Your role", with ${title}`, async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const { page } = await newPlayer(browser, {
      viewport: SMALL_PHONE,
      reducedMotion: "reduce",
    });
    const [first] = PHASE_VIEWS;

    if (!first) {
      throw new Error("No phase to show");
    }

    const room = await mockedRoom(page, dress(first.view));

    await expect(page.locator("[data-stage-host] canvas")).toBeVisible(
      STAGE_TIMEOUT,
    );

    for (const { name, view } of PHASE_VIEWS) {
      await test.step(name, async () => {
        room.send(dress(view));
        await openPanel(page, view);
        const box = await page.locator("[data-role-peek]").boundingBox();

        expect(box?.height, name).toBeGreaterThanOrEqual(MIN_TARGET);
        expect(await coveredPoints(page), name).toBe(0);
        await holdRole(page);
        await reachPanelButtons(page);
      });
    }
  });
}
