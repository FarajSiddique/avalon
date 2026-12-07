import { expect, test } from "@playwright/test";
import { closePlayers } from "./room-helpers";
import { startFiveSeatGame } from "./socket-table";

/**
 * The end of a game over the room's socket: Good wins three quests, the
 * Assassin names Merlin, and every phone is shown every role. Then the host
 * takes the table back to the lobby and deals again. The game screens are
 * not built yet, so every move is a raw request.
 */

test.afterEach(closePlayers);

test("the Assassin names Merlin, every role is revealed, and the host takes the table back to the lobby", async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const table = await startFiveSeatGame(browser);
  const { host, seats, ask, act } = table;
  const sent = new Map(seats.map((s) => [s.page, s.views]));
  const [assassin] = table.withRole("assassin");
  const [merlin] = table.withRole("merlin");
  const [minion] = table.withRole("minion");

  if (!assassin || !merlin || !minion) {
    throw new Error("a five-player game has Merlin, an Assassin and a Minion");
  }

  // Good wins three quests, then the assassination.
  let view = table.started;

  for (let quest = 0; quest < 3; quest += 1) {
    view = await table.winQuest(view);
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
