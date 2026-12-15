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

const TALL_PHONE = { width: 390, height: 844 };

async function holdOnScreen(page: Page, millis: number): Promise<void> {
  await page.evaluate(
    (hold) =>
      new Promise<void>((done) => {
        let start: number | null = null;
        let drawn = 0;

        const tick = (now: number) => {
          start ??= now;
          drawn += 1;

          if (drawn >= 2 && now - start >= hold) {
            done();
          } else {
            requestAnimationFrame(tick);
          }
        };

        requestAnimationFrame(tick);
      }),
    millis,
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

test.describe("phone panel fold 390", { tag: "@3b-vote" }, () => {
  test("fold", async ({ browser }) => {
    test.setTimeout(480_000);
    const { code, seatAt, propose } = await timedTable(browser, NAMES);
    const watcher = seatAt(2);
    const watch = await openGamePage(watcher, code);
    const bar = watch.locator("[data-panel-fold]");
    const phone = capturer(390, true);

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
    await watch.close();
    await holdOnScreen(film, 1500);
    await filmBar.click();
    await expect(film.locator("[data-step-panel]")).toBeVisible();
    await holdOnScreen(film, 1500);
    await filmBar.click();
    await expect(film.locator("[data-step-panel]")).toBeHidden();
    await holdOnScreen(film, 750);
    const history = film.getByRole("button", { name: /^Vote history/ });

    await history.click();
    await expect(history).toHaveAttribute("aria-expanded", "true");
    const lastRow = film
      .locator("section[aria-label='Vote history'] ol > li")
      .last();

    await lastRow.scrollIntoViewIfNeeded();
    await expect(lastRow).toBeInViewport();
    await holdOnScreen(film, 2000);
    await filmBar.click();
    await expect(film.locator("[data-step-panel]")).toBeVisible();
    await holdOnScreen(film, 1500);
    await filmBar.click();
    await expect(film.locator("[data-step-panel]")).toBeHidden();
    await holdOnScreen(film, 1000);

    await propose(seatAt(1));
    await voteAll("reject");
    await expect(film.locator("[data-vote-reveal]")).toBeVisible(STAGE_TIMEOUT);
    await holdOnScreen(film, 1000);
    await continueReveal(film);
    await expect(
      film.getByRole("button", { name: "Propose this team" }),
    ).toBeVisible(STAGE_TIMEOUT);
    await expect(filmBar).toHaveAttribute("aria-expanded", "true");
    await holdOnScreen(film, 2500);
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

test.describe("phone panel fold 1440", { tag: "@3b-vote" }, () => {
  test("fold", async ({ browser }) => {
    test.setTimeout(480_000);
    const { code, seatAt, propose } = await timedTable(browser, NAMES);
    const watch = await openGamePage(seatAt(2), code);
    const bar = watch.locator("[data-panel-fold]");
    const desk = capturer(1440, true);

    await watch.setViewportSize({ width: 1440, height: 900 });
    await expect(watch.locator("main[data-step='team_building']")).toBeVisible(
      STAGE_TIMEOUT,
    );
    await expect(watch.locator("[data-step-panel]")).toBeVisible();
    await expect(bar).toHaveCount(0);
    await desk(watch, "ten-fold-pick");

    await propose(seatAt(0));
    await expect(watch.locator("main[data-step='team_vote']")).toBeVisible(
      STAGE_TIMEOUT,
    );
    await expect(
      watch.getByRole("button", { name: "Approve", exact: true }),
    ).toBeVisible();
    await expect(bar).toHaveCount(0);
    await desk(watch, "ten-fold-vote");
  });
});
