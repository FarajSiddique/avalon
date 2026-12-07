import { expect, test, type Page } from "@playwright/test";
import {
  closePlayers,
  createRoom,
  joinRoom,
  newPlayer,
  sendRequest,
  watchViews,
  type SentView,
} from "./room-helpers";

/**
 * The end of a game over the room's socket: Good wins three quests, the
 * Assassin names Merlin, and every phone is shown every role. Then the host
 * takes the table back to the lobby and deals again. The game screens are
 * not built yet, so every move is a raw request.
 */

test.afterEach(closePlayers);

interface Seat {
  page: Page;
  id: string;
  role: string;
}

test("the Assassin names Merlin, every role is revealed, and the host takes the table back to the lobby", async ({
  browser,
}) => {
  test.setTimeout(300_000);
  // Each scene holds one frame. A CI runner draws them in software, and
  // five animating scenes starve every other page on it of frames.
  const motion = { reducedMotion: "reduce" } as const;
  const host = await newPlayer(browser, motion);
  const sent = new Map<Page, Array<SentView>>([
    [host.page, watchViews(host.page)],
  ]);
  const code = await createRoom(host.page, "Wren");
  const pages = [host.page];

  for (const name of ["Ansel", "Bram", "Cora", "Dov"]) {
    const guest = await newPlayer(browser, motion);

    sent.set(guest.page, watchViews(guest.page));
    await joinRoom(guest.page, code, name);
    pages.push(guest.page);
  }

  const ask = (page: Page, event: string, payload: unknown) =>
    sendRequest(page, code, event, payload);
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
    seats.push({ page, id: view.you.id, role: view.you.role ?? "" });
  }

  const seatOf = (id: string) => {
    const seat = seats.find((s) => s.id === id);

    if (!seat) {
      throw new Error(`no seat ${id}`);
    }

    return seat;
  };

  const withRole = (role: string) => seats.filter((s) => s.role === role);
  const good = seats.filter((s) => ["merlin", "servant"].includes(s.role));
  const [assassin] = withRole("assassin");
  const [merlin] = withRole("merlin");
  const [minion] = withRole("minion");

  if (!assassin || !merlin || !minion || !view) {
    throw new Error("a five-player game has Merlin, an Assassin and a Minion");
  }

  // Every leader proposes Good players only, everyone approves, and the team
  // plays Success: three quests, then the assassination.
  for (let quest = 0; quest < 3; quest += 1) {
    expect(view.phase?.name).toBe("team_building");
    const team = good.slice(0, view.phase?.teamSize ?? 0).map((s) => s.id);

    view = await move(seatOf(view.leaderId ?? "").page, {
      type: "propose_team",
      playerIds: team,
    });

    for (const seat of seats) {
      view = await move(seat.page, { type: "vote", vote: "approve" });
    }

    for (const id of team) {
      view = await move(seatOf(id).page, {
        type: "play_card",
        card: "success",
      });
    }
  }

  expect(view.phase?.name).toBe("assassination");

  // Only the Assassin's view names the candidates: not the Assassin, not the
  // Minion they know. Everyone else's names nobody.
  const candidates = seats
    .flatMap((s) => (s === assassin || s === minion ? [] : [s.id]))
    .toSorted();

  for (const seat of seats) {
    const views = sent.get(seat.page) ?? [];

    await expect
      .poll(() => {
        const phase = views.at(-1)?.phase;

        return phase?.candidateIds
          ? { ...phase, candidateIds: phase.candidateIds.toSorted() }
          : phase;
      })
      .toEqual(
        seat === assassin
          ? { name: "assassination", candidateIds: candidates }
          : { name: "assassination" },
      );
  }

  // Refused: Merlin trying, and the Assassin naming a known ally.
  expect(
    (await act(merlin.page, { type: "assassinate", targetId: assassin.id }))
      .result,
  ).toMatchObject({ ok: false, error: { code: "NOT_ALLOWED" } });
  expect(
    (await act(assassin.page, { type: "assassinate", targetId: minion.id }))
      .result,
  ).toMatchObject({ ok: false, error: { code: "INVALID_PAYLOAD" } });

  // The Assassin names Merlin: Evil wins.
  const named = await act(assassin.page, {
    type: "assassinate",
    targetId: merlin.id,
  });

  expect(named.result).toEqual({ ok: true, data: null });

  const roles = Object.fromEntries(seats.map((s) => [s.id, s.role]));

  for (const seat of seats) {
    const views = sent.get(seat.page) ?? [];

    await expect
      .poll(() => views.at(-1)?.phase)
      .toEqual({
        name: "game_over",
        winner: "evil",
        reason: "merlin_assassinated",
        roles,
        assassinTargetId: merlin.id,
      });
    // Roles were never shown before game over.
    expect(
      views.filter((v) => v.phase?.roles && v.phase.name !== "game_over"),
    ).toEqual([]);
  }

  // The game is over: a second name is refused.
  expect(
    (await act(assassin.page, { type: "assassinate", targetId: merlin.id }))
      .result,
  ).toMatchObject({ ok: false, error: { code: "NOT_ALLOWED" } });

  // Back to lobby: a guest may not, the host may.
  const [, guest] = seats;

  if (!guest) {
    throw new Error("no guest");
  }

  expect((await ask(guest.page, "room:reset", null)).result).toMatchObject({
    ok: false,
    error: { code: "NOT_HOST" },
  });
  expect((await ask(host.page, "room:reset", null)).result).toEqual({
    ok: true,
    data: null,
  });

  // Every phone is sent a lobby view: the same seats in the same order,
  // nobody ready, and no game.
  for (const seat of seats) {
    const views = sent.get(seat.page) ?? [];

    await expect.poll(() => views.at(-1)?.stage).toBe("lobby");
    expect(
      views.at(-1)?.players.map((p) => ({ id: p.id, ready: p.ready })),
    ).toEqual(seats.map((s) => ({ id: s.id, ready: false })));
    expect(views.at(-1)?.you.id).toBe(seat.id);
    expect(views.at(-1)?.phase).toBeUndefined();
  }

  // In the lobby there is nothing to reset.
  expect((await ask(host.page, "room:reset", null)).result).toMatchObject({
    ok: false,
    error: { code: "NOT_ALLOWED" },
  });

  // The guests ready up again and the host deals a fresh game.
  for (const seat of seats.slice(1)) {
    await ask(seat.page, "lobby:ready", { ready: true });
  }

  expect((await ask(host.page, "lobby:start", null)).result?.ok).toBe(true);

  for (const seat of seats) {
    const views = sent.get(seat.page) ?? [];

    await expect.poll(() => views.at(-1)?.phase?.name).toBe("role_reveal");
    expect(views.at(-1)?.you.id).toBe(seat.id);
  }
});
