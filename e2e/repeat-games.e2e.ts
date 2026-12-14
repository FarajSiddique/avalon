import { expect, test, type Page } from "@playwright/test";
import { closePlayers } from "./room-helpers";
import { NARROW, settledCounts, statsTable } from "./scene-stats";

test.afterEach(closePlayers);

const HEAP_GROWTH_LIMIT = 0.1;

async function heapAfterGc(page: Page): Promise<number> {
  const cdp = await page.context().newCDPSession(page);

  await cdp.send("HeapProfiler.enable");
  await cdp.send("HeapProfiler.collectGarbage");
  await cdp.send("HeapProfiler.collectGarbage");
  const { usedSize } = await cdp.send("Runtime.getHeapUsage");

  await cdp.detach();

  return usedSize;
}

test("three games in one tab give back their GPU objects and memory", async ({
  browser,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "The forced GC needs Chromium's CDP");
  test.setTimeout(480_000);
  const table = await statsTable(browser, 5, [NARROW]);
  const [scene] = table.pages;

  if (!scene) {
    throw new Error("No scene page");
  }

  const after: Array<{
    game: number;
    geometries: number;
    textures: number;
    programs: number;
    heapBytes: number;
    heapMb: number;
  }> = [];

  for (let game = 1; game <= 3; game += 1) {
    if (game > 1) {
      await table.startAgain();
    }

    await table.confirmAll();
    await table.winQuests(3);
    await table.onStep("assassination");
    await table.assassinate(game % 2 === 1);
    await table.backToLobby();
    const counts = await settledCounts(scene);
    const heap = await heapAfterGc(scene);

    after.push({
      game,
      geometries: counts.geometries,
      textures: counts.textures,
      programs: counts.programs,
      heapBytes: heap,
      heapMb: Math.round((heap / 1024 / 1024) * 10) / 10,
    });
  }

  test.info().annotations.push({
    type: "after each game",
    description: JSON.stringify(after),
  });

  const [first, , third] = after;

  if (!first || !third) {
    throw new Error("Three games");
  }

  expect(
    {
      geometries: third.geometries,
      textures: third.textures,
      programs: third.programs,
    },
    `GPU objects after game 3 vs game 1: ${JSON.stringify(after)}`,
  ).toEqual({
    geometries: first.geometries,
    textures: first.textures,
    programs: first.programs,
  });
  expect(
    third.heapBytes,
    `JS heap after a forced GC: ${JSON.stringify(after)}`,
  ).toBeLessThanOrEqual(first.heapBytes * (1 + HEAP_GROWTH_LIMIT));
});
