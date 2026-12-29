import { expect, test, type Page } from "@playwright/test";
import {
  assassinationView,
  PLAYER_IDS,
  tableViews,
} from "../src/components/table/table-fixtures";
import type { GameView } from "../src/shared/views";
import { mockedRoom } from "./mock-room";
import { closePlayers, newPlayer } from "./room-helpers";

test.afterEach(closePlayers);

const PHONE = {
  viewport: { width: 390, height: 844 },
  reducedMotion: "reduce",
} as const;
const SHORT_PHONE = {
  viewport: { width: 375, height: 667 },
  reducedMotion: "reduce",
} as const;

const SMALL_PHONE = {
  viewport: { width: 320, height: 568 },
  reducedMotion: "reduce",
} as const;

const SIDEWAYS_PHONE = {
  viewport: { width: 667, height: 375 },
  reducedMotion: "reduce",
} as const;

const MERLIN_TEAM_TIP =
  "Steer the table away from Evil, but don't be right every time.";
const TWO_FAILS = "This quest needs two Fails. Yours alone won't sink it.";
const LAST_SHOT = "Who kept avoiding Evil without saying why?";

const resolved: GameView = assassinationView(true);
const lastQuest: GameView = {
  ...resolved,
  quests: resolved.quests.map((quest, index) =>
    index === 3 ? { teamSize: 4, failsRequired: 2, status: "current" } : quest,
  ),
  questIndex: 3,
  score: { good: 2, evil: 1 },
  phase: {
    name: "quest",
    teamIds: [
      PLAYER_IDS.wren,
      PLAYER_IDS.mira,
      PLAYER_IDS.isolde,
      PLAYER_IDS.tobias,
    ],
    playedIds: [PLAYER_IDS.wren, PLAYER_IDS.mira, PLAYER_IDS.isolde],
    playedCount: 3,
    onTeam: true,
    yourCard: "success",
  },
};

const longest: GameView = {
  ...tableViews.propose,
  players: tableViews.propose.players.map((player, index) => ({
    ...player,
    name: `Bartholomew the ${index}th`,
  })),
  settings: {
    ...tableViews.propose.settings,
    optionalRoles: ["percival", "morgana", "mordred"],
  },
  you: {
    ...tableViews.propose.you,
    role: "assassin",
    alignment: "evil",
    knowledge: {
      kind: "evil",
      allyIds: [PLAYER_IDS.kay, PLAYER_IDS.bram, PLAYER_IDS.mira],
    },
  },
};

const longestLady: GameView = {
  ...longest,
  settings: { ...longest.settings, ladyOfTheLake: true },
  you: { ...longest.you, role: "minion" },
  ladyHolderId: longest.you.id,
  phase: {
    name: "lady",
    holderId: longest.you.id,
    eligibleIds: [PLAYER_IDS.ansel, PLAYER_IDS.tobias],
  },
};

const longestMerlin: GameView = {
  ...longestLady,
  settings: { ...longestLady.settings, optionalRoles: ["morgana", "oberon"] },
  you: {
    ...longestLady.you,
    role: "merlin",
    alignment: "good",
    knowledge: {
      kind: "merlin",
      evilIds: [
        PLAYER_IDS.kay,
        PLAYER_IDS.bram,
        PLAYER_IDS.mira,
        PLAYER_IDS.tobias,
      ],
    },
  },
};

const LONGEST = [
  { card: "team", view: longest },
  { card: "Minion's Lady", view: longestLady },
  { card: "Merlin's Lady", view: longestMerlin },
] as const;

const SCREENS = [
  { name: "table", bigScreen: false },
  { name: "controller", bigScreen: true },
] as const;

async function hold(page: Page): Promise<void> {
  const button = page.locator("button[data-role-peek]");

  await button.scrollIntoViewIfNeeded();
  const box = await button.boundingBox();

  if (!box) {
    throw new Error("No Your role button to hold");
  }

  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await expect(page.locator("[data-role-peek-card]")).toBeVisible();
}

for (const { name, bigScreen } of SCREENS) {
  test(
    `the tip is in the page only while the card is held, on the ${name}`,
    { tag: "@10b-check-4" },
    async ({ browser }) => {
      const { page } = await newPlayer(browser, PHONE);

      await mockedRoom(
        page,
        { ...tableViews.propose, bigScreen },
        { scene: false },
      );

      const tip = page.locator("[data-role-tip]");

      const gone = async () => {
        await expect(page.locator("[data-role-peek-card]")).toHaveCount(0);
        await expect(tip).toHaveCount(0);
        expect(await page.content()).not.toContain("Steer the table");
      };

      await gone();
      await hold(page);
      await expect(tip).toHaveText(MERLIN_TEAM_TIP);
      await expect(tip).toBeInViewport({ ratio: 1 });
      await page.mouse.up();
      await gone();

      await hold(page);
      await expect(tip).toHaveText(MERLIN_TEAM_TIP);
      await page.evaluate(() => window.dispatchEvent(new Event("blur")));
      await gone();
      await page.mouse.up();

      await hold(page);
      await expect(tip).toHaveText(MERLIN_TEAM_TIP);
      await page.evaluate(() => {
        Object.defineProperty(document, "hidden", {
          configurable: true,
          value: true,
        });
        document.dispatchEvent(new Event("visibilitychange"));
      });
      await gone();
      await page.mouse.up();
    },
  );

  test(`the tip does not give away the final quest on the ${name}`, async ({
    browser,
  }) => {
    const { page } = await newPlayer(browser, PHONE);
    const room = await mockedRoom(
      page,
      { ...lastQuest, bigScreen },
      { clock: "frozen", scene: false },
    );
    const tip = page.locator("[data-role-tip]");

    await hold(page);
    await expect(tip).toHaveText(TWO_FAILS);
    room.send({ ...resolved, bigScreen });
    await expect(
      page.locator(
        bigScreen ? "main[data-holding='quest']" : "[data-quest-reveal]",
      ),
    ).toHaveCount(1);
    await expect(page.getByText(LAST_SHOT)).toHaveCount(0);
    await page.mouse.up();
    await hold(page);
    await expect(tip).toHaveText(TWO_FAILS);
    await page.mouse.up();
    await page.clock.fastForward(20_000);
    await expect(
      page.locator("main[data-holding='quest'], [data-quest-reveal]"),
    ).toHaveCount(0);
    await hold(page);
    await expect(tip).toHaveText(LAST_SHOT);
    await page.mouse.up();
  });

  for (const { card, view } of LONGEST) {
    const phones = bigScreen
      ? [PHONE, SHORT_PHONE, SMALL_PHONE, SIDEWAYS_PHONE]
      : [PHONE, SHORT_PHONE, SIDEWAYS_PHONE];

    for (const phone of phones) {
      test(`the longest ${card} card fits on the ${name} at ${phone.viewport.width}`, async ({
        browser,
      }) => {
        const { page } = await newPlayer(browser, phone);

        await mockedRoom(page, { ...view, bigScreen }, { scene: false });
        await hold(page);

        const panel = page.locator("[data-role-peek-card] > div");
        const cut = await panel.evaluate(
          (node) => node.scrollHeight - node.clientHeight,
        );

        expect(cut).toBeLessThanOrEqual(0);
        await expect(page.locator("[data-role-tip]")).toBeInViewport({
          ratio: 1,
        });
        await expect(page.getByText("Let go to hide it again.")).toBeInViewport(
          { ratio: 1 },
        );
        await page.mouse.up();
      });
    }
  }
}
