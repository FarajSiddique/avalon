import { expect, type Browser, type Page } from "@playwright/test";
import {
  createRoom,
  joinRoom,
  newPlayer,
  holdSeat,
  sendRequest,
  type SentView,
} from "./room-helpers";

export interface Seat {
  page: Page;
  id: string;
  role: string;
  views: Array<SentView>;
}

export async function startFiveSeatGame(
  browser: Browser,
  settings?: { optionalRoles: Array<string>; ladyOfTheLake: boolean },
) {
  const motion = { reducedMotion: "reduce" } as const;
  const joined = await newPlayer(browser, motion);
  const code = await createRoom(joined.page, "Wren");
  const host = await holdSeat(joined.context, code);

  await joined.page.close();
  const held = [host];

  for (const name of ["Ansel", "Bram", "Cora", "Dov"]) {
    const guest = await newPlayer(browser, motion);

    await joinRoom(guest.page, code, name);
    held.push(await holdSeat(guest.context, code));
    await guest.page.close();
  }

  const pages = held.map((h) => h.page);
  const sent = new Map(held.map((h) => [h.page, h.views]));

  const ask = (page: Page, event: string, payload: unknown) =>
    sendRequest(page, code, event, payload);
  const act = (page: Page, action: unknown) => ask(page, "game:action", action);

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
    started: view,
  };
}
