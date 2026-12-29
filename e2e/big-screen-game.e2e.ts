import { expect, test, type Page } from "@playwright/test";
import { BIG_SCREEN_REVEAL } from "../src/components/table/timelines";
import {
  closePlayers,
  holdClock,
  releaseClock,
  STAGE_TIMEOUT,
} from "./room-helpers";
import { cut, restore, socketSwitch } from "./socket-switch";
import {
  expectStep,
  watchGameTable,
  watchRoot,
  type WatchSeat,
} from "./watch-game-table";

test.afterEach(closePlayers);

const BIG = { viewport: { width: 1440, height: 900 } };

const ENDING_MS = 5500;

async function installClock(page: Page): Promise<void> {
  await page.clock.install();
}

async function passReveal(
  page: Page,
  kind: "vote" | "quest" | "ending",
  ms: number,
): Promise<void> {
  const root = watchRoot(page);

  await expect(root).toHaveAttribute(
    "data-big-screen-reveal",
    kind,
    STAGE_TIMEOUT,
  );
  await page.clock.fastForward(ms);
  await expect(root).not.toHaveAttribute("data-big-screen-reveal");
}

async function holdsFor(
  page: Page,
  kind: "vote" | "quest",
  ms: number,
  finish: () => Promise<void>,
): Promise<void> {
  const root = watchRoot(page);

  await holdClock(page);
  await finish();
  await expect(root).toHaveAttribute(
    "data-big-screen-reveal",
    kind,
    STAGE_TIMEOUT,
  );
  await page.clock.fastForward(ms - 500);
  await expect(root).toHaveAttribute("data-big-screen-reveal", kind);
  await page.clock.fastForward(500);
  await expect(root).not.toHaveAttribute("data-big-screen-reveal");
  await releaseClock(page);
}

function line(page: Page, key: string) {
  return page.locator(`[data-watch-line='${key}']`);
}

function tags(page: Page, status: string) {
  return page.locator(`[data-tag][data-status='${status}']`);
}

test("the big screen plays a whole game by itself and sends nothing but room:watch @6-check-9", async ({
  browser,
}) => {
  test.setTimeout(360_000);
  const table = await watchGameTable(
    browser,
    BIG,
    { ladyOfTheLake: true },
    installClock,
  );
  const { screen, seats } = table;
  const title = screen.getByTestId("watch-title");

  await table.start();
  await expect(title).toHaveText("Look at your phone.");
  await expect(line(screen, "ready")).toHaveText("0 of 5 ready");
  await table.confirm(seats.slice(0, 3));
  await expect(line(screen, "ready")).toHaveText("3 of 5 ready");
  await expect(tags(screen, "ready")).toHaveCount(3);
  await table.confirm(seats.slice(3));

  await expectStep(screen, "team_building");
  const first = await table.now();
  const leader = table.seatOf(first.leaderId);

  await expect(title).toHaveText(`${leader.name} is choosing a team of 2.`);
  await table.draft([seats[1]?.id ?? ""]);
  await expect(line(screen, "draft")).toHaveText(
    `Chosen so far: ${seats[1]?.name}.`,
  );
  await expect(tags(screen, "chosen")).toHaveCount(1);

  const team = await table.propose();

  await expectStep(screen, "team_vote");
  await table.vote("approve", seats.slice(0, 2));
  await expect(line(screen, "count")).toHaveText("2 of 5 have voted.");
  await expect(tags(screen, "voted")).toHaveCount(2);
  await expect(
    screen.locator(
      "[data-tag][data-status='approve'], [data-tag][data-status='reject']",
    ),
  ).toHaveCount(0);

  await holdsFor(screen, "vote", BIG_SCREEN_REVEAL.vote, async () => {
    await table.vote("approve", seats.slice(2));
    await expect(screen.locator("[data-tally]")).toContainText(
      "Approved 5 to 0.",
    );
    await expect(tags(screen, "approve")).toHaveCount(5);
  });
  await expectStep(screen, "quest");
  await expect(title).toHaveText("The team is on the quest.");

  await table.play(team, 1);
  await expect(line(screen, "count")).toHaveText("1 of 2 cards played");
  await expect(tags(screen, "played")).toHaveCount(0);
  await holdsFor(screen, "quest", BIG_SCREEN_REVEAL.quest, async () => {
    await table.play(team.slice(1));
    await expect(screen.locator("[data-outcome]")).toContainText(
      "Quest succeeded.",
    );
  });
  await expectStep(screen, "team_building");

  const second = await table.propose();

  await table.vote("approve");
  await passReveal(screen, "vote", BIG_SCREEN_REVEAL.vote);
  await table.play(second);
  await passReveal(screen, "quest", BIG_SCREEN_REVEAL.quest);

  await expectStep(screen, "lady");
  const lady = await table.now();
  const holder = table.seatOf(lady.phase?.holderId);

  await expect(line(screen, "choosing")).toHaveText(
    `${holder.name} holds the Lady of the Lake and is choosing who to examine.`,
  );
  const examined = await table.examine();

  await expectStep(screen, "team_building");
  await expect(screen.locator("[data-lady-line]")).toContainText(
    `${examined.holder.name} examined ${examined.target.name}. Only ${examined.holder.name} knows the answer.`,
  );

  const third = await table.propose();

  await table.vote("approve");
  await passReveal(screen, "vote", BIG_SCREEN_REVEAL.vote);
  await table.play(third);
  await passReveal(screen, "quest", BIG_SCREEN_REVEAL.quest);

  await expectStep(screen, "assassination");
  await expect(title).toHaveText("The Assassin is choosing.");
  const assassin = seats.find((s: WatchSeat) => s.role === "assassin");

  await expect(screen.locator("[data-watch-panel]")).not.toContainText(
    assassin?.name ?? "",
  );

  await table.assassinate();
  await expectStep(screen, "game_over");
  await passReveal(screen, "ending", ENDING_MS);
  await expect(title).toHaveText("Good wins");
  await expect(screen.locator("[data-roles]")).toBeVisible();
  await expect(tags(screen, "ready")).toHaveCount(0);

  expect(new Set(table.sent())).toEqual(new Set(["room:watch"]));
});

test("a big screen back on a new socket lands on the next step with no reveal", async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const table = await watchGameTable(
    browser,
    BIG,
    { ladyOfTheLake: false },
    async (page) => {
      await page.addInitScript(socketSwitch);
      await page.clock.install();
    },
  );
  const { screen, seats } = table;

  await table.start();
  await table.confirm(seats);
  await expectStep(screen, "team_building");
  await table.propose();
  await table.vote("approve", seats.slice(0, 4));
  await cut(screen);
  await table.vote("approve", seats.slice(4));
  await holdClock(screen);
  await restore(screen);

  await expectStep(screen, "quest");
  await expect(screen.getByTestId("watch-title")).toHaveText(
    "The team is on the quest.",
  );
  await expect(watchRoot(screen)).not.toHaveAttribute("data-big-screen-reveal");
  expect(new Set(table.sent())).toEqual(new Set(["room:watch"]));
});
