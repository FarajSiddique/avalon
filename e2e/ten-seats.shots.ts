import { mkdirSync, renameSync } from "node:fs";
import path from "node:path";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { capturer } from "./game-capture";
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

const SIZES = [
  { width: 390, height: 844 },
  { width: 390, height: 667 },
  { width: 1440, height: 900 },
  { width: 1440, height: 720 },
];

const PHONE = { width: 390, height: 667 };

const CLIPS = path.join(
  import.meta.dirname,
  "..",
  "docs",
  "design",
  "screenshots",
  "game",
);

function idOf(player: HeldPlayer): string {
  return player.views.at(-1)?.you.id ?? "";
}

async function captureSizes(page: Page, name: string): Promise<void> {
  for (const viewport of SIZES) {
    await page.setViewportSize(viewport);
    await capturer(viewport.width, true)(page, `${name}-h${viewport.height}`);
  }

  await page.setViewportSize(PHONE);
}

test.describe("ten seats", { tag: "@3d-ten" }, () => {
  test("3d", async ({ browser }) => {
    test.setTimeout(480_000);
    const table = await startHeldGame(browser, NAMES, {
      reducedMotion: "reduce",
      viewport: PHONE,
    });
    const { code, players } = table;

    await table.hostPage.close();
    await confirmAll(table.asTable());
    const first = players[0];
    const view = first ? await currentView(first.held, code) : null;
    const leader = players.find((p) => idOf(p) === view?.leaderId);
    const size = view?.phase?.teamSize;

    if (!view || !leader || !size) {
      throw new Error("No leader to propose");
    }

    const team = [
      leader,
      ...players.filter((p) => p !== leader).slice(-(size - 1)),
    ];
    const watch = await openGamePage(leader, code);
    const picks = watch.getByRole("list", { name: "Team" });

    for (const member of team) {
      await picks
        .getByRole("button", { name: new RegExp(`^${member.name}`) })
        .click();
    }

    await expect(picks.locator("[aria-pressed='true']")).toHaveCount(size);
    await captureSizes(watch, "ten-pick");
    await watch.setViewportSize(PHONE);

    for (const member of team) {
      await picks
        .getByRole("button", { name: new RegExp(`^${member.name}`) })
        .click();
    }

    await expect(picks.locator("[aria-pressed='true']")).toHaveCount(0);
    const filmed = await browser.newContext({
      storageState: await leader.context.storageState(),
      viewport: PHONE,
      deviceScaleFactor: 2,
      reducedMotion: "no-preference",
      recordVideo: { dir: test.info().outputPath("video"), size: PHONE },
    });
    const lead = await filmed.newPage();

    await lead.goto(`/room/${code}`);
    await expect(lead.locator("main[data-step='team_building']")).toBeVisible(
      STAGE_TIMEOUT,
    );
    const list = lead.getByRole("list", { name: "Team" });

    await expect(list.getByRole("button")).toHaveCount(NAMES.length);
    await lead.waitForTimeout(1500);

    for (const member of team) {
      await list
        .getByRole("button", { name: new RegExp(`^${member.name}`) })
        .click();
      await lead.waitForTimeout(700);
    }

    await expect(list.locator("[aria-pressed='true']")).toHaveCount(size);
    await lead.getByRole("button", { name: "Propose this team" }).click();
    await expect(lead.locator("main[data-step='team_vote']")).toBeVisible(
      STAGE_TIMEOUT,
    );
    await lead.waitForTimeout(2000);
    const video = lead.video();

    await filmed.close();

    if (video) {
      mkdirSync(CLIPS, { recursive: true });
      renameSync(await video.path(), path.join(CLIPS, "ten-propose-390.webm"));
    }

    await expect(watch.locator("main[data-step='team_vote']")).toBeVisible(
      STAGE_TIMEOUT,
    );
    await captureSizes(watch, "ten-vote");

    for (const player of players) {
      const sent = await sendRequest(player.held, code, "game:action", {
        type: "vote",
        vote: "approve",
      });

      expect(sent.result?.ok, JSON.stringify(sent.result)).toBe(true);
    }

    await expect(watch.locator("main[data-step='quest']")).toBeVisible(
      STAGE_TIMEOUT,
    );
    const continueButton = watch
      .getByRole("region", { name: "The round" })
      .getByRole("button", { name: "Continue", exact: true });

    while ((await watch.locator("[data-vote-reveal]").count()) > 0) {
      await continueButton.click();
      await watch.waitForTimeout(300);
    }

    await expect(
      watch.getByRole("button", { name: "Show my cards" }),
    ).toBeVisible();
    await captureSizes(watch, "ten-quest");
  });
});

const TALL_PHONE = { width: 390, height: 844 };

async function drawFrames(page: Page, count: number): Promise<void> {
  await page.evaluate(
    (frames) =>
      new Promise<void>((done) => {
        let drawn = 0;

        const tick = () => {
          drawn += 1;

          if (drawn >= frames) {
            done();
          } else {
            requestAnimationFrame(tick);
          }
        };

        requestAnimationFrame(tick);
      }),
    count,
  );
}

async function timedTable(
  browser: Browser,
  names: ReadonlyArray<string>,
  turnTimer: 120 | null = 120,
) {
  const table = await startHeldGame(
    browser,
    names,
    { reducedMotion: "reduce", viewport: TALL_PHONE },
    async (host) => {
      const code = new URL(host.url()).pathname.split("/").at(-1) ?? "";
      const sent = await sendRequest(host, code, "lobby:settings", {
        optionalRoles: [],
        ladyOfTheLake: false,
        turnTimer,
      });

      expect(sent.result?.ok, JSON.stringify(sent.result)).toBe(true);
    },
  );
  const { code, players } = table;

  await table.hostPage.close();
  await confirmAll(table.asTable());
  const first = players[0] ? await currentView(players[0].held, code) : null;

  if (!first?.leaderId) {
    throw new Error("No leader");
  }

  const seats = first.players.map((p) => p.id);

  const seatAt = (offset: number) => {
    const id =
      seats[(seats.indexOf(first.leaderId ?? "") + offset) % seats.length];
    const player = players.find((p) => idOf(p) === id);

    if (!player) {
      throw new Error(`No seat ${offset} after the leader`);
    }

    return player;
  };

  const voteAll = async (vote: "approve" | "reject", skip?: HeldPlayer) => {
    for (const player of players.filter((p) => p !== skip)) {
      const sent = await sendRequest(player.held, code, "game:action", {
        type: "vote",
        vote,
      });

      expect(sent.result?.ok, JSON.stringify(sent.result)).toBe(true);
    }
  };

  const propose = async (leader: HeldPlayer) => {
    const view = await currentView(leader.held, code);
    const size = view?.phase?.teamSize ?? 0;
    const sent = await sendRequest(leader.held, code, "game:action", {
      type: "propose_team",
      playerIds: view?.players.slice(0, size).map((p) => p.id) ?? [],
    });

    expect(sent.result?.ok, JSON.stringify(sent.result)).toBe(true);
  };

  return { code, players, seatAt, voteAll, propose };
}

async function continueReveal(page: Page): Promise<void> {
  const reveal = page.locator("[data-vote-reveal]");
  const bar = page.locator("[data-panel-fold]");

  while ((await reveal.count()) > 0) {
    await page
      .getByRole("region", { name: "The round" })
      .getByRole("button", { name: "Continue", exact: true })
      .click(STAGE_TIMEOUT);
    await expect(reveal.or(bar).first()).toBeVisible(STAGE_TIMEOUT);
  }
}

test.describe("phone panel fold", { tag: "@3d-ten" }, () => {
  test("fold", async ({ browser }) => {
    test.setTimeout(480_000);
    const { code, seatAt, propose } = await timedTable(browser, NAMES);
    const watcher = seatAt(2);
    const watch = await openGamePage(watcher, code);
    const bar = watch.locator("[data-panel-fold]");
    const phone = capturer(390, true);
    const desk = capturer(1440, true);

    await expect(watch.locator("main[data-step='team_building']")).toBeVisible(
      STAGE_TIMEOUT,
    );
    await expect(bar).toHaveAttribute("aria-expanded", "false");
    await phone(watch, "ten-fold-pick-folded");
    await bar.click();
    await expect(watch.locator("[data-step-panel]")).toBeVisible();
    await phone(watch, "ten-fold-pick-open");
    await bar.click();
    await expect(bar).toHaveAttribute("aria-expanded", "false");
    await watch.setViewportSize({ width: 1440, height: 900 });
    await expect(bar).toHaveCount(0);
    await desk(watch, "ten-fold-pick");
    await watch.setViewportSize(TALL_PHONE);

    await propose(seatAt(0));
    await expect(watch.locator("main[data-step='team_vote']")).toBeVisible(
      STAGE_TIMEOUT,
    );
    const approve = watch.getByRole("button", {
      name: "Approve",
      exact: true,
    });

    await expect(approve).toBeVisible();
    await phone(watch, "ten-fold-vote-open");
    await watch.setViewportSize({ width: 1440, height: 900 });
    await expect(bar).toHaveCount(0);
    await desk(watch, "ten-fold-vote");
    await watch.setViewportSize(TALL_PHONE);
    await approve.click();
    await expect(approve).toBeHidden();
    await expect(bar).toHaveAttribute("aria-expanded", "true");
    await bar.click();
    await expect(bar).toHaveAttribute("aria-expanded", "false");
    await phone(watch, "ten-fold-vote-voted-folded");
  });

  test("fold video", async ({ browser }) => {
    test.setTimeout(480_000);
    const { code, seatAt, voteAll, propose } = await timedTable(
      browser,
      NAMES,
      null,
    );
    const watcher = seatAt(2);
    const watch = await openGamePage(watcher, code);

    await propose(seatAt(0));
    await voteAll("reject");
    await expect(watch.locator("[data-vote-reveal]")).toBeVisible(
      STAGE_TIMEOUT,
    );
    await continueReveal(watch);
    const filmed = await browser.newContext({
      storageState: await watcher.context.storageState(),
      viewport: TALL_PHONE,
      deviceScaleFactor: 2,
      reducedMotion: "no-preference",
      recordVideo: { dir: test.info().outputPath("video"), size: TALL_PHONE },
    });
    const film = await filmed.newPage();
    const filmBar = film.locator("[data-panel-fold]");

    await film.goto(`/room/${code}`);
    await expect(filmBar).toHaveAttribute(
      "aria-expanded",
      "false",
      STAGE_TIMEOUT,
    );
    await drawFrames(film, 90);
    await filmBar.click();
    await expect(film.locator("[data-step-panel]")).toBeVisible();
    await drawFrames(film, 90);
    await filmBar.click();
    await expect(film.locator("[data-step-panel]")).toBeHidden();
    await drawFrames(film, 45);
    const history = film.getByRole("button", { name: /^Vote history/ });

    await history.click();
    await expect(history).toHaveAttribute("aria-expanded", "true");
    const lastRow = film
      .locator("section[aria-label='Vote history'] ol > li")
      .last();

    await lastRow.scrollIntoViewIfNeeded();
    await expect(lastRow).toBeInViewport();
    await drawFrames(film, 120);
    await filmBar.click();
    await expect(film.locator("[data-step-panel]")).toBeVisible();
    await drawFrames(film, 90);
    await filmBar.click();
    await expect(film.locator("[data-step-panel]")).toBeHidden();
    await drawFrames(film, 60);

    await propose(seatAt(1));
    await voteAll("reject");
    await expect(film.locator("[data-vote-reveal]")).toBeVisible(STAGE_TIMEOUT);
    await drawFrames(film, 60);
    await continueReveal(film);
    await expect(
      film.getByRole("button", { name: "Propose this team" }),
    ).toBeVisible(STAGE_TIMEOUT);
    await expect(filmBar).toHaveAttribute("aria-expanded", "true");
    await drawFrames(film, 150);
    const video = film.video();

    await filmed.close();

    if (video) {
      mkdirSync(CLIPS, { recursive: true });
      renameSync(await video.path(), path.join(CLIPS, "ten-fold-390.webm"));
    }
  });

  test("fold, five seats", async ({ browser }) => {
    test.setTimeout(240_000);
    const { code, seatAt } = await timedTable(browser, NAMES.slice(0, 5));
    const watch = await openGamePage(seatAt(2), code);

    await expect(watch.locator("main[data-step='team_building']")).toBeVisible(
      STAGE_TIMEOUT,
    );
    await expect(watch.locator("[data-panel-fold]")).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    await capturer(390, true)(watch, "five-fold-pick-folded");
  });
});
