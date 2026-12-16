import { expect, test, type Page } from "@playwright/test";
import {
  closePlayers,
  confirmAll,
  currentView,
  onStage,
  openGamePage,
  sendRequest,
  STAGE_TIMEOUT,
  startHeldGame,
  type HeldPlayer,
} from "./room-helpers";
import { ladyTable } from "./lady-table";

test.afterEach(closePlayers);

const NAMES = ["Ada", "Bors", "Cai", "Dag", "Eda"];

const PHONE = { viewport: { width: 390, height: 844 } };

const TIMEOUT_WAIT = { timeout: 60_000 };

async function idsOf(
  players: ReadonlyArray<HeldPlayer>,
  code: string,
): Promise<Map<string, HeldPlayer>> {
  const ids = new Map<string, HeldPlayer>();

  for (const player of players) {
    const view = await currentView(player.held, code);

    if (view) {
      ids.set(view.you.id, player);
    }
  }

  return ids;
}

function secondsOf(clock: string): number {
  const [minutes, seconds] = clock.split(":").map(Number);

  return (minutes ?? 0) * 60 + (seconds ?? 0);
}

async function recordAnnouncements(page: Page): Promise<void> {
  await page.evaluate(() => {
    const region = document.querySelector("[data-timer-announce]");
    const said: Array<string> = [];

    document.documentElement.dataset.said = "";

    if (region === null) {
      return;
    }

    new MutationObserver(() => {
      const text = region.textContent ?? "";

      if (text !== "") {
        said.push(text);
        document.documentElement.dataset.said = said.join("|");
      }
    }).observe(region, { childList: true, characterData: true, subtree: true });
  });
}

async function announcements(page: Page): Promise<Array<string>> {
  const said = await page.evaluate(
    () => document.documentElement.dataset.said ?? "",
  );

  return said === "" ? [] : said.split("|");
}

test(
  "a 30s timer runs out on a lead, a vote and a quest",
  {
    tag: [
      "@7-check-1",
      "@7-check-2",
      "@7-check-3",
      "@7-check-4",
      "@7-check-5",
      "@7-check-6",
      "@7-check-7",
      "@7-check-9",
    ],
  },
  async ({ browser }) => {
    test.setTimeout(420_000);
    const table = await startHeldGame(
      browser,
      NAMES,
      { reducedMotion: "reduce" },
      async (host) => {
        const thirty = host.locator("[data-timer-choice='30']");

        const settings = host.getByRole("button", { name: /^Host settings/ });

        if ((await settings.getAttribute("aria-expanded")) !== "true") {
          await settings.click();
        }

        await thirty.click();
        await expect(thirty.locator("input")).toBeChecked();
        await expect(
          host
            .getByRole("radio", { checked: true })
            .and(thirty.locator("input")),
        ).toHaveCount(1);
        await expect(thirty.locator("svg")).toHaveCount(1);

        for (const choice of await host.locator("[data-timer-choice]").all()) {
          const box = await choice.boundingBox();

          expect(box?.width).toBeGreaterThanOrEqual(44);
          expect(box?.height).toBeGreaterThanOrEqual(44);
        }
      },
    );
    const { code, players, hostPage } = table;

    await onStage(hostPage, "role");
    await expect(hostPage.getByRole("timer")).toHaveCount(0);
    await hostPage.close();

    const ids = await idsOf(players, code);
    const first = await currentView(players[0]?.held ?? hostPage, code);

    if (!first?.leaderId) {
      throw new Error("No leader");
    }

    const seats = first.players.map((p) => p.id);
    const leaderId = first.leaderId;
    const nextId = seats[(seats.indexOf(leaderId) + 1) % seats.length] ?? "";
    const nameOf = (id: string) =>
      first.players.find((p) => p.id === id)?.name ?? "";
    const team = seats.slice(0, 2);
    const absentId =
      seats.find(
        (id) => !team.includes(id) && id !== nextId && id !== leaderId,
      ) ?? "";
    const leader = ids.get(leaderId);
    const absent = ids.get(absentId);
    const next = ids.get(nextId);

    if (!leader || !absent || !next) {
      throw new Error("Missing a seat");
    }

    const leadPage = await openGamePage(leader, code);
    const watch = await openGamePage(absent, code);

    await confirmAll(table.asTable());
    const leadTimer = leadPage.getByRole("timer");

    await expect(leadTimer).toBeVisible();
    await expect(leadTimer).toHaveAttribute("aria-live", "off");
    await expect(leadTimer.locator("[data-timer-label]")).toHaveText(
      "left to choose your team",
    );
    await expect(
      watch.getByRole("timer").locator("[data-timer-label]"),
    ).toHaveText(`for ${nameOf(leaderId)} to choose a team`);

    const skewed = await absent.context.newPage();

    await skewed.clock.install({ time: Date.now() + 90_000 });
    await skewed.goto(`/room/${code}`);
    await onStage(skewed, "table");
    await expect
      .poll(async () => {
        const view = await currentView(absent.held, code);
        const clock = await skewed
          .getByRole("timer")
          .locator("[data-timer-clock]")
          .innerText();

        if (!view?.turn) {
          return Infinity;
        }

        const left = (view.turn.endsAt - view.turn.serverNow) / 1000;

        return Math.abs(secondsOf(clock) - left);
      })
      .toBeLessThanOrEqual(1);
    await skewed.close();

    await watch.reload();
    await onStage(watch, "table");
    await expect(watch.getByRole("timer")).toBeVisible({ timeout: 1000 });

    const leadNotice = leadPage.locator("[data-timeout-notice='lead']");

    await expect(leadNotice).toBeVisible(TIMEOUT_WAIT);
    await expect(leadNotice).toContainText(
      `Time ran out: your lead passed to ${nameOf(nextId)}.`,
    );
    await expect(leadNotice).toContainText(
      "That counts as a rejection (1 of 5).",
    );
    await expect(watch.locator("[data-timeout-notice='lead']")).toContainText(
      `Time ran out: ${nameOf(leaderId)}'s lead passed to ${nameOf(nextId)}.`,
    );
    await expect(
      watch.locator("section[aria-label='Vote history']"),
    ).toContainText(
      `${nameOf(leaderId)} ran out of time · counted as rejected`,
    );
    const dismiss = leadNotice.getByRole("button", { name: "Continue" });
    const dismissBox = await dismiss.boundingBox();

    expect(dismissBox?.width).toBeGreaterThanOrEqual(44);
    expect(dismissBox?.height).toBeGreaterThanOrEqual(44);
    await dismiss.click();
    await expect(leadNotice).toHaveCount(0);

    const afterLead = await currentView(next.held, code);

    expect(afterLead?.leaderId).toBe(nextId);
    expect(afterLead?.timeouts).toEqual([
      expect.objectContaining({ kind: "lead", fromId: leaderId, toId: nextId }),
    ]);

    const proposed = await sendRequest(next.held, code, "game:action", {
      type: "propose_team",
      playerIds: team,
    });

    expect(proposed.result?.ok).toBe(true);
    await expect(watch.locator("main[data-step='team_vote']")).toBeVisible(
      STAGE_TIMEOUT,
    );
    await expect(
      watch.getByRole("timer").locator("[data-timer-label]"),
    ).toHaveText("left to vote");
    const calmGlass = await watch
      .getByRole("timer")
      .locator("svg")
      .evaluate((icon) => icon.innerHTML);

    await recordAnnouncements(watch);

    for (const [id, player] of ids) {
      if (id !== absentId) {
        const voted = await sendRequest(player.held, code, "game:action", {
          type: "vote",
          vote: "approve",
        });

        expect(voted.result?.ok).toBe(true);
      }
    }

    const last = watch
      .getByRole("timer")
      .and(watch.locator("[data-turn-timer='last']"));

    await expect(last).toBeVisible(TIMEOUT_WAIT);
    await expect(last.locator("[data-timer-label]")).toHaveText(
      "Last 10 seconds · vote now",
    );
    expect(
      await last.locator("svg").evaluate((icon) => icon.innerHTML),
    ).not.toBe(calmGlass);
    await expect(watch.locator("[data-timer-announce]")).toHaveText(
      "10 seconds left to vote.",
    );

    const voteNotice = watch.locator("[data-timeout-notice='vote']");

    await expect(voteNotice).toBeVisible(TIMEOUT_WAIT);
    await expect(voteNotice).toContainText(
      "Time ran out: you counted as Approve.",
    );
    await expect(
      leadPage.locator("[data-timeout-notice='vote']"),
    ).toContainText(`Time ran out: ${nameOf(absentId)} counted as Approve.`);

    for (const page of [watch, leadPage]) {
      await expect(
        page.locator("[data-vote-reveal] [data-timed-out]"),
      ).toBeVisible();
    }

    expect(await announcements(watch)).toEqual(["10 seconds left to vote."]);

    const questView = await currentView(absent.held, code);

    expect(questView?.phase?.name).toBe("quest");
    expect(questView?.phase?.playedIds).toBeUndefined();

    const player = ids.get(team[0] ?? "");

    if (!player) {
      throw new Error("No team member");
    }

    const played = await sendRequest(player.held, code, "game:action", {
      type: "play_card",
      card: "success",
    });

    expect(played.result?.ok).toBe(true);
    expect(played.view?.phase?.playedIds).toBeUndefined();

    for (const page of [watch, leadPage]) {
      await expect(page.locator("[data-vote-reveal]")).toHaveCount(
        0,
        STAGE_TIMEOUT,
      );
      await expect(page.locator("[data-cards-played]")).toHaveText(
        "1 of 2 cards played",
      );
      await expect(
        page.locator(
          "[data-tag][data-status='played'], [data-tag][data-status='waiting']",
        ),
      ).toHaveCount(0);
    }

    const questNotice = watch.locator("[data-timeout-notice='quest']");

    await expect(questNotice).toBeVisible(TIMEOUT_WAIT);
    await expect(questNotice).toHaveText(
      "Time ran out: the quest cards not played counted as Success.",
    );

    const said = await questNotice.innerText();

    expect(said).not.toMatch(/\d/);

    for (const name of NAMES) {
      expect(said).not.toContain(name);
    }
  },
);

test(
  "no timer bar when the timer is off",
  { tag: "@7-check-8" },
  async ({ browser }) => {
    test.setTimeout(180_000);
    const table = await startHeldGame(browser, NAMES, {
      reducedMotion: "reduce",
    });

    await onStage(table.hostPage, "role");
    await expect(table.hostPage.getByRole("timer")).toHaveCount(0);
    await confirmAll(table.asTable());
    await expect(
      table.hostPage.locator("main[data-step='team_building']"),
    ).toBeVisible(STAGE_TIMEOUT);
    await expect(table.hostPage.getByRole("timer")).toHaveCount(0);
    expect((await currentView(table.hostPage, table.code))?.turn).toBeNull();
  },
);

test(
  "no timer bar during the assassination or the end",
  { tag: "@7-check-8" },
  async ({ browser }) => {
    test.setTimeout(300_000);
    const t = await ladyTable(browser, PHONE, () => false, { turnTimer: 120 });

    const untimed = async (step: string) => {
      const seat = t.goods[0];

      if (!seat) {
        throw new Error("No Good seat");
      }

      const page = await t.open(seat, step);

      await expect(page.locator("[data-turn-timer]")).toHaveCount(0);
      expect((await t.now()).turn).toBeNull();
      await page.close();
    };

    const examine = async () => {
      const holder = await t.holder();
      const [target] = await t.eligible();

      if (!target) {
        throw new Error("Nobody to examine");
      }

      await expect.poll(async () => (await t.now()).turn).not.toBeNull();
      await t.act(holder, { type: "lady_examine", targetId: target.id });
      await t.phase("team_building");
      await expect.poll(async () => (await t.now()).turn).not.toBeNull();
    };

    await t.confirmAll();
    expect((await t.now()).settings?.turnTimer).toBe(120);
    await expect.poll(async () => (await t.now()).turn).not.toBeNull();
    await t.quest(0, 0);
    await t.quest(1, 1);
    await examine();
    await t.quest(2, 0);
    await examine();
    await t.quest(3, 0);
    await t.phase("assassination");
    await untimed("assassination");

    const assassin = t.evils.find((s) => s.role === "assassin");
    const target = t.goods.find((s) => s.role !== "merlin");

    if (!assassin || !target) {
      throw new Error("No Assassin or no target");
    }

    await t.act(assassin, { type: "assassinate", targetId: target.id });
    await t.phase("game_over");
    await untimed("game_over");
  },
);

test(
  "the Lady's turn is timed and picks at random when time runs out",
  { tag: "@7-check-10" },
  async ({ browser }) => {
    test.setTimeout(300_000);
    const t = await ladyTable(browser, PHONE, () => false, { turnTimer: 60 });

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
      await expect(page.locator("main[data-step^='lady']")).toBeVisible(
        STAGE_TIMEOUT,
      );
    }

    const holderTimer = holderPage.getByRole("timer").first();

    await expect(holderTimer).toBeVisible();
    await expect(holderTimer).toHaveAttribute(
      "aria-label",
      /left to choose who to examine$/,
    );
    await expect(watcherPage.getByRole("timer").first()).toHaveAttribute(
      "aria-label",
      new RegExp(`for ${holder.name} to use the Lady$`),
    );
    expect((await t.now()).turn).not.toBeNull();

    await expect
      .poll(async () => (await t.now()).phase?.name, { timeout: 120_000 })
      .toBe("team_building");

    const after = await t.now();
    const timeout = after.timeouts?.at(-1);

    expect(timeout).toMatchObject({ kind: "lady", fromId: holder.id });

    if (timeout?.kind !== "lady") {
      throw new Error("No Lady timeout");
    }

    const target = t.byId(timeout.toId);

    expect(after.ladyHolderId).toBe(target.id);
    const randomLine = watcherPage.getByText(
      `Time ran out: the Lady chose ${target.id === watcher.id ? "you" : target.name} at random.`,
    );

    await expect(async () => {
      if (!(await randomLine.isVisible())) {
        await watcherPage
          .getByRole("button", { name: "Continue" })
          .first()
          .click({ timeout: 2000 });
      }

      await expect(randomLine).toBeVisible({ timeout: 1000 });
    }).toPass(STAGE_TIMEOUT);

    const held = await currentView(holderPage, t.code);

    expect(held?.you.ladyResults?.map((r) => r.playerId)).toEqual([target.id]);
  },
);

async function turnOnThirty(host: Page): Promise<void> {
  const settings = host.getByRole("button", { name: /^Host settings/ });

  if ((await settings.getAttribute("aria-expanded")) !== "true") {
    await settings.click();
  }

  const thirty = host.locator("[data-timer-choice='30']");

  await thirty.click();
  await expect(thirty.locator("input")).toBeChecked();
}

test(
  "a lead that times out on the fifth rejection says so on the end screen",
  { tag: "@7-check-2" },
  async ({ browser }) => {
    test.setTimeout(300_000);
    const table = await startHeldGame(
      browser,
      NAMES,
      { reducedMotion: "reduce" },
      turnOnThirty,
    );
    const { code, players, hostPage } = table;

    await onStage(hostPage, "role");
    await hostPage.close();
    await confirmAll(table.asTable());

    const ids = await idsOf(players, code);
    const anyone = players[0]?.held;

    if (!anyone) {
      throw new Error("No player");
    }

    const now = async () => {
      const view = await currentView(anyone, code);

      if (!view?.leaderId) {
        throw new Error("No leader");
      }

      return { ...view, leaderId: view.leaderId };
    };

    for (let rejected = 0; rejected < 4; rejected += 1) {
      const view = await now();
      const leader = ids.get(view.leaderId);

      if (!leader) {
        throw new Error("No leader seat");
      }

      const proposed = await sendRequest(leader.held, code, "game:action", {
        type: "propose_team",
        playerIds: view.players.slice(0, 2).map((p) => p.id),
      });

      expect(proposed.result?.ok).toBe(true);

      for (const player of ids.values()) {
        const voted = await sendRequest(player.held, code, "game:action", {
          type: "vote",
          vote: "reject",
        });

        expect(voted.result?.ok).toBe(true);
      }

      await expect
        .poll(async () => (await now()).rejections)
        .toBe(rejected + 1);
    }

    const last = await now();
    const seats = last.players.map((p) => p.id);
    const fromId = last.leaderId;
    const toId = seats[(seats.indexOf(fromId) + 1) % seats.length] ?? "";
    const nameOf = (id: string) =>
      last.players.find((p) => p.id === id)?.name ?? "";
    const watcherId = seats.find((id) => id !== fromId && id !== toId) ?? "";
    const slow = ids.get(fromId);
    const watcher = ids.get(watcherId);

    if (!slow || !watcher) {
      throw new Error("Missing a seat");
    }

    const slowPage = await openGamePage(slow, code);
    const watchPage = await openGamePage(watcher, code);

    await expect(
      watchPage.locator("main[data-step='team_building']"),
    ).toBeVisible(STAGE_TIMEOUT);

    const notice = watchPage.locator("[data-timeout-notice='lead']");

    await expect(notice).toBeVisible(TIMEOUT_WAIT);
    await expect(
      watchPage.locator("[data-reason='five_rejections']"),
    ).toBeVisible(STAGE_TIMEOUT);
    await expect(notice).toContainText(
      `Time ran out: ${nameOf(fromId)}'s lead passed to ${nameOf(toId)}.`,
    );
    await expect(notice).toContainText("That was the fifth rejection.");
    await expect(watchPage.locator("[data-verdict-line]")).toHaveText(
      "Five teams were rejected in a row.",
    );
    await expect(
      slowPage.locator("[data-timeout-notice='lead']"),
    ).toContainText(`Time ran out: your lead passed to ${nameOf(toId)}.`);
    expect((await now()).timeouts).toEqual([
      expect.objectContaining({ kind: "lead", fromId, toId }),
    ]);

    await watchPage.reload();
    await expect(
      watchPage.locator("[data-reason='five_rejections']"),
    ).toBeVisible(STAGE_TIMEOUT);
    await expect(watchPage.locator("[data-timeout-notice]")).toHaveCount(0);
  },
);
