import { must, openSeat, viewWhere } from "./play-to-reset.mjs";

export const TURN_TIMER_S = 30;

export function seatTimedTable(base, code, hostToken) {
  return seatTable(base, code, hostToken, TURN_TIMER_S, [
    "Bors",
    "Kay",
    "Lynet",
    "Gareth",
  ]);
}

export async function seatTable(base, code, hostToken, turnTimer, names) {
  const host = await openSeat(base, code);

  await must(host, "room:resume", { token: hostToken });
  const seats = [{ seat: host, token: hostToken }];

  for (const name of names) {
    const seat = await openSeat(base, code);
    const grant = await must(seat, "room:join", { name });

    await must(seat, "lobby:ready", { ready: true });
    seats.push({ seat, token: grant.token });
  }

  await must(host, "lobby:settings", {
    optionalRoles: [],
    ladyOfTheLake: false,
    turnTimer,
  });
  await viewWhere(host, (v) => v.settings.turnTimer === turnTimer);
  await must(host, "lobby:start", null);

  for (const { seat } of seats) {
    await must(seat, "game:action", { type: "confirm_role" });
  }

  for (const entry of seats) {
    const view = await viewWhere(
      entry.seat,
      (v) => v.stage === "game" && v.phase.name === "team_building",
    );

    entry.id = view.you.id;
  }

  return seats;
}

export async function voteAllButOne(seats) {
  const [{ seat: first }] = seats;
  const building = await viewWhere(first, (v) => v.turn !== null);
  const leader = seats.find((s) => s.id === building.leaderId);
  const team = seats.slice(0, building.phase.teamSize).map((s) => s.id);

  await must(leader.seat, "game:action", {
    type: "propose_team",
    playerIds: team,
  });
  const voting = await viewWhere(
    first,
    (v) => v.phase.name === "team_vote" && v.turn !== null,
  );
  const missing = seats.at(-1);

  for (const [i, { seat }] of seats.slice(0, -1).entries()) {
    await must(seat, "game:action", {
      type: "vote",
      vote: i < 2 ? "approve" : "reject",
    });
  }

  await viewWhere(first, (v) => v.phase.votedIds?.length === seats.length - 1);

  return { endsAt: voting.turn.endsAt, missingId: missing.id, team };
}

export async function resumeAll(base, code, seats) {
  for (const entry of seats) {
    entry.seat = await openSeat(base, code);
    await must(entry.seat, "room:resume", { token: entry.token });
  }
}

export function closeAll(seats) {
  for (const { seat } of seats) {
    seat.socket.close();
  }
}

export async function playOneQuestCard(seats, team) {
  const onTeam = seats.find((s) => s.id === team[0]);

  await must(onTeam.seat, "game:action", {
    type: "play_card",
    card: "success",
  });

  const views = [];

  for (const { seat } of seats) {
    views.push(
      await viewWhere(
        seat,
        (v) => v.phase.name === "quest" && v.phase.playedCount === 1,
      ),
    );
  }

  return views;
}
