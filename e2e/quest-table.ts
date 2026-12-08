import {
  expect,
  type Browser,
  type BrowserContext,
  type BrowserContextOptions,
  type Locator,
  type Page,
} from "@playwright/test";
import { ROLES } from "../src/shared/roles";
import {
  currentView,
  holdSeat,
  sendRequest,
  STAGE_TIMEOUT,
  startGame,
  type SentView,
} from "./room-helpers";

const NAMES = ["Wren", "Ansel", "Bram", "Cora", "Dov"];

export interface Seat {
  name: string;
  id: string;
  good: boolean;
  context: BrowserContext;
  scene: Page;
  held: Page;
  views: Array<SentView>;
}

export async function hiddenTitle(page: Page): Promise<string> {
  return page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => "hidden",
    });
    document.dispatchEvent(new Event("visibilitychange"));
    const title = document.title;

    Reflect.deleteProperty(document, "visibilityState");
    document.dispatchEvent(new Event("visibilitychange"));

    return title;
  });
}

export async function expectTurnTitle(
  page: Page,
  turn: string | null,
): Promise<void> {
  await expect
    .poll(() => hiddenTitle(page))
    .toBe(turn ? `${turn} · Avalon` : "Room · Avalon");
}

export function round(page: Page): Locator {
  return page.getByRole("region", { name: "The round" });
}

export async function continueFrom(page: Page, card: string): Promise<void> {
  await expect(page.locator(card)).toBeVisible(STAGE_TIMEOUT);
  const holding = page.locator("main[data-holding]");
  const scope = (await holding.count()) > 0 ? holding : round(page);

  await scope
    .getByRole("button", { name: "Continue", exact: true })
    .click(STAGE_TIMEOUT);
  await expect(page.locator(card)).toHaveCount(0);
}

export async function questTable(
  browser: Browser,
  options: BrowserContextOptions,
) {
  const table = await startGame(browser, NAMES, {
    ...options,
    reducedMotion: "reduce",
  });
  const { code } = table;
  const seats: Array<Seat> = [];

  for (const player of table.players) {
    const { page: held, views } = await holdSeat(player.context, code);

    await expect.poll(() => views.at(-1)?.you.role).toBeTruthy();
    const role = views.at(-1)?.you.role;
    const info = Object.entries(ROLES).find(([key]) => key === role)?.[1];

    if (!info) {
      throw new Error(`Unknown role ${role}`);
    }

    seats.push({
      name: player.name,
      id: views.at(-1)?.you.id ?? "",
      good: info.alignment === "good",
      context: player.context,
      scene: player.page,
      held,
      views,
    });
  }

  const goods = seats.filter((s) => s.good);
  const [good, good2, good3] = goods;
  const evil = seats.find((s) => !s.good);

  if (!good || !good2 || !good3 || !evil) {
    throw new Error("Five players: three Good, two Evil");
  }

  for (const seat of seats) {
    if (seat !== good && seat !== evil) {
      await seat.scene.close();
    }
  }

  const phones = [good, evil];
  const byId = (id: string | undefined) => seats.find((s) => s.id === id);

  const act = async (seat: Seat, action: unknown) => {
    const sent = await sendRequest(seat.held, code, "game:action", action);

    expect(sent.result?.ok, JSON.stringify(sent.result)).toBe(true);

    return sent.view;
  };

  const now = async (): Promise<SentView> => {
    const view = await currentView(good.held, code);

    if (!view) {
      throw new Error("No view");
    }

    return view;
  };

  const voteOn = async (
    team: Array<Seat>,
    vote: "approve" | "reject",
    {
      titles = false,
      keepOpen = [],
    }: { titles?: boolean; keepOpen?: Array<Seat> } = {},
  ) => {
    const view = await now();
    const leader = byId(view.leaderId);

    if (!leader) {
      throw new Error("No leader");
    }

    if (titles) {
      for (const phone of phones) {
        await expectTurnTitle(
          phone.scene,
          leader === phone ? "Your team to choose" : null,
        );
      }
    }

    await act(leader, {
      type: "propose_team",
      playerIds: team.map((s) => s.id),
    });

    for (const phone of phones) {
      await expect(
        phone.scene.locator("main[data-step='team_vote']"),
      ).toBeVisible(STAGE_TIMEOUT);

      if (titles) {
        await expectTurnTitle(phone.scene, "Your vote");
      }
    }

    for (const seat of seats) {
      await act(seat, { type: "vote", vote });
    }

    for (const phone of phones) {
      if (!keepOpen.includes(phone)) {
        await continueFrom(phone.scene, "[data-vote-reveal]");
      }
    }
  };

  const confirmAll = async () => {
    for (const seat of seats) {
      await act(seat, { type: "confirm_role" });
    }

    for (const phone of phones) {
      await expect(
        phone.scene.locator("main[data-step='team_building']"),
      ).toBeVisible(STAGE_TIMEOUT);
    }
  };

  return {
    code,
    seats,
    good,
    good2,
    good3,
    evil,
    phones,
    act,
    now,
    voteOn,
    confirmAll,
  };
}
