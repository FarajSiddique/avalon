import { expect, test, type Locator, type Page } from "@playwright/test";
import { openSection } from "./lady-table";
import {
  closePlayers,
  confirmAll,
  currentView,
  openGamePage,
  sendRequest,
  STAGE_TIMEOUT,
  startHeldGame,
  type HeldPlayer,
} from "./room-helpers";

test.afterEach(closePlayers);

const NAMES = [
  "Wren",
  "Ansel",
  "Bram",
  "Cora",
  "Dov",
  "Elsie",
  "Finch",
  "Greer",
  "Hale",
  "Ivo",
];

const PHONE = { width: 390, height: 844 };

function foldBar(page: Page): Locator {
  return page.locator("[data-panel-fold]");
}

async function continueReveal(page: Page): Promise<void> {
  const round = page.getByRole("region", { name: "The round" });
  const reveal = page.locator("[data-vote-reveal]");

  while ((await reveal.count()) > 0) {
    await round
      .getByRole("button", { name: "Continue", exact: true })
      .click(STAGE_TIMEOUT);
    await expect(reveal.or(foldBar(page)).first()).toBeVisible(STAGE_TIMEOUT);
  }
}

async function expectFolded(page: Page, name: string): Promise<void> {
  const bar = foldBar(page);

  await expect(bar).toHaveAttribute("aria-expanded", "false");
  await expect(bar).toHaveAccessibleName(`Show ${name}`);
  await expect(page.locator("[data-step-panel]")).toBeHidden();
  expect(
    await page
      .locator("[data-step-panel]")
      .evaluate((el) => el.closest("[inert]") !== null),
  ).toBe(true);
}

async function expectOpenAtFullHeight(page: Page): Promise<void> {
  const bar = foldBar(page);

  await expect(bar).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator("[data-step-panel]")).toBeVisible();
  const body = page.locator(".sl-panel-fold__body");
  const heights = await body.evaluate((el) => ({
    shown: el.getBoundingClientRect().height,
    full: el.firstElementChild?.scrollHeight ?? 0,
  }));

  expect(heights.full).toBeGreaterThan(0);
  expect(Math.abs(heights.shown - heights.full)).toBeLessThanOrEqual(1);
}

async function rejectTeam(
  players: ReadonlyArray<HeldPlayer>,
  byId: Map<string, HeldPlayer>,
  code: string,
  voter?: { player: HeldPlayer; page: Page },
): Promise<void> {
  const first = players[0];
  const view = first ? await currentView(first.held, code) : null;
  const leader = view?.leaderId ? byId.get(view.leaderId) : undefined;
  const size = view?.phase?.teamSize;

  if (!view || !leader || !size) {
    throw new Error("No leader to propose");
  }

  const proposed = await sendRequest(leader.held, code, "game:action", {
    type: "propose_team",
    playerIds: view.players.slice(0, size).map((p) => p.id),
  });

  expect(proposed.result?.ok, JSON.stringify(proposed.result)).toBe(true);

  if (voter) {
    const { page } = voter;
    const bar = foldBar(page);
    const reject = page.getByRole("button", { name: "Reject", exact: true });

    await expect(page.locator("main[data-step='team_vote']")).toBeVisible(
      STAGE_TIMEOUT,
    );
    await expect(bar).toHaveAttribute("aria-expanded", "true");
    await expect(bar).toHaveAccessibleName("Hide the vote");
    await reject.click();
    await expect(reject).toBeHidden();
    await expect(bar).toHaveAttribute("aria-expanded", "true");
    await expect(page.locator("[data-step-panel]")).toBeVisible();
  }

  for (const player of players.filter((p) => p !== voter?.player)) {
    const sent = await sendRequest(player.held, code, "game:action", {
      type: "vote",
      vote: "reject",
    });

    expect(sent.result?.ok, JSON.stringify(sent.result)).toBe(true);
  }
}

test("on a phone the turn panel folds under its timer bar, and opens on your turn", async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const table = await startHeldGame(
    browser,
    NAMES,
    { reducedMotion: "reduce", viewport: PHONE },
    async (host) => {
      const code = new URL(host.url()).pathname.split("/").at(-1) ?? "";
      const sent = await sendRequest(host, code, "lobby:settings", {
        optionalRoles: [],
        ladyOfTheLake: false,
        turnTimer: 120,
      });

      expect(sent.result?.ok, JSON.stringify(sent.result)).toBe(true);
    },
  );
  const { code, players } = table;

  await table.hostPage.close();
  await confirmAll(table.asTable());
  const byId = new Map<string, HeldPlayer>();

  for (const player of players) {
    const seen = await currentView(player.held, code);

    if (seen) {
      byId.set(seen.you.id, player);
    }
  }

  const first = players[0] ? await currentView(players[0].held, code) : null;

  if (!first?.leaderId) {
    throw new Error("No leader");
  }

  const seats = first.players.map((p) => p.id);
  const watcher = byId.get(
    seats[(seats.indexOf(first.leaderId) + 2) % seats.length] ?? "",
  );

  if (!watcher) {
    throw new Error("No third seat");
  }

  const page = await openGamePage(watcher, code);
  const bar = foldBar(page);

  await expect(page.locator("main[data-step='team_building']")).toBeVisible(
    STAGE_TIMEOUT,
  );
  await expectFolded(page, "the team pick");
  expect((await bar.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  await expect(bar).toHaveText(/\d:\d\d/);

  await bar.click();
  await expectOpenAtFullHeight(page);
  await expect(page.getByRole("list", { name: "Team" })).toBeVisible();
  await expect(bar).toBeFocused();

  await rejectTeam(players, byId, code);
  await expect(page.locator("[data-vote-reveal]")).toBeVisible(STAGE_TIMEOUT);
  await expect(bar).toHaveCount(0);
  await continueReveal(page);

  await expect(page.locator("main[data-step='team_building']")).toBeVisible(
    STAGE_TIMEOUT,
  );
  await expectOpenAtFullHeight(page);

  await bar.click();
  await expectFolded(page, "the team pick");
  await expect(bar).toBeFocused();

  await openSection(page, /^Quests/);
  await openSection(page, /^Vote history/);
  const sheet = page.getByRole("region", { name: "The round" });
  const sheetBox = await sheet.boundingBox();

  if (!sheetBox) {
    throw new Error("No sheet");
  }

  for (const section of ["quests", "history"]) {
    const box = await page
      .locator(`[data-section='${section}'] .sl-disclosure__body`)
      .boundingBox();

    expect(box?.x).toBeGreaterThanOrEqual(sheetBox.x);
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(
      sheetBox.x + sheetBox.width,
    );
    expect(box?.y).toBeGreaterThanOrEqual(sheetBox.y);
  }

  const lastRow = page
    .locator("section[aria-label='Vote history'] ol > li")
    .last();

  await lastRow.scrollIntoViewIfNeeded();
  await expect(lastRow).toBeInViewport();
  await expect(lastRow).toBeVisible();

  await rejectTeam(players, byId, code, { player: watcher, page });
  await expect(page.locator("[data-vote-reveal]")).toBeVisible(STAGE_TIMEOUT);
  await continueReveal(page);

  await expect(
    page.getByRole("button", { name: "Propose this team" }),
  ).toBeVisible(STAGE_TIMEOUT);
  await expectOpenAtFullHeight(page);
  await expect(bar).toHaveAccessibleName("Hide the team pick");

  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(
    page.getByRole("button", { name: "Propose this team" }),
  ).toBeVisible();
  await expect(bar).toHaveCount(0);
});
