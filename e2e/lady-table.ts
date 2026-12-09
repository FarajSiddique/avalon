import {
  expect,
  type Browser,
  type BrowserContextOptions,
  type Locator,
  type Page,
} from "@playwright/test";
import type { TurnTimer } from "../src/shared/constants";
import { ROLES } from "../src/shared/roles";
import {
  continueFrom,
  questTableKeeping,
  roleOf,
  round,
  type Seat,
} from "./quest-table";
import { openGamePage, sendRequest, STAGE_TIMEOUT } from "./room-helpers";

export const SEVEN = ["Wren", "Ansel", "Bram", "Cora", "Dov", "Esme", "Kay"];

export const LADY_TITLE = "The Lady of the Lake · Avalon";

export function isEvil(seat: Seat): boolean {
  return ROLES[roleOf(seat)].alignment === "evil";
}

export function examineButton(page: Page): Locator {
  return round(page).getByRole("button", { name: /^Examine / });
}

export function ladyRow(page: Page, seat: Seat): Locator {
  return round(page).locator(`[data-lady-row='${seat.id}']`);
}

export async function holdFor(
  page: Page,
  target: Locator,
  ms: number,
): Promise<void> {
  await target.scrollIntoViewIfNeeded();
  const box = await target.boundingBox();

  if (!box) {
    throw new Error("Nothing to hold");
  }

  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(ms);
  await page.mouse.up();
}

export function countActions(page: Page): () => number {
  let sent = 0;

  page.on("websocket", (socket) => {
    socket.on("framesent", ({ payload }) => {
      if (String(payload).includes('"game:action"')) {
        sent += 1;
      }
    });
  });

  return () => sent;
}

export async function examineOnPage(page: Page, target: Seat): Promise<void> {
  await ladyRow(page, target).click();
  await expect(ladyRow(page, target)).toHaveAttribute("aria-pressed", "true");
  await holdFor(page, examineButton(page), 1300);
  await expect(page.locator("[data-lady-layer]")).toBeVisible(STAGE_TIMEOUT);
}

export async function finishAnswer(page: Page): Promise<void> {
  await continueFrom(page, "[data-lady-layer]");
  await continueFrom(page, "[data-lady-line]");
}

export async function openSection(page: Page, title: RegExp): Promise<void> {
  const button = page.getByRole("button", { name: title });

  if ((await button.getAttribute("aria-expanded")) !== "true") {
    await button.click();
  }

  await expect(button).toHaveAttribute("aria-expanded", "true");
}

export async function ladyTable(
  browser: Browser,
  options: BrowserContextOptions,
  keep: (seat: Seat, seats: ReadonlyArray<Seat>) => boolean = () => false,
  settings: { turnTimer?: TurnTimer } = {},
) {
  const table = await questTableKeeping(browser, options, keep, {
    names: SEVEN,
    beforeStart: async (host) => {
      const code = new URL(host.url()).pathname.split("/").at(-1) ?? "";
      const sent = await sendRequest(host, code, "lobby:settings", {
        optionalRoles: [],
        ladyOfTheLake: true,
        ...settings,
      });

      expect(sent.result?.ok, JSON.stringify(sent.result)).toBe(true);
    },
  });
  const { seats, act, now, voteOn, code } = table;

  const byId = (id: string | null | undefined): Seat => {
    const seat = seats.find((s) => s.id === id);

    if (!seat) {
      throw new Error(`No seat ${id}`);
    }

    return seat;
  };

  const phase = async (name: string) => {
    await expect
      .poll(async () => (await now()).phase?.name, STAGE_TIMEOUT)
      .toBe(name);
  };

  const goods = seats.filter((s) => !isEvil(s));
  const evils = seats.filter(isEvil);
  const SIZES = [2, 3, 3, 4, 4];

  const quest = async (index: number, fails: number) => {
    const size = SIZES[index] ?? 2;
    const team = [...evils.slice(0, fails), ...goods].slice(0, size);

    await voteOn(team, "approve");

    for (const [i, seat] of team.entries()) {
      await act(seat, {
        type: "play_card",
        card: i < fails ? "fail" : "success",
      });
    }
  };

  const holder = async () => {
    await phase("lady");

    return byId((await now()).ladyHolderId);
  };

  const eligible = async () => {
    const { phase: lady } = await now();

    if (lady?.name !== "lady" || !lady.eligibleIds) {
      throw new Error("Not the Lady's turn");
    }

    return lady.eligibleIds.map(byId);
  };

  const open = async (seat: Seat, step: string) => {
    const page = await openGamePage(seat, code);

    await expect(page.locator(`main[data-step='${step}']`)).toBeVisible(
      STAGE_TIMEOUT,
    );

    return page;
  };

  return {
    ...table,
    byId,
    phase,
    goods,
    evils,
    quest,
    holder,
    eligible,
    open,
  };
}

export async function droppingAfterExamine(
  seat: Seat,
  code: string,
  { offline = false }: { offline?: boolean } = {},
): Promise<{
  page: Page;
  dropped: () => boolean;
  reconnect: () => Promise<void>;
}> {
  const page = await seat.context.newPage();
  let dropped = false;
  let away = false;

  await page.routeWebSocket(/\/api\/socket\//, (socket) => {
    if (away) {
      void socket.close();

      return;
    }

    const server = socket.connectToServer();

    socket.onMessage((message) => {
      server.send(message);

      if (!dropped && String(message).includes('"lady_examine"')) {
        dropped = true;
        away = offline;
        void socket.close();
      }
    });
  });
  await page.goto(`/room/${code}`);
  await expect(page.locator("main[data-step='lady']")).toBeVisible(
    STAGE_TIMEOUT,
  );

  return {
    page,
    dropped: () => dropped,
    reconnect: async () => {
      away = false;
      await page.evaluate(() => window.dispatchEvent(new Event("online")));
    },
  };
}
