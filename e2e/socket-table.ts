import {
  expect,
  type Browser,
  type BrowserContext,
  type Page,
} from "@playwright/test";
import {
  createRoom,
  joinRoom,
  newPlayer,
  sendRequest,
  watchViews,
  type SentView,
} from "./room-helpers";

/**
 * Five players at a started game, driven over raw sockets. Each seat is a
 * browser context that joined through the page, which keeps receiving its
 * views. Every move is a request sent from a second, plain page of the same
 * browser (same storage, so the same seat): a page drawing the scene in
 * software is too busy on a CI runner to send them quickly.
 */

export interface Seat {
  page: Page;
  id: string;
  role: string;
  /** Every view this seat's page was sent, in order. */
  views: Array<SentView>;
}

export async function startFiveSeatGame(
  browser: Browser,
  settings?: { optionalRoles: Array<string>; ladyOfTheLake: boolean },
) {
  // Each scene holds one frame. A CI runner draws them in software, and
  // five animating scenes starve every other page on it of frames.
  const motion = { reducedMotion: "reduce" } as const;
  const host = await newPlayer(browser, motion);
  const sent = new Map<Page, Array<SentView>>([
    [host.page, watchViews(host.page)],
  ]);
  const code = await createRoom(host.page, "Wren");
  const pages = [host.page];
  const contexts = new Map<Page, BrowserContext>([[host.page, host.context]]);

  for (const name of ["Ansel", "Bram", "Cora", "Dov"]) {
    const guest = await newPlayer(browser, motion);

    sent.set(guest.page, watchViews(guest.page));
    await joinRoom(guest.page, code, name);
    pages.push(guest.page);
    contexts.set(guest.page, guest.context);
  }

  // A plain page per seat that sends that seat's requests.
  const drivers = new Map<Page, Page>();

  for (const page of pages) {
    const driver = await contexts.get(page)?.newPage();

    if (!driver) {
      throw new Error("no context");
    }

    await driver.goto("/api/health");
    drivers.set(page, driver);
  }

  const ask = (page: Page, event: string, payload: unknown) =>
    sendRequest(drivers.get(page) ?? page, code, event, payload);
  // A refused move brings no view back.
  const act = (page: Page, action: unknown) => ask(page, "game:action", action);

  // The mover's own view after a move that must succeed.
  const move = async (page: Page, action: unknown): Promise<SentView> => {
    const answer = await act(page, action);

    expect(answer.result?.ok, JSON.stringify(answer.result)).toBe(true);

    if (!answer.view) {
      throw new Error("no view after an accepted move");
    }

    return answer.view;
  };

  if (settings) {
    expect((await ask(host.page, "lobby:settings", settings)).result?.ok).toBe(
      true,
    );
  }

  for (const page of pages.slice(1)) {
    await ask(page, "lobby:ready", { ready: true });
  }

  expect((await ask(host.page, "lobby:start", null)).result?.ok).toBe(true);

  // Each player confirms their role. The test learns every seat's role from
  // that seat's own view.
  const seats: Array<Seat> = [];
  let view: SentView | null = null;

  for (const page of pages) {
    view = await move(page, { type: "confirm_role" });
    seats.push({
      page,
      id: view.you.id,
      role: view.you.role ?? "",
      views: sent.get(page) ?? [],
    });
  }

  if (!view) {
    throw new Error("no players");
  }

  const seatOf = (id: string): Seat => {
    const seat = seats.find((s) => s.id === id);

    if (!seat) {
      throw new Error(`no seat ${id}`);
    }

    return seat;
  };

  const good = seats.filter((s) => ["merlin", "servant"].includes(s.role));

  /**
   * One quest that Good wins: the leader proposes Good players only,
   * everyone approves, and the team plays Success. Takes the view before,
   * in team building; returns the last mover's view after.
   */
  async function winQuest(before: SentView): Promise<SentView> {
    expect(before.phase?.name).toBe("team_building");
    const team = good.slice(0, before.phase?.teamSize ?? 0).map((s) => s.id);
    let after = await move(seatOf(before.leaderId ?? "").page, {
      type: "propose_team",
      playerIds: team,
    });

    for (const seat of seats) {
      after = await move(seat.page, { type: "vote", vote: "approve" });
    }

    for (const id of team) {
      after = await move(seatOf(id).page, {
        type: "play_card",
        card: "success",
      });
    }

    return after;
  }

  return {
    host,
    code,
    seats,
    seatOf,
    withRole: (role: string) => seats.filter((s) => s.role === role),
    ask,
    act,
    move,
    winQuest,
    /** The first seat's view once every role is confirmed. */
    started: view,
  };
}
