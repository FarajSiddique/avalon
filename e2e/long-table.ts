import type { Browser, BrowserContextOptions, Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { openSection } from "./lady-table";
import {
  confirmAll,
  currentView,
  onStage,
  openGamePage,
  sendRequest,
  STAGE_TIMEOUT,
  startHeldGame,
  type HeldPlayer,
} from "./room-helpers";

const LETTERS = "ABCDEFGHIJ".split("");

export const NAME_SETS = [
  {
    label: "sharing a long start",
    key: "shared",
    names: LETTERS.map((letter) => `${"W".repeat(15)}${letter}`),
  },
  {
    label: "sharing no start",
    key: "plain",
    names: LETTERS.map((letter) => `${letter}ONSTANTINOPOLIS`),
  },
] as const;

async function dismissReveal(page: Page): Promise<void> {
  for (let step = 0; step < 4; step += 1) {
    if (
      (await page
        .locator("[data-vote-reveal], [data-quest-reveal]")
        .count()) === 0
    ) {
      return;
    }

    await page
      .getByRole("region", { name: "The round" })
      .getByRole("button", { name: "Continue", exact: true })
      .click(STAGE_TIMEOUT);
    await page.waitForTimeout(300);
  }
}

export async function walkLongTable(
  browser: Browser,
  names: ReadonlyArray<string>,
  options: BrowserContextOptions,
  at: (page: Page, name: string) => Promise<void>,
): Promise<void> {
  const table = await startHeldGame(browser, [...names], options);
  const { code, players } = table;

  await table.hostPage.close();
  await confirmAll(table.asTable());
  const ids = new Map<string, HeldPlayer>();

  for (const player of players) {
    const view = await currentView(player.held, code);

    if (view) {
      ids.set(view.you.id, player);
    }
  }

  const now = async () => {
    const view = await currentView(players[0]?.held ?? table.hostPage, code);

    if (!view?.leaderId) {
      throw new Error("No leader");
    }

    return { ...view, leaderId: view.leaderId };
  };

  const act = async (id: string, action: unknown) => {
    const player = ids.get(id);

    if (!player) {
      throw new Error(`No player ${id}`);
    }

    const sent = await sendRequest(player.held, code, "game:action", action);

    expect(sent.result?.ok, JSON.stringify(sent.result)).toBe(true);
  };

  const first = await now();
  const seats = first.players.map((p) => p.id);
  const start = seats.indexOf(first.leaderId);
  const seat = (offset: number) => seats[(start + offset) % seats.length] ?? "";

  const pageOf = async (id: string) => {
    const player = ids.get(id);

    if (!player) {
      throw new Error(`No player ${id}`);
    }

    return openGamePage(player, code);
  };

  const lead = await pageOf(seat(0));
  const watch = await pageOf(seat(5));

  for (const page of [lead, watch]) {
    await onStage(page, "table");
  }

  await at(watch, "choosing");
  await act(seat(0), {
    type: "draft_team",
    playerIds: [seat(0), seat(1), seat(2)],
  });
  await at(lead, "team-pick");

  await at(watch, "team-draft");
  await act(seat(0), {
    type: "propose_team",
    playerIds: [seat(0), seat(1), seat(2)],
  });
  await expect(watch.locator("main[data-step='team_vote']")).toBeVisible(
    STAGE_TIMEOUT,
  );
  await at(watch, "vote");

  for (const [offset] of seats.entries()) {
    await act(seat(offset), {
      type: "vote",
      vote: offset < 6 ? "approve" : "reject",
    });
  }

  await expect(watch.locator("[data-vote-reveal]")).toBeVisible(STAGE_TIMEOUT);
  await expect(watch.locator("[data-tally]")).toBeVisible(STAGE_TIMEOUT);
  await at(watch, "vote-reveal");
  await dismissReveal(watch);
  await dismissReveal(lead);
  await expect(lead.locator("main[data-step='quest']")).toBeVisible(
    STAGE_TIMEOUT,
  );
  await at(lead, "quest");
  await at(watch, "quest-watch");

  for (const offset of [0, 1, 2]) {
    await act(seat(offset), { type: "play_card", card: "success" });
  }

  await expect(watch.locator("[data-quest-reveal]")).toBeVisible(STAGE_TIMEOUT);
  await expect(watch.locator("[data-quest-reveal] [data-score]")).toBeVisible(
    STAGE_TIMEOUT,
  );
  await at(watch, "quest-reveal");
  await dismissReveal(watch);

  for (let round = 0; round < 5; round += 1) {
    const view = await now();
    const leader = seats.indexOf(view.leaderId);
    const team = [0, 1, 2, 3].map(
      (offset) => seats[(leader + offset) % seats.length] ?? "",
    );

    await act(view.leaderId, { type: "propose_team", playerIds: team });

    for (const id of seats) {
      await act(id, { type: "vote", vote: "reject" });
    }

    if (round === 3) {
      await watch.reload();
      await onStage(watch, "table");
      await openSection(watch, /^Vote history/);
      await at(watch, "vote-history");
    }
  }

  await expect(watch.locator("[data-vote-reveal]")).toBeVisible(STAGE_TIMEOUT);
  await dismissReveal(watch);
  await expect(watch.locator("[data-reason='five_rejections']")).toBeVisible(
    STAGE_TIMEOUT,
  );
  await at(watch, "end");
}
