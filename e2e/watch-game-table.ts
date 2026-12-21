import {
  expect,
  type Browser,
  type BrowserContext,
  type BrowserContextOptions,
  type Locator,
  type Page,
} from "@playwright/test";
import { z } from "zod";
import {
  createRoom,
  currentView,
  holdSeat,
  newPlayer,
  onStage,
  seatOnPlainPage,
  sendRequest,
  STAGE_TIMEOUT,
  type SentView,
} from "./room-helpers";

export const WATCH_NAMES = ["Wren", "Kay", "Ansel", "Bram", "Cora"];

const PHONE = { viewport: { width: 390, height: 844 } } as const;

export interface WatchSeat {
  name: string;
  context: BrowserContext;
  page: Page;
  id: string;
  role: string;
}

const sentFrameSchema = z.object({ id: z.number(), event: z.string() });

export function recordSends(page: Page): () => Array<string> {
  const frames: Array<string> = [];

  page.on("websocket", (socket) => {
    socket.on("framesent", ({ payload }) => {
      if (typeof payload === "string") {
        frames.push(payload);
      }
    });
  });

  return () =>
    frames.flatMap((frame) =>
      frame === "ping" ? [] : [sentFrameSchema.parse(JSON.parse(frame)).event],
    );
}

export function watchRoot(page: Page): Locator {
  return page.locator("[data-watch-root]");
}

export async function expectStep(page: Page, step: string): Promise<void> {
  await expect(watchRoot(page)).toHaveAttribute(
    "data-step",
    step,
    STAGE_TIMEOUT,
  );
}

export async function watchGameTable(
  browser: Browser,
  screenOptions: BrowserContextOptions,
  settings: {
    ladyOfTheLake: boolean;
    turnTimer?: number | null;
  },
  beforeScreen?: (page: Page) => Promise<void>,
) {
  const [hostName = "Wren", ...guestNames] = WATCH_NAMES;
  const joined = await newPlayer(browser, PHONE);
  const code = await createRoom(joined.page, hostName);
  const host = await holdSeat(joined.context, code);

  await joined.page.close();
  const held = [{ name: hostName, page: host.page, context: joined.context }];

  for (const name of guestNames) {
    const guest = await newPlayer(browser, PHONE);

    await guest.page.close();
    const seat = await seatOnPlainPage(guest.context, code, "room:join", name);

    held.push({ name, page: seat.page, context: guest.context });
  }

  const screen = await newPlayer(browser, screenOptions);

  await beforeScreen?.(screen.page);
  const sent = recordSends(screen.page);

  await screen.page.goto(`/room/${code}/watch`);
  await onStage(screen.page, "lobby");
  await screen.page
    .getByRole("button", { name: "Start the big screen" })
    .click();
  const title = screen.page.getByTestId("watch-title");

  await expect(title).toHaveText(/^Big screen [1-9]\d$/);
  const screenId = (await title.innerText()).replace("Big screen ", "");
  const admitted = await sendRequest(host.page, code, "screen:admit", {
    screenId,
    allow: true,
  });

  expect(admitted.result?.ok, JSON.stringify(admitted.result)).toBe(true);
  await expect(screen.page.getByTestId("join-qr")).toBeVisible(STAGE_TIMEOUT);
  await expectStep(screen.page, "lobby");

  const ask = (page: Page, event: string, payload: unknown) =>
    sendRequest(page, code, event, payload);

  const set = await ask(host.page, "lobby:settings", {
    optionalRoles: [],
    turnTimer: null,
    ...settings,
  });

  expect(set.result?.ok, JSON.stringify(set.result)).toBe(true);

  for (const seat of held.slice(1)) {
    await ask(seat.page, "lobby:ready", { ready: true });
  }

  const seats: Array<WatchSeat> = [];

  const start = async () => {
    const started = await ask(host.page, "lobby:start", null);

    expect(started.result?.ok, JSON.stringify(started.result)).toBe(true);

    for (const seat of held) {
      const view = await currentView(seat.page, code);

      seats.push({
        name: seat.name,
        context: seat.context,
        page: seat.page,
        id: view?.you.id ?? "",
        role: view?.you.role ?? "",
      });
    }

    await expectStep(screen.page, "role_reveal");
  };

  const seatOf = (id: string | null | undefined): WatchSeat => {
    const seat = seats.find((s) => s.id === id);

    if (!seat) {
      throw new Error(`No seat ${id}`);
    }

    return seat;
  };

  const move = async (seat: WatchSeat, action: unknown): Promise<SentView> => {
    const answer = await ask(seat.page, "game:action", action);

    expect(answer.result?.ok, JSON.stringify(answer.result)).toBe(true);

    if (!answer.view) {
      throw new Error("No view after an accepted move");
    }

    return answer.view;
  };

  const now = async (): Promise<SentView> => {
    const open = seats.find((s) => !s.page.isClosed())?.page ?? host.page;
    const view = await currentView(open, code);

    if (!view) {
      throw new Error("No view");
    }

    return view;
  };

  const confirm = async (ready: ReadonlyArray<WatchSeat>) => {
    for (const seat of ready) {
      await move(seat, { type: "confirm_role" });
    }
  };

  const draft = async (ids: ReadonlyArray<string>) => {
    const view = await now();

    await move(seatOf(view.leaderId), { type: "draft_team", playerIds: ids });
  };

  const propose = async (): Promise<Array<string>> => {
    const view = await now();
    const team = seats
      .slice(0, view.phase?.teamSize ?? 2)
      .map((seat) => seat.id);

    await move(seatOf(view.leaderId), {
      type: "propose_team",
      playerIds: team,
    });

    return team;
  };

  const vote = async (
    choice: "approve" | "reject",
    voters: ReadonlyArray<WatchSeat> = seats,
  ) => {
    for (const seat of voters) {
      await move(seat, { type: "vote", vote: choice });
    }
  };

  const play = async (team: ReadonlyArray<string>, count = team.length) => {
    for (const id of team.slice(0, count)) {
      await move(seatOf(id), { type: "play_card", card: "success" });
    }
  };

  const examine = async () => {
    const view = await now();
    const target = view.phase?.eligibleIds?.[0];

    await move(seatOf(view.phase?.holderId), {
      type: "lady_examine",
      targetId: target,
    });

    return { holder: seatOf(view.phase?.holderId), target: seatOf(target) };
  };

  const assassinate = async () => {
    const assassin = seats.find((s) => s.role === "assassin");
    const target = seats.find((s) => s.role === "servant");

    if (!assassin || !target) {
      throw new Error("No Assassin or servant");
    }

    await move(assassin, { type: "assassinate", targetId: target.id });
  };

  return {
    code,
    screen: screen.page,
    sent,
    seats,
    seatOf,
    held,
    start,
    now,
    confirm,
    draft,
    propose,
    vote,
    play,
    examine,
    assassinate,
  };
}
