import { expect, test } from "@playwright/test";
import {
  droppingAfterExamine,
  examineButton,
  holdFor,
  isEvil,
  ladyRow,
  ladyTable,
} from "./lady-table";
import { continueFrom } from "./quest-table";
import { closePlayers, holdClock, STAGE_TIMEOUT } from "./room-helpers";

test.afterEach(closePlayers);

const ANSWER = /is (Good|Evil)\./;

test("a holder who drops right after examining gets the answer card once after reconnecting", async ({
  browser,
}) => {
  test.setTimeout(600_000);
  const t = await ladyTable(browser, {
    viewport: { width: 390, height: 844 },
    reducedMotion: "reduce",
  });

  await t.confirmAll();
  await t.quest(0, 0);
  await t.quest(1, 1);

  const holder = await t.holder();
  const [target] = await t.eligible();
  const watcher = t.seats.find((s) => s !== holder && s !== target);

  if (!target || !watcher) {
    throw new Error("A target and a watcher");
  }

  const watcherPage = await t.open(watcher, "lady");
  const { page, dropped } = await droppingAfterExamine(holder, t.code);

  await holdClock(watcherPage);

  await ladyRow(page, target).click();
  await expect(ladyRow(page, target)).toHaveAttribute("aria-pressed", "true");
  await holdFor(page, examineButton(page), 1300);
  expect(dropped()).toBe(true);

  await expect
    .poll(async () => (await t.now()).phase?.name, STAGE_TIMEOUT)
    .toBe("team_building");

  const layer = page.locator("[data-lady-layer]");

  await expect(layer).toBeVisible(STAGE_TIMEOUT);
  await expect(layer).toHaveCount(1);
  expect(await page.locator("body").innerText()).not.toMatch(ANSWER);

  const cover = page.locator("[data-lady-layer] .sl-lady-reveal");
  const box = await cover.boundingBox();

  if (!box) {
    throw new Error("No answer to hold");
  }

  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await expect(page.locator("[data-lady-answer]")).toContainText(
    `${target.name} is ${isEvil(target) ? "Evil" : "Good"}.`,
  );
  await page.mouse.up();
  await expect(page.locator("[data-lady-answer]")).toHaveCount(0);

  await continueFrom(page, "[data-lady-layer]");
  await expect(layer).toHaveCount(0);

  for (let reload = 0; reload < 2; reload += 1) {
    await page.reload();
    await expect(page.locator("main[data-step='team_building']")).toBeVisible(
      STAGE_TIMEOUT,
    );
    await page.waitForTimeout(800);
    await expect(layer).toHaveCount(0);
  }

  await expect(watcherPage.locator("[data-lady-line]")).toContainText(
    holder.name,
    STAGE_TIMEOUT,
  );
  await expect(watcherPage.locator("[data-lady-layer]")).toHaveCount(0);
  expect(await watcherPage.locator("body").innerText()).not.toMatch(ANSWER);
});

test("a holder who stays away until the next Lady turn gets the answer card after that turn", async ({
  browser,
}) => {
  test.setTimeout(600_000);
  const t = await ladyTable(browser, {
    viewport: { width: 390, height: 844 },
    reducedMotion: "reduce",
  });

  await t.confirmAll();
  await t.quest(0, 0);
  await t.quest(1, 1);

  const first = await t.holder();
  const [target] = await t.eligible();

  if (!target) {
    throw new Error("A target");
  }

  const { page, dropped, reconnect } = await droppingAfterExamine(
    first,
    t.code,
    { offline: true },
  );

  await ladyRow(page, target).click();
  await expect(ladyRow(page, target)).toHaveAttribute("aria-pressed", "true");
  await holdFor(page, examineButton(page), 1300);
  expect(dropped()).toBe(true);

  await t.phase("team_building");
  await t.quest(2, 0);
  const second = await t.holder();
  const [next] = await t.eligible();

  if (!next) {
    throw new Error("A second target");
  }

  await reconnect();
  await expect(page.locator("main[data-step='lady']")).toContainText(
    `${second.name} holds the Lady and is choosing who to examine. Only ${second.name} will see the answer.`,
    STAGE_TIMEOUT,
  );
  await page.waitForTimeout(800);

  const layer = page.locator("[data-lady-layer]");

  await expect(layer).toHaveCount(0);

  await t.act(second, { type: "lady_examine", targetId: next.id });
  await t.phase("team_building");
  await continueFrom(page, "[data-lady-line]");

  await expect(layer).toBeVisible(STAGE_TIMEOUT);
  await expect(layer).toHaveCount(1);
  expect(await page.locator("body").innerText()).not.toMatch(ANSWER);

  const cover = page.locator("[data-lady-layer] .sl-lady-reveal");
  const box = await cover.boundingBox();

  if (!box) {
    throw new Error("No answer to hold");
  }

  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await expect(page.locator("[data-lady-answer]")).toContainText(
    `${target.name} is ${isEvil(target) ? "Evil" : "Good"}.`,
  );
  await page.mouse.up();

  await continueFrom(page, "[data-lady-layer]");
  await page.reload();
  await expect(page.locator("main[data-step='team_building']")).toBeVisible(
    STAGE_TIMEOUT,
  );
  await page.waitForTimeout(800);
  await expect(layer).toHaveCount(0);
});
