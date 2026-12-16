import { mkdirSync, renameSync } from "node:fs";
import path from "node:path";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { REVEAL_TIMELINE } from "../src/components/table/timelines";
import { capturer, NAMES, VIEWPORTS } from "./game-capture";
import { ladyTable, openSection } from "./lady-table";
import {
  passReveal,
  closePlayers,
  confirmAll,
  createRoom,
  currentView,
  holdClock,
  joinRoom,
  newPlayer,
  onStage,
  sendRequest,
  STAGE_TIMEOUT,
  startHeldGame,
  type HeldPlayer,
} from "./room-helpers";

test.afterEach(closePlayers);

test.describe.configure({ mode: "default" });

const CLIPS = path.join(
  import.meta.dirname,
  "..",
  "docs",
  "design",
  "screenshots",
  "game",
);

const [PHONE] = VIEWPORTS;

const TIMEOUT_WAIT = { timeout: 150_000 };
const SETTLE_MS = 750;
const HEARTBEAT_SAFE_STEP_MS = 5000;
const PAUSE_LEAD_MS = 250;
const TURN_SECONDS = 120;
const QUEST_SECONDS = 18;
const NOTICE_SECONDS = 60;

type Viewport = (typeof VIEWPORTS)[number];

function sizeFor(viewport: Viewport) {
  return {
    viewport,
    deviceScaleFactor: viewport.width < 600 ? 2 : 1,
    reducedMotion: "reduce",
  } as const;
}

function capturesFor(viewport: Viewport) {
  const full = capturer(viewport.width, false);
  const still = capturer(viewport.width, true);

  return async (page: Page, name: string) => {
    await still(page, name);
    await full(page, name);
  };
}

function secondsOf(clock: string): number {
  const [minutes, seconds] = clock.split(":").map(Number);

  return (minutes ?? 0) * 60 + (seconds ?? 0);
}

async function shownSeconds(page: Page): Promise<number> {
  return secondsOf(
    await page.getByRole("timer").locator("[data-timer-clock]").innerText(),
  );
}

async function pauseSoon(page: Page): Promise<void> {
  for (let attempt = 0; ; attempt += 1) {
    const now = await page.evaluate(() => Date.now());

    try {
      await page.clock.pauseAt(now + PAUSE_LEAD_MS);

      return;
    } catch (error) {
      if (attempt >= 3 || !String(error).includes("to the past")) {
        throw error;
      }
    }
  }
}

async function pin(page: Page, seconds: number): Promise<void> {
  await expect(page.getByRole("timer")).toBeVisible();
  await pauseSoon(page);
  await page.clock.fastForward(250);
  const shown = await shownSeconds(page);

  let last = shown;

  for (let step = 0; last !== seconds; step += 1) {
    if (last < seconds || step > 40) {
      throw new Error(
        `The timer never settled on ${seconds}s: it shows ${last}s after ${shown}s`,
      );
    }

    const advance = last - seconds > 1 ? (last - seconds - 1) * 1000 : 250;

    await page.clock.fastForward(Math.min(advance, HEARTBEAT_SAFE_STEP_MS));
    await page.waitForTimeout(SETTLE_MS);
    last = await shownSeconds(page);
  }
}

async function hold(
  pages: ReadonlyArray<Page>,
  seconds: number,
  margin = 3,
): Promise<void> {
  for (const page of pages) {
    await expect(page.getByRole("timer")).toBeVisible();
    await page.clock.resume();
  }

  const shown = await Promise.all(pages.map(shownSeconds));
  const lowest = Math.min(...shown);

  if (lowest < seconds) {
    throw new Error(`A timer already shows ${lowest}s, below ${seconds}s`);
  }

  if (lowest - seconds > margin) {
    await pages[0]?.waitForTimeout((lowest - seconds - margin) * 1000);
  }

  for (const page of pages) {
    await pauseSoon(page);
  }
}

async function pinnedShot(
  capture: (page: Page, name: string) => Promise<void>,
  page: Page,
  seconds: number,
  name: string,
): Promise<void> {
  for (let attempt = 0; ; attempt += 1) {
    await pin(page, seconds);
    await capture(page, name);

    if ((await shownSeconds(page)) === seconds) {
      return;
    }

    if (attempt >= 3) {
      throw new Error(`A new view moved the timer during ${name}`);
    }
  }
}

async function openClocked(player: HeldPlayer, code: string): Promise<Page> {
  const page = await player.context.newPage();

  await page.clock.install();
  await page.goto(`/room/${code}`);
  await onStage(page);

  return page;
}

async function timedGame(
  browser: Browser,
  seconds: number,
  viewport: Viewport,
) {
  const table = await startHeldGame(
    browser,
    NAMES,
    sizeFor(viewport),
    async (host) => {
      const code = new URL(host.url()).pathname.split("/").at(-1) ?? "";
      const sent = await sendRequest(host, code, "lobby:settings", {
        optionalRoles: [],
        ladyOfTheLake: false,
        turnTimer: seconds,
      });

      expect(sent.result?.ok, JSON.stringify(sent.result)).toBe(true);
    },
  );
  const { code, players } = table;

  await table.hostPage.close();
  const first = await currentView(players[0]?.held ?? table.hostPage, code);

  if (!first?.leaderId) {
    throw new Error("No leader");
  }

  const ids = new Map<string, HeldPlayer>();

  for (const player of players) {
    await expect.poll(() => player.views.at(-1)?.you.id).toBeTruthy();
    ids.set(player.views.at(-1)?.you.id ?? "", player);
  }

  const seats = first.players.map((p) => p.id);
  const at = seats.indexOf(first.leaderId);
  const seat = (offset: number) => seats[(at + offset) % seats.length] ?? "";

  const playerAt = (offset: number) => {
    const player = ids.get(seat(offset));

    if (!player) {
      throw new Error(`No player ${offset} seats after the leader`);
    }

    return player;
  };

  const act = async (player: HeldPlayer, action: unknown) => {
    const sent = await sendRequest(player.held, code, "game:action", action);

    expect(sent.result?.ok, JSON.stringify(sent.result)).toBe(true);
  };

  const phase = async (name: string) => {
    await expect
      .poll(
        async () =>
          (await currentView(players[0]?.held ?? table.hostPage, code))?.phase
            ?.name,
        TIMEOUT_WAIT,
      )
      .toBe(name);
  };

  const left = async () => {
    const view = await currentView(players[0]?.held ?? table.hostPage, code);

    return view?.turn ? view.turn.endsAt - view.turn.serverNow : 0;
  };

  return { table, code, players, seat, playerAt, act, phase, left };
}

async function dismissRevealOn(page: Page): Promise<void> {
  for (let step = 0; step < 4; step += 1) {
    const reveal = page.locator("[data-vote-reveal], [data-quest-reveal]");

    if ((await reveal.count()) === 0) {
      return;
    }

    await passReveal(page);
    await page.waitForTimeout(300);
  }
}

for (const viewport of VIEWPORTS) {
  test.describe(`timer ${viewport.width}`, () => {
    test("lady", { tag: "@7-timer" }, async ({ browser }) => {
      test.setTimeout(600_000);
      const capture = capturesFor(viewport);
      const t = await ladyTable(browser, sizeFor(viewport), () => false, {
        turnTimer: 60,
      });

      await t.confirmAll();
      await t.quest(0, 0);

      const holder = t.byId((await t.now()).ladyHolderId);
      const watcher = t.seats.find((s) => s.id !== holder.id);

      if (!watcher) {
        throw new Error("No other seat");
      }

      const holderPage = await t.open(holder, "team_building");
      const watcherPage = await t.open(watcher, "team_building");

      await t.quest(1, 1);
      await t.phase("lady");

      for (const page of [holderPage, watcherPage]) {
        await dismissRevealOn(page);
        await expect(page.locator("main[data-step='lady']")).toBeVisible(
          STAGE_TIMEOUT,
        );
        await expect(page.getByRole("timer").first()).toBeVisible();
      }

      await capture(holderPage, "timer-lady-holder");
      await capture(watcherPage, "timer-lady-other");
      await t.phase("team_building");

      const line = watcherPage.locator("[data-lady-line]");

      await expect(async () => {
        if (!(await line.isVisible())) {
          await dismissRevealOn(watcherPage);
        }

        await expect(line).toContainText("at random", { timeout: 1000 });
      }).toPass(STAGE_TIMEOUT);
      await capture(watcherPage, "timer-lady-random");
    });

    test("lobby", { tag: "@7-timer" }, async ({ browser }) => {
      test.setTimeout(240_000);
      const capture = capturesFor(viewport);
      const host = await newPlayer(browser, sizeFor(viewport));
      const code = await createRoom(host.page, "Wren");
      const guest = await newPlayer(browser, sizeFor(viewport));

      await joinRoom(guest.page, code, "Ansel");
      const settings = host.page.getByRole("button", {
        name: /^Host settings/,
      });

      if ((await settings.getAttribute("aria-expanded")) !== "true") {
        await settings.click();
      }

      await expect(
        host.page.locator("[data-timer-choice] input").first(),
      ).toBeVisible();
      await capture(host.page, "timer-lobby-host-off");
      await host.page.locator("[data-timer-choice='60']").click();
      await expect(
        host.page.locator("[data-timer-choice='60'] input"),
      ).toBeChecked();
      await capture(host.page, "timer-lobby-host-60");
      await settings.click();
      await expect(settings).toHaveAttribute("aria-expanded", "false");
      await expect(settings).toContainText("60s turns");
      await capture(host.page, "timer-lobby-summary");
      await expect(guest.page.getByText(/60s turns/).first()).toBeVisible();
      await openSection(guest.page, /^Game settings/);
      await expect(
        guest.page.locator("[data-turn-timer-setting]"),
      ).toContainText("60 seconds");
      await capture(guest.page, "timer-lobby-guest-60");
    });

    test("turns", { tag: "@7-timer" }, async ({ browser }) => {
      test.setTimeout(900_000);
      const capture = capturesFor(viewport);
      const game = await timedGame(browser, TURN_SECONDS, viewport);
      const { code, playerAt, seat, act, phase } = game;
      const leader = playerAt(0);
      const nextLeader = playerAt(1);
      const partner = playerAt(2);
      const absent = playerAt(3);
      const team = [seat(1), seat(2)];

      const lead = await openClocked(leader, code);
      const mate = await openClocked(nextLeader, code);
      const watch = await openClocked(absent, code);

      await confirmAll(
        game.table.asTable(),
        game.players.map((p) => p.held),
      );

      for (const page of [lead, mate, watch]) {
        await expect(
          page.locator("main[data-step='team_building']"),
        ).toBeVisible(STAGE_TIMEOUT);
      }

      await hold([lead, watch], 42, TURN_SECONDS);
      await pinnedShot(capture, lead, 42, "timer-lead-you");
      await pinnedShot(capture, watch, 42, "timer-lead-other");

      for (const page of [lead, watch]) {
        await page.clock.resume();
      }

      await act(leader, { type: "propose_team", playerIds: team });

      for (const page of [lead, mate, watch]) {
        await expect(page.locator("main[data-step='team_vote']")).toBeVisible(
          STAGE_TIMEOUT,
        );
      }

      for (const player of [leader, nextLeader, partner, playerAt(4)]) {
        await act(player, { type: "vote", vote: "approve" });
      }

      await expect(lead.getByRole("timer")).toBeVisible();
      await holdClock(mate);
      await hold([watch, lead], 37, TURN_SECONDS);
      await pinnedShot(capture, watch, 37, "timer-vote-you");
      await pinnedShot(capture, lead, 37, "timer-vote-done");
      await hold([watch, lead], 8, TURN_SECONDS);
      await pinnedShot(capture, watch, 8, "timer-last10-vote-you");
      await pinnedShot(capture, lead, 8, "timer-last10-other");
      await expect(
        watch.locator("[data-turn-timer='last']").first(),
      ).toBeAttached();
      await pinnedShot(capture, watch, 0, "timer-zero");

      for (const choice of await watch
        .locator("[data-vote-choices] button")
        .all()) {
        await expect(choice).toBeDisabled();
      }

      for (const page of [lead, mate, watch]) {
        await page.clock.resume();
      }

      await act(absent, { type: "vote", vote: "approve" });
      await phase("quest");
      await act(partner, { type: "play_card", card: "success" });

      for (const page of [mate, watch]) {
        await dismissRevealOn(page);
      }

      await expect(watch.locator("[data-cards-played]")).toHaveText(
        "1 of 2 cards played",
      );
      await hold([watch, mate], QUEST_SECONDS, TURN_SECONDS);
      await pinnedShot(capture, mate, QUEST_SECONDS, "timer-quest-you");
      await pinnedShot(capture, watch, QUEST_SECONDS, "timer-quest-other");
    });

    test("timeouts", { tag: "@7-timeout" }, async ({ browser }) => {
      test.setTimeout(600_000);
      const capture = capturesFor(viewport);
      const game = await timedGame(browser, NOTICE_SECONDS, viewport);
      const { code, playerAt, seat, act, phase } = game;
      const leader = playerAt(0);
      const nextLeader = playerAt(1);
      const partner = playerAt(2);
      const absent = playerAt(3);

      const lead = await openClocked(leader, code);
      const mate = await openClocked(nextLeader, code);
      const watch = await openClocked(absent, code);

      await confirmAll(
        game.table.asTable(),
        game.players.map((p) => p.held),
      );

      for (const page of [lead, mate, watch]) {
        await expect(
          page.locator("main[data-step='team_building']"),
        ).toBeVisible(STAGE_TIMEOUT);
      }

      await act(leader, {
        type: "propose_team",
        playerIds: [seat(1), seat(2)],
      });

      for (const player of [leader, nextLeader, partner, playerAt(4)]) {
        await act(player, { type: "vote", vote: "approve" });
      }

      await holdClock(lead);
      await expect(lead.locator("[data-timeout-notice='vote']")).toBeVisible(
        TIMEOUT_WAIT,
      );
      await expect(lead.locator("[data-vote-reveal]")).toBeVisible();
      await lead.clock.fastForward(REVEAL_TIMELINE.end);
      await phase("quest");
      await act(partner, { type: "play_card", card: "success" });

      for (const page of [mate, watch]) {
        await dismissRevealOn(page);
      }

      await expect(
        lead.locator("[data-vote-reveal] [data-timed-out]"),
      ).toBeVisible();
      await expect(lead.locator("[data-tally]")).toBeVisible();
      await capture(lead, "timer-notice-vote");
      await lead.clock.resume();

      await expect(watch.locator("[data-timeout-notice='quest']")).toBeVisible(
        TIMEOUT_WAIT,
      );
      await expect(
        watch.locator("[data-quest-reveal] [data-score]"),
      ).toBeVisible(TIMEOUT_WAIT);
      await watch.waitForTimeout(1500);
      await capture(watch, "timer-notice-quest");

      await phase("team_building");

      for (const page of [mate, watch]) {
        await dismissRevealOn(page);
      }

      await expect(mate.locator("[data-timeout-notice='lead']")).toBeVisible(
        TIMEOUT_WAIT,
      );
      await expect(watch.locator("[data-timeout-notice='lead']")).toBeVisible();
      await capture(mate, "timer-notice-lead-you");
      await capture(watch, "timer-notice-lead");
      await lead.close();
      await mate.close();

      await openSection(watch, /^Vote history/);
      const section = watch.locator("section[aria-label='Vote history']");

      await expect(section.locator("[data-timed-out]").first()).toBeVisible(
        STAGE_TIMEOUT,
      );
      await expect(section).toContainText("ran out of time");
      await section.scrollIntoViewIfNeeded();
      await capture(watch, "timer-history");
    });

    test("fifth rejection", { tag: "@7-timer" }, async ({ browser }) => {
      test.setTimeout(300_000);
      const capture = capturesFor(viewport);
      const game = await timedGame(browser, 30, viewport);
      const { code, players, playerAt, seat, act, phase } = game;

      await confirmAll(
        game.table.asTable(),
        players.map((p) => p.held),
      );

      for (let round = 0; round < 4; round += 1) {
        await phase("team_building");
        await act(playerAt(round), {
          type: "propose_team",
          playerIds: [seat(round), seat(round + 1)],
        });
        await phase("team_vote");

        for (const player of players) {
          await act(player, { type: "vote", vote: "reject" });
        }
      }

      await phase("team_building");
      const slow = await openClocked(playerAt(4), code);
      const watch = await openClocked(playerAt(1), code);

      for (const page of [slow, watch]) {
        await expect(page.locator("[data-timeout-notice='lead']")).toBeVisible(
          TIMEOUT_WAIT,
        );
        await expect(page.locator("[data-verdict-line]")).toBeVisible();
      }

      await capture(slow, "timer-fifth-rejection-you");
      await capture(watch, "timer-fifth-rejection");
    });
  });
}

test.describe(`timer clips ${PHONE.width}`, { tag: "@7-timer" }, () => {
  test("a countdown runs out on a lead, a vote and a quest", async ({
    browser,
  }) => {
    test.setTimeout(420_000);
    const game = await timedGame(browser, 30, PHONE);
    const { code, playerAt, seat, act, phase, left } = game;

    const film = async (
      player: HeldPlayer,
      name: string,
      until: (page: Page) => Promise<void>,
    ) => {
      const remaining = await left();

      if (remaining > 17_000) {
        await player.held.waitForTimeout(remaining - 17_000);
      }

      const filmed = await browser.newContext({
        storageState: await player.context.storageState(),
        viewport: PHONE,
        deviceScaleFactor: 2,
        reducedMotion: "no-preference",
        recordVideo: { dir: test.info().outputPath("video"), size: PHONE },
      });
      const page = await filmed.newPage();

      await page.goto(`/room/${code}`);
      await onStage(page, "table");
      await until(page);
      await page.waitForTimeout(2500);
      const video = page.video();

      await filmed.close();

      if (video) {
        mkdirSync(CLIPS, { recursive: true });
        renameSync(await video.path(), path.join(CLIPS, `${name}-390.webm`));
      }
    };

    await confirmAll(
      game.table.asTable(),
      game.players.map((p) => p.held),
    );
    await phase("team_building");
    await film(playerAt(0), "timer-lead", async (page) => {
      await expect(page.locator("[data-timeout-notice='lead']")).toBeVisible(
        TIMEOUT_WAIT,
      );
    });

    await act(playerAt(1), {
      type: "propose_team",
      playerIds: [seat(1), seat(2)],
    });
    await phase("team_vote");

    for (const offset of [0, 1, 2, 4]) {
      await act(playerAt(offset), { type: "vote", vote: "approve" });
    }

    await film(playerAt(3), "timer-vote", async (page) => {
      await expect(page.locator("[data-timeout-notice='vote']")).toBeVisible(
        TIMEOUT_WAIT,
      );
      await expect(page.locator("[data-tally]")).toBeVisible(TIMEOUT_WAIT);
    });

    await phase("quest");
    await act(playerAt(2), { type: "play_card", card: "success" });
    await film(playerAt(3), "timer-quest", async (page) => {
      await dismissRevealOn(page);
      await expect(page.locator("[data-timeout-notice='quest']")).toBeVisible(
        TIMEOUT_WAIT,
      );
    });
  });
});
