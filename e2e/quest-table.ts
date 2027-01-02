import {
  expect,
  type Browser,
  type BrowserContext,
  type BrowserContextOptions,
  type Locator,
  type Page,
} from "@playwright/test";
import { ROLES, type Role } from "../src/shared/roles";
import {
  currentView,
  openGamePage,
  type HeldPlayer,
  sendRequest,
  STAGE_TIMEOUT,
  startHeldGame,
  type SentView,
} from "./room-helpers";

const NAMES = ["Wren", "Ansel", "Bram", "Cora", "Dov"];

export interface Seat {
  name: string;
  id: string;
  good: boolean;
  role: Role;
  context: BrowserContext;
  held: Page;
  views: Array<SentView>;
}

export type Phone = Seat & { scene: Page };

function isRole(value: unknown): value is Role {
  return typeof value === "string" && Object.hasOwn(ROLES, value);
}

export function roleOf(seat: Seat): Role {
  const role = seat.views.at(-1)?.you.role;

  if (!isRole(role)) {
    throw new Error(`No role for ${seat.name}`);
  }

  return role;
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

const ASKS_TO_CONTINUE = "[data-lady-layer]";

type ClosesItself =
  "[data-vote-reveal]" | "[data-quest-reveal]" | "[data-lady-line]";

type RevealCard = ClosesItself | typeof ASKS_TO_CONTINUE;

export async function continueFrom(
  page: Page,
  card: RevealCard,
): Promise<void> {
  await expect(page.locator(card)).toBeVisible(STAGE_TIMEOUT);

  if (card === ASKS_TO_CONTINUE) {
    await round(page)
      .getByRole("button", { name: "Continue", exact: true })
      .click(STAGE_TIMEOUT);
  }

  await expect(page.locator(card)).toHaveCount(0, STAGE_TIMEOUT);
}

export async function continueFromAll(
  pages: ReadonlyArray<Page>,
  card: RevealCard,
): Promise<void> {
  await Promise.all(pages.map((page) => continueFrom(page, card)));
}

export interface TableSetup {
  names?: ReadonlyArray<string>;
  beforeStart?: (
    host: Page,
    players: ReadonlyArray<HeldPlayer>,
  ) => Promise<void>;
}

export async function questTableKeeping(
  browser: Browser,
  options: BrowserContextOptions,
  keep: (seat: Seat, seats: ReadonlyArray<Seat>) => boolean,
  { names = NAMES, beforeStart }: TableSetup = {},
) {
  const table = await startHeldGame(
    browser,
    names,
    {
      ...options,
      reducedMotion: "reduce",
    },
    beforeStart,
  );
  const { code } = table;
  const seats: Array<Seat> = [];

  await table.hostPage.close();

  for (const player of table.players) {
    await expect.poll(() => player.views.at(-1)?.you.role).toBeTruthy();
    const role = player.views.at(-1)?.you.role;

    if (!isRole(role)) {
      throw new Error(`Unknown role ${role}`);
    }

    const info = ROLES[role];

    seats.push({
      name: player.name,
      id: player.views.at(-1)?.you.id ?? "",
      good: info.alignment === "good",
      role,
      context: player.context,
      held: player.held,
      views: player.views,
    });
  }

  const goods = seats.filter((s) => s.good);
  const [good, good2, good3] = goods;
  const evil = seats.find((s) => !s.good);

  if (!good || !good2 || !good3 || !evil) {
    throw new Error("Three Good players and one Evil");
  }

  const gamePage = (seat: Seat) => {
    const player = table.players.find((p) => p.name === seat.name);

    if (!player) {
      throw new Error(`No player ${seat.name}`);
    }

    return openGamePage(player, code);
  };

  const phones: Array<Phone> = [];

  for (const seat of seats.filter((s) => keep(s, seats))) {
    phones.push(Object.assign(seat, { scene: await gamePage(seat) }));
  }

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

    await continueFromAll(
      phones.flatMap((phone) =>
        keepOpen.includes(phone) ? [] : [phone.scene],
      ),
      "[data-vote-reveal]",
    );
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

export async function questTable(
  browser: Browser,
  options: BrowserContextOptions,
) {
  const table = await questTableKeeping(
    browser,
    options,
    (seat, all) =>
      seat === all.find((s) => s.good) || seat === all.find((s) => !s.good),
  );

  const phone = (seat: Seat): Phone => {
    const found = table.phones.find((p) => p === seat);

    if (!found) {
      throw new Error(`${seat.name} has no game page`);
    }

    return found;
  };

  return { ...table, good: phone(table.good), evil: phone(table.evil) };
}
