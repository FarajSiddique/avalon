/**
 * For scripts/restart-check.mjs: fill a two-seat room to five with players
 * that exist only as sockets, play one game to game over, go back to the
 * lobby with `room:reset`, then let the extra players leave. The room that
 * the restart check then tests has been through a whole game and a reset.
 */

import { SEAT_KEY_PREFIX } from "../../src/client/storage-keys.ts";

/** One socket in the room: requests answered by their ack, the latest view kept. */
async function openSeat(base, code) {
  const url = new URL(`/api/socket/${code}`, base);

  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  const socket = new WebSocket(url);
  const waiting = new Map();
  const seat = { view: null, socket, request };
  let next = 0;

  socket.addEventListener("message", (message) => {
    if (typeof message.data !== "string" || message.data === "pong") {
      return;
    }

    const frame = JSON.parse(message.data);

    if (frame.type === "state") {
      seat.view = frame.view;
    } else if (frame.type === "ack") {
      waiting.get(frame.id)?.(frame.result);
      waiting.delete(frame.id);
    }
  });

  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve);
    socket.addEventListener("error", reject);
  });

  function request(event, payload) {
    next += 1;
    const id = next;

    return new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error(`${event}: no answer`)),
        10_000,
      );

      waiting.set(id, (result) => {
        clearTimeout(timer);
        resolve(result);
      });
      socket.send(JSON.stringify({ id, event, payload }));
    });
  }

  return seat;
}

/** A request that must succeed. */
async function must(seat, event, payload) {
  const result = await seat.request(event, payload);

  if (!result.ok) {
    throw new Error(`${event} refused: ${JSON.stringify(result.error)}`);
  }
}

/** Wait until this seat's latest view passes `test`. */
async function viewWhere(seat, test) {
  for (let i = 0; i < 200; i += 1) {
    if (seat.view && test(seat.view)) {
      return seat.view;
    }

    await new Promise((resolve) => {
      setTimeout(resolve, 25);
    });
  }

  throw new Error(`no such view; last: ${JSON.stringify(seat.view?.phase)}`);
}

/**
 * @param {string} base the server's address
 * @param {string} code the room
 * @param {Array<import("@playwright/test").Page>} pages the host's page first,
 *   then the guest's: their seats are taken over a second socket with the
 *   page's stored token
 */
export async function playToReset(base, code, pages) {
  const seats = [];

  for (const page of pages) {
    // A page stores its seat token once its own join is answered, which
    // can be after the other page already shows the seat.
    const stored = await page.waitForFunction(
      (key) => window.localStorage.getItem(key),
      `${SEAT_KEY_PREFIX}${code}`,
      { timeout: 20_000 },
    );
    const token = await stored.jsonValue();
    const seat = await openSeat(base, code);

    await must(seat, "room:resume", { token });
    seats.push(seat);
  }

  const extras = [];

  for (const name of ["Bram", "Cora", "Dov"]) {
    const seat = await openSeat(base, code);

    await must(seat, "room:join", { name });
    extras.push(seat);
  }

  const [host, ...guests] = [...seats, ...extras];

  for (const seat of guests) {
    await must(seat, "lobby:ready", { ready: true });
  }

  await must(host, "lobby:start", null);
  const all = [host, ...guests];

  for (const seat of all) {
    await must(seat, "game:action", { type: "confirm_role" });
  }

  // Every seat knows its own role, so the leader can pick Good players only
  // and the game ends after three quests and the assassination.
  const byId = new Map();

  for (const seat of all) {
    const view = await viewWhere(seat, (v) => v.stage === "game");

    byId.set(view.you.id, { seat, role: view.you.role });
  }

  const good = [...byId].filter(([, s]) =>
    ["merlin", "servant"].includes(s.role),
  );

  for (let quest = 0; quest < 3; quest += 1) {
    const view = await viewWhere(
      host,
      (v) => v.phase.name === "team_building" && v.questIndex === quest,
    );
    const team = good.slice(0, view.phase.teamSize).map(([id]) => id);

    await must(byId.get(view.leaderId).seat, "game:action", {
      type: "propose_team",
      playerIds: team,
    });

    for (const seat of all) {
      await must(seat, "game:action", { type: "vote", vote: "approve" });
    }

    for (const id of team) {
      await must(byId.get(id).seat, "game:action", {
        type: "play_card",
        card: "success",
      });
    }
  }

  const [assassin] = [...byId.values()].filter((s) => s.role === "assassin");
  const offered = await viewWhere(
    assassin.seat,
    (v) => v.phase.name === "assassination",
  );

  await must(assassin.seat, "game:action", {
    type: "assassinate",
    targetId: offered.phase.candidateIds[0],
  });
  await viewWhere(host, (v) => v.phase?.name === "game_over");
  await must(host, "room:reset", null);
  await viewWhere(host, (v) => v.stage === "lobby");

  for (const seat of extras) {
    // The leaver's socket is closed by the room, so no ack is awaited.
    seat.socket.send(
      JSON.stringify({ id: 999, event: "room:leave", payload: null }),
    );
  }

  await viewWhere(host, (v) => v.players.length === 2);

  for (const seat of seats) {
    seat.socket.close();
  }
}
