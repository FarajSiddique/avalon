import { expect, test, type Browser, type Page } from "@playwright/test";
import { screenKey } from "../src/client/screen-token";
import {
  BIG_SCREEN_REVEAL,
  REVEAL_TIMELINE,
} from "../src/components/table/timelines";
import { openMenu } from "./game-menu";
import {
  closePlayers,
  confirmAll,
  currentView,
  type HeldPlayer,
  holdClock,
  newPlayer,
  onStage,
  sendRequest,
  STAGE_TIMEOUT,
  startHeldGame,
} from "./room-helpers";

declare global {
  interface Window {
    __controllerCues?: Array<string>;
  }
}

test.afterEach(closePlayers);

const PHONE = { viewport: { width: 390, height: 844 } };
const BIG = { viewport: { width: 1440, height: 900 } };
const NAMES = ["Wren", "Ansel", "Bram", "Cora", "Dov"];
const EARLY = 300;

const controller = (page: Page) => page.getByTestId("controller");
const resultLine = (page: Page) => page.locator("[data-result-line]");
const bigScreenReveal = (page: Page, kind: string) =>
  page.locator(`main[data-watch-root][data-big-screen-reveal='${kind}']`);

function code(host: Page): string {
  const match = /\/room\/([A-Z]{4})/.exec(host.url());

  if (!match?.[1]) {
    throw new Error(`No room code in ${host.url()}`);
  }

  return match[1];
}

async function openBigScreen(
  browser: Browser,
  code: string,
  host: Page,
  token: string | null = null,
) {
  const screen = await newPlayer(browser, BIG);

  if (token) {
    await screen.context.addInitScript(
      ([key, value]) => window.localStorage.setItem(key, value),
      [screenKey(code), token] as const,
    );
  }

  await screen.page.goto(`/room/${code}/watch`);
  await onStage(screen.page);
  await screen.page
    .getByRole("button", { name: "Start the big screen" })
    .click();

  if (!token) {
    const sheet = host.getByTestId("screen-request");

    await sheet.getByRole("button", { name: "Allow" }).click();
    await expect(sheet).toHaveCount(0);
  }

  return screen;
}

async function openPhone(player: HeldPlayer, room: string): Promise<Page> {
  const page = await player.context.newPage();

  await page.setViewportSize(PHONE.viewport);
  await page.goto(`/room/${room}`);
  await expect(controller(page)).toBeVisible(STAGE_TIMEOUT);

  return page;
}

async function storedToken(screen: Page, code: string): Promise<string> {
  const token = await screen.evaluate(
    (key) => window.localStorage.getItem(key),
    screenKey(code),
  );

  if (!token) {
    throw new Error("The big screen kept no token");
  }

  return token;
}

async function expectController(page: Page, phase: string): Promise<void> {
  await expect(controller(page)).toHaveAttribute(
    "data-controller",
    phase,
    STAGE_TIMEOUT,
  );
  await expect(page.locator("[data-stage-host]")).toHaveCount(0);
}

async function expectTable(page: Page): Promise<void> {
  await expect(page.locator("[data-stage-host]")).toHaveCount(1, STAGE_TIMEOUT);
  await expect(controller(page)).toHaveCount(0);
}

async function seeRoleAndConfirm(page: Page): Promise<void> {
  const card = page.locator(".sl-skycard");
  const box = await card.boundingBox();

  if (!box) {
    throw new Error("No role card");
  }

  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await expect(card).toHaveAttribute("aria-pressed", "true");
  await page.mouse.up();
  await page.getByRole("button", { name: "I’m ready" }).click();
  await expect(page.locator("[data-eyes-up]")).toBeVisible();
}

async function fastForward(pages: ReadonlyArray<Page>, ms: number) {
  await Promise.all(pages.map((page) => page.clock.fastForward(ms)));
}

async function heardCues(page: Page): Promise<Array<string>> {
  return page.evaluate(() => window.__controllerCues ?? []);
}

test("one round on a big screen: the phones are controllers and no result shows before the big screen's hold ends @6-check-7", async ({
  browser,
}) => {
  test.setTimeout(300_000);
  let screen: Page | null = null;
  const game = await startHeldGame(browser, NAMES, PHONE, async (host) => {
    screen = (await openBigScreen(browser, code(host), host)).page;
  });
  const guests = await Promise.all(
    game.players.slice(1).map((player) => openPhone(player, game.code)),
  );
  const phones = [game.hostPage, ...guests];

  if (!screen) {
    throw new Error("No big screen");
  }

  const big: Page = screen;

  for (const phone of phones) {
    await expectController(phone, "role_reveal");
    await phone.evaluate(() => {
      window.__controllerCues = [];
      window.addEventListener("avalon:cue", (event) => {
        window.__controllerCues?.push(event.type);
      });
    });
  }

  for (const phone of phones) {
    await seeRoleAndConfirm(phone);
  }

  for (const phone of phones) {
    await expectController(phone, "team_building");
  }

  const leaders: Array<Page> = [];

  for (const phone of phones) {
    if (
      (await phone.getByRole("heading", { name: "Choose your team" }).count()) >
      0
    ) {
      leaders.push(phone);
    }
  }

  const [leader] = leaders;

  expect(leaders).toHaveLength(1);

  if (!leader) {
    throw new Error("No leader");
  }

  for (const phone of phones.filter((p) => p !== leader)) {
    await expect(phone.locator("[data-eyes-up]")).toContainText(
      "is choosing a team.",
    );
  }

  const picks = leader.getByRole("list", { name: "Team" }).getByRole("button");

  await picks.nth(0).click();
  await picks.nth(1).click();
  await leader.getByRole("button", { name: "Propose this team" }).click();

  for (const phone of phones) {
    await expectController(phone, "team_vote");
  }

  const everyone = [...phones, big];

  for (const page of everyone) {
    await holdClock(page);
  }

  for (const phone of phones) {
    await phone.getByRole("button", { name: "Approve", exact: true }).click();
  }

  for (const phone of phones) {
    await expect(controller(phone)).toHaveAttribute("data-holding", "vote");
    await expect(phone.locator("[data-eyes-up]")).toBeVisible();
    await expect(resultLine(phone)).toHaveCount(0);
  }

  await expect(bigScreenReveal(big, "vote")).toHaveCount(1);
  await fastForward(everyone, BIG_SCREEN_REVEAL.vote - EARLY);
  await expect(bigScreenReveal(big, "vote")).toHaveCount(1);

  for (const phone of phones) {
    await expect(resultLine(phone)).toHaveCount(0);
  }

  await fastForward(everyone, EARLY * 2);
  await expect(bigScreenReveal(big, "vote")).toHaveCount(0);

  for (const phone of phones) {
    await expect(resultLine(phone)).toHaveText("Team approved, 5 to 0");
    await expectController(phone, "quest");
  }

  const team: Array<Page> = [];

  for (const phone of phones) {
    if (
      (await phone.getByRole("button", { name: "Show my cards" }).count()) > 0
    ) {
      team.push(phone);
    } else {
      await expect(phone.locator("[data-eyes-up]")).toBeVisible();
    }
  }

  expect(team).toHaveLength(2);

  for (const phone of team) {
    await phone.getByRole("button", { name: "Show my cards" }).click();
    await phone.getByRole("button", { name: "Success", exact: true }).click();
  }

  for (const phone of phones) {
    await expect(controller(phone)).toHaveAttribute("data-holding", "quest");
    await expect(resultLine(phone)).toHaveCount(0);
  }

  await expect(bigScreenReveal(big, "quest")).toHaveCount(1);
  await fastForward(everyone, BIG_SCREEN_REVEAL.quest - EARLY);
  await expect(bigScreenReveal(big, "quest")).toHaveCount(1);

  for (const phone of phones) {
    await expect(resultLine(phone)).toHaveCount(0);
  }

  await fastForward(everyone, EARLY * 2);
  await expect(bigScreenReveal(big, "quest")).toHaveCount(0);

  for (const phone of phones) {
    await expect(resultLine(phone)).toHaveText("Quest succeeded, no Fails");
    await expectController(phone, "team_building");
    expect(await heardCues(phone)).toEqual([]);
  }
});

test("a vote result open on a phone finishes its own rest when a big screen attaches", async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const game = await startHeldGame(browser, NAMES, PHONE);
  const phone = game.hostPage;

  await confirmAll(game.asTable());
  await expectTable(phone);
  const seats = await Promise.all(
    game.players.map(async (player) => ({
      player,
      view: await currentView(player.held, game.code),
    })),
  );
  const first = seats[0]?.view;
  const leader = seats.find((s) => s.view?.you.id === first?.leaderId);

  if (!first || !leader) {
    throw new Error("No leader");
  }

  const proposed = await sendRequest(
    leader.player.held,
    game.code,
    "game:action",
    {
      type: "propose_team",
      playerIds: first.players
        .slice(0, first.phase?.teamSize ?? 2)
        .map((p) => p.id),
    },
  );

  expect(proposed.result?.ok, JSON.stringify(proposed.result)).toBe(true);
  const approve = phone.getByRole("button", { name: "Approve", exact: true });

  await expect(approve).toBeVisible(STAGE_TIMEOUT);
  await holdClock(phone);

  for (const { player } of seats.slice(1)) {
    const voted = await sendRequest(player.held, game.code, "game:action", {
      type: "vote",
      vote: "approve",
    });

    expect(voted.result?.ok, JSON.stringify(voted.result)).toBe(true);
  }

  await approve.click();

  const result = phone.locator("[data-vote-reveal='approved']");
  const round = phone.getByRole("region", { name: "The round" });

  await expect(result).toBeVisible(STAGE_TIMEOUT);
  await phone.clock.fastForward(REVEAL_TIMELINE.end);
  await expect(round.getByRole("button", { name: "Skip" })).toBeVisible();
  await expect(
    round.getByRole("button", { name: "Continue", exact: true }),
  ).toHaveCount(0);

  const screen = await openBigScreen(browser, game.code, phone);

  await expect(screen.page.locator("main[data-watch-root]")).toHaveAttribute(
    "data-step",
    "quest",
    STAGE_TIMEOUT,
  );
  await expect(result).toBeVisible();
  await expect(controller(phone)).toHaveCount(0);

  await phone.clock.fastForward(REVEAL_TIMELINE.rest - REVEAL_TIMELINE.end);
  await expect(result).toHaveCount(0);
  await phone.clock.fastForward(BIG_SCREEN_REVEAL.vote - REVEAL_TIMELINE.rest);
  await expectController(phone, "quest");
});

test("closing the big screen returns every phone to the table, opening it again makes them controllers @6-check-8", async ({
  browser,
}) => {
  test.setTimeout(300_000);
  let screen: Page | null = null;
  const game = await startHeldGame(browser, NAMES, PHONE, async (host) => {
    screen = (await openBigScreen(browser, code(host), host)).page;
  });
  const [, second, third] = game.players;

  if (!screen || !second || !third) {
    throw new Error("Not enough seats");
  }

  const first: Page = screen;
  const host = game.hostPage;
  const guest = await openPhone(second, game.code);
  const here = await openPhone(third, game.code);
  const controllers = [host, guest];

  for (const phone of [...controllers, here]) {
    await expectController(phone, "role_reveal");
  }

  await openMenu(here);
  await here.getByRole("switch", { name: "Show the table here" }).click();
  await here.keyboard.press("Escape");
  await expectTable(here);
  const token = await storedToken(first, game.code);

  await first.context().close();

  for (const phone of [...controllers, here]) {
    await expectTable(phone);
  }

  const resumed = await openBigScreen(browser, game.code, host, token);

  for (const phone of controllers) {
    await expectController(phone, "role_reveal");
  }

  await expectTable(here);
  await resumed.context.close();

  for (const phone of [...controllers, here]) {
    await expectTable(phone);
  }

  await openBigScreen(browser, game.code, host);

  for (const phone of controllers) {
    await expectController(phone, "role_reveal");
  }

  await expectTable(here);
});
