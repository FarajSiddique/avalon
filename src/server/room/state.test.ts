import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  EMPTY_ROOM_TTL_MS,
  HOST_AWAY_MS,
  HOST_UPDATE_GAP_MS,
  LOBBY_IDLE_TTL_MS,
  MAX_PLAYERS,
  MAX_SCREEN_REQUESTS,
  MAX_SCREENS,
  ROOM_MAX_AGE_MS,
} from "@/shared/constants";
import { DEFAULT_AVATAR, avatarFor, type Avatar } from "@/shared/avatar";
import { legalMove } from "../game/random-play";
import { seededRng } from "../game/rng";
import { randomRoomCode } from "./code";
import {
  RoomError,
  admitScreen,
  createRoom,
  endRoomGame,
  findSeat,
  hostUpdate,
  joinRoom,
  kickSeat,
  leaveRoom,
  nextDue,
  openScreen,
  pickConnectedHost,
  pickNextHost,
  recordActivity,
  refuseScreen,
  setAvatar,
  setReady,
  setSettings,
  applyRoomAction,
  expireRoomTurn,
  resetRoom,
  startBlockers,
  startRoomGame,
  upgradeRoom,
  withPresence,
  type RoomDeps,
  type RoomState,
  type ScreenTicket,
} from "./state";

function fixedDeps(start = 1000) {
  const clock = { now: start };
  let n = 0;
  const deps: RoomDeps = {
    now: () => clock.now,
    newId: () => `p${(n += 1)}`,
    newSecret: () => `secret-${n + 1}`,
    randomInt: () => 0,
  };

  return { deps, clock };
}

function errorCode(run: () => void): string | undefined {
  try {
    run();
  } catch (error) {
    if (error instanceof RoomError) {
      return error.code;
    }

    throw error;
  }

  return undefined;
}

describe("room codes", () => {
  it("are four letters from the safe alphabet", () => {
    const rolls = [0, 1, 2, 18];

    expect(randomRoomCode(() => rolls.shift() ?? 0)).toBe("BCDZ");
  });
});

describe("room state", () => {
  it("creates a room with the creator as host", () => {
    const { deps } = fixedDeps();
    const { state, player, token } = createRoom(
      "BCDF",
      "Wren",
      undefined,
      deps,
    );

    expect(state.hostId).toBe(player.id);
    expect(state.players).toEqual([player]);
    expect(state.game).toBeNull();
    expect(token.startsWith("BCDF.")).toBe(true);
  });

  it("seats joiners in order without changing the old state", () => {
    const { deps } = fixedDeps();
    const created = createRoom("BCDF", "Wren", undefined, deps);
    const joined = joinRoom(created.state, "Ansel", undefined, deps);

    expect(joined.state.players.map((p) => p.name)).toEqual(["Wren", "Ansel"]);
    expect(created.state.players).toHaveLength(1);
  });

  it.each([
    ["Alice ", "alice"],
    ["White Cloak", "White Cl\u043Eak"],
    ["White Cloak", "white clo\u03B1k"],
    ["Jos\u00E9", "Jose"],
    ["\u0410\u043D\u043D\u0430", "Anna"],
    ["\u041D\u0438\u043D\u0430", "\u043D\u0438\u043D\u0430"],
  ])("with %j seated, refuses %j as the same name", (seated, joining) => {
    const { deps } = fixedDeps();
    const state = createRoom("BCDF", seated, undefined, deps).state;

    expect(errorCode(() => joinRoom(state, joining, undefined, deps))).toBe(
      "NAME_TAKEN",
    );
  });

  it("seats Иван and Ivan side by side, and keeps each name as typed", () => {
    const { deps } = fixedDeps();
    const ivan = createRoom("BCDF", "Иван", undefined, deps).state;
    const both = joinRoom(ivan, "Ivan", undefined, deps).state;

    expect(both.players.map((p) => p.name)).toEqual(["Иван", "Ivan"]);
  });

  it("rejects a taken name and a full room", () => {
    const { deps } = fixedDeps();
    let state = createRoom("BCDF", "P1", undefined, deps).state;

    expect(errorCode(() => joinRoom(state, "p1", undefined, deps))).toBe(
      "NAME_TAKEN",
    );

    for (let i = 2; i <= MAX_PLAYERS; i += 1) {
      state = joinRoom(state, `P${i}`, undefined, deps).state;
    }

    expect(errorCode(() => joinRoom(state, "Late", undefined, deps))).toBe(
      "ROOM_FULL",
    );
  });

  it("finds a seat only with the right token for this room", () => {
    const { deps } = fixedDeps();
    const host = createRoom("BCDF", "Wren", undefined, deps);
    const guest = joinRoom(host.state, "Ansel", undefined, deps);

    expect(findSeat(guest.state, guest.token)).toBe(guest.player);
    expect(findSeat(guest.state, host.token).id).toBe(host.player.id);

    for (const bad of ["BCDF.wrong", "no-dot", "ZZZZ.secret-1", ""]) {
      expect(errorCode(() => findSeat(guest.state, bad))).toBe(
        "SESSION_INVALID",
      );
    }
  });

  it("stores a hash of the seat secret, never the secret", () => {
    const { deps } = fixedDeps();
    const { state, token } = createRoom("BCDF", "Wren", undefined, deps);
    const secret = token.slice(token.indexOf(".") + 1);

    expect(JSON.stringify(state)).not.toContain(secret);
    expect(state.players[0]?.tokenHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("is plain JSON, so it survives storage unchanged", () => {
    const { deps } = fixedDeps();
    const { state } = joinRoom(
      createRoom("BCDF", "Wren", undefined, deps).state,
      "Ansel",
      undefined,
      deps,
    );

    // oxlint-disable-next-line unicorn/prefer-structured-clone -- proves the state survives JSON
    expect(JSON.parse(JSON.stringify(state))).toEqual(state);
  });
});

describe("room expiry", () => {
  it("tracks when the room became empty", () => {
    const { deps, clock } = fixedDeps();
    const { state } = createRoom("BCDF", "Wren", undefined, deps);

    expect(state.emptySince).toBe(1000);

    const here = new Set([state.hostId]);
    const occupied = withPresence(state, here, clock.now, false);

    expect(occupied.emptySince).toBeNull();
    expect(withPresence(occupied, here, clock.now, false)).toBe(occupied);

    clock.now += 500;
    const empty = withPresence(occupied, new Set(), clock.now, false);

    expect(empty.emptySince).toBe(1500);
    expect(withPresence(empty, new Set(), clock.now + 99, false)).toBe(empty);
  });

  it("expires an empty room after the idle time, and keeps the seat until then", () => {
    const { deps } = fixedDeps();
    const { state, token, player } = createRoom(
      "BCDF",
      "Wren",
      undefined,
      deps,
    );

    expect(nextDue(state, 1000, false)).toBe(1000 + EMPTY_ROOM_TTL_MS);
    expect(nextDue(state, 1000 + EMPTY_ROOM_TTL_MS - 1, false)).not.toBe(
      "expired",
    );
    expect(findSeat(state, token)).toBe(player);
    expect(nextDue(state, 1000 + EMPTY_ROOM_TTL_MS, false)).toBe("expired");
  });

  it("keeps an occupied lobby until the idle-lobby cap", () => {
    const { deps } = fixedDeps();
    const created = createRoom("BCDF", "Wren", undefined, deps).state;
    const occupied = withPresence(
      created,
      new Set([created.hostId]),
      1000,
      false,
    );

    expect(nextDue(occupied, 2000, false)).toBe(1000 + LOBBY_IDLE_TTL_MS);
    expect(nextDue(occupied, 1000 + LOBBY_IDLE_TTL_MS, false)).toBe("expired");
  });
});

function table() {
  const { deps } = fixedDeps();
  const host = createRoom("BCDF", "Wren", undefined, deps);
  const ansel = joinRoom(host.state, "Ansel", undefined, deps);
  const mira = joinRoom(ansel.state, "Mira", undefined, deps);

  return { deps, state: mira.state, host, ansel, mira };
}

const NOW = 1_000_000;

const readyOf = (state: { players: Array<{ id: string; ready: boolean }> }) =>
  Object.fromEntries(state.players.map((p) => [p.id, p.ready]));

describe("ready (issue 16)", () => {
  it("changes only the caller's own seat", () => {
    const { state, host, ansel, mira } = table();
    const next = setReady(state, ansel.player.id, true);

    expect(readyOf(next)).toEqual({
      [host.player.id]: false,
      [ansel.player.id]: true,
      [mira.player.id]: false,
    });
  });

  it("can be taken back, and repeating it changes nothing", () => {
    const { state, ansel } = table();
    const on = setReady(state, ansel.player.id, true);

    expect(setReady(on, ansel.player.id, true)).toBe(on);
    expect(readyOf(setReady(on, ansel.player.id, false))[ansel.player.id]).toBe(
      false,
    );
  });

  it("stays when someone else joins", () => {
    const { deps, state, ansel } = table();
    const on = setReady(state, ansel.player.id, true);
    const joined = joinRoom(on, "Tobias", undefined, deps);

    expect(readyOf(joined.state)[ansel.player.id]).toBe(true);
    expect(joined.player.ready).toBe(false);
  });

  it("is refused for the host: pressing Start is the host's ready", () => {
    const { state, host } = table();

    expect(errorCode(() => setReady(state, host.player.id, true))).toBe(
      "NOT_ALLOWED",
    );
  });

  it("is refused for a seat that is not in the room", () => {
    const { state } = table();

    expect(errorCode(() => setReady(state, "nobody", true))).toBe(
      "NOT_IN_ROOM",
    );
  });
});

function lobby(names: Array<string>) {
  const { deps } = fixedDeps();
  const [first = "Wren", ...rest] = names;
  const created = createRoom("BCDF", first, undefined, deps);
  let state = created.state;
  const tokens = [created.token];

  for (const name of rest) {
    const joined = joinRoom(state, name, undefined, deps);

    state = joined.state;
    tokens.push(joined.token);
  }

  const id = (name: string): string =>
    state.players.find((p) => p.name === name)?.id ?? "missing";

  return { state, tokens, id, deps };
}

describe("kick", () => {
  it("removes the seat, connected or away, and keeps everyone else as is", () => {
    const { state, id } = lobby(["Wren", "Ansel", "Mira"]);
    const kicked = kickSeat(state, id("Wren"), id("Ansel"));

    expect(kicked.players.map((p) => p.name)).toEqual(["Wren", "Mira"]);
    expect(kicked.hostId).toBe(id("Wren"));
    expect(kicked.players[1]).toBe(state.players[2]);
  });

  it("remembers nothing: the token dies and the name is free again", () => {
    const { state, tokens, id, deps } = lobby(["Wren", "Ansel"]);
    const kicked = kickSeat(state, id("Wren"), id("Ansel"));

    expect(errorCode(() => findSeat(kicked, tokens[1] ?? ""))).toBe(
      "SESSION_INVALID",
    );

    const back = joinRoom(kicked, "ansel", undefined, deps);

    expect(back.player.id).not.toBe(id("Ansel"));
    expect(back.player.ready).toBe(false);
    expect(back.state.players.at(-1)).toBe(back.player);
  });

  it.each([
    ["a guest kicks", "Ansel", "Mira", "NOT_HOST"],
    ["the host kicks themselves", "Wren", "Wren", "NOT_ALLOWED"],
    ["the target is gone", "Wren", "nobody", "NOT_IN_ROOM"],
    ["the kicker is gone", "nobody", "Ansel", "NOT_IN_ROOM"],
  ])("is refused when %s", (_, by, target, code) => {
    const { state, id } = lobby(["Wren", "Ansel", "Mira"]);

    expect(errorCode(() => kickSeat(state, id(by), id(target)))).toBe(code);
  });
});

describe("leave", () => {
  it("removes a guest and keeps the host", () => {
    const { state, id } = lobby(["Wren", "Ansel", "Mira"]);
    const left = leaveRoom(state, id("Ansel"), new Set());

    expect(left?.players.map((p) => p.name)).toEqual(["Wren", "Mira"]);
    expect(left?.hostId).toBe(id("Wren"));
  });

  it("leaves the new host not ready when the host leaves", () => {
    const { state, id } = lobby(["Wren", "Ansel", "Mira"]);
    const ready = setReady(state, id("Ansel"), true);
    const left = leaveRoom(ready, id("Wren"), new Set([id("Ansel")]));

    expect(left?.hostId).toBe(id("Ansel"));
    expect(left?.players.find((p) => p.id === id("Ansel"))?.ready).toBe(false);
  });

  it("hands host over at once when the host leaves", () => {
    const { state, id } = lobby(["Wren", "Ansel", "Mira"]);
    const left = leaveRoom(state, id("Wren"), new Set([id("Mira")]));

    expect(left?.hostId).toBe(id("Mira"));
    expect(left?.players.map((p) => p.name)).toEqual(["Ansel", "Mira"]);
  });

  it("ends the room when the last seat leaves", () => {
    const { state, id } = lobby(["Wren"]);

    expect(leaveRoom(state, id("Wren"), new Set([id("Wren")]))).toBeNull();
  });

  it("is refused for a seat that is not in the room", () => {
    const { state } = lobby(["Wren", "Ansel"]);

    expect(errorCode(() => leaveRoom(state, "nobody", new Set()))).toBe(
      "NOT_IN_ROOM",
    );
  });
});

describe("leave at game over (issue 268)", () => {
  it("takes a guest's seat and token but keeps their name and look for the end screen", () => {
    const { t, over } = finished();
    const bram = over.players.find((p) => p.id === t.id("Bram"));
    const left = leaveRoom(over, t.id("Bram"), t.everyone);

    expect(left?.players.map((p) => p.name)).toEqual([
      "Wren",
      "Ansel",
      "Cora",
      "Dov",
    ]);
    expect(left?.hostId).toBe(t.id("Wren"));
    expect(left?.game).toBe(over.game);
    expect(left?.departed).toEqual([
      { id: bram?.id, name: "Bram", avatar: bram?.avatar },
    ]);
  });

  it("hands a leaving host's role to the next connected seat, who can go back to the lobby", () => {
    const { t, over } = finished();
    const present = new Set([t.id("Wren"), t.id("Bram"), t.id("Cora")]);
    const left = leaveRoom(over, t.id("Wren"), present);

    if (!left) {
      throw new Error("the room ended");
    }

    expect(left.hostId).toBe(t.id("Bram"));
    const reset = resetRoom(left, t.id("Bram"));

    expect(reset.game).toBeNull();
    expect(reset.departed).toEqual([]);
    expect(reset.players.map((p) => p.name)).toEqual([
      "Ansel",
      "Bram",
      "Cora",
      "Dov",
    ]);
  });

  it("ends the room when the last seat leaves", () => {
    const { t, over } = finished();
    let state: RoomState | null = over;

    for (const name of ["Wren", "Ansel", "Bram", "Cora", "Dov"]) {
      expect(state).not.toBeNull();
      state = state && leaveRoom(state, t.id(name), new Set());
    }

    expect(state).toBeNull();
  });

  it.each(["Wren", "Ansel"])(
    "is refused for %s while the game is still on",
    (name) => {
      const t = readyTable();

      expect(
        errorCode(() => leaveRoom(startAs(t, "Wren"), t.id(name), t.everyone)),
      ).toBe("NOT_ALLOWED");
    },
  );

  it("keeps nothing about a seat that leaves the lobby", () => {
    const { state, id } = lobby(["Wren", "Ansel"]);

    expect(leaveRoom(state, id("Ansel"), new Set())?.departed).toEqual([]);
  });
});

describe("next host", () => {
  const { state, id } = lobby(["A", "B", "C", "D"]);

  it.each([
    ["the next connected seat after the host", "B", ["C", "D"], "C"],
    ["wrapping round to the start", "C", ["A", "B"], "A"],
    ["skipping the old host even if connected", "A", ["A", "D"], "D"],
    ["the next seat when everyone else is away", "C", ["C"], "D"],
  ])("is %s", (_, from, connected, expected) => {
    expect(
      pickNextHost(state.players, id(from), new Set(connected.map(id))),
    ).toBe(id(expected));
  });

  it("is refused for a seat that is not in the room", () => {
    expect(
      errorCode(() => pickNextHost(state.players, "nobody", new Set())),
    ).toBe("NOT_IN_ROOM");
  });

  it("is nobody when the host is the only seat", () => {
    const solo = lobby(["A"]);

    expect(
      pickNextHost(solo.state.players, solo.id("A"), new Set()),
    ).toBeNull();
  });
});

describe("settings (issue 18)", () => {
  it("saves any mix the host picks, even one that cannot start yet", () => {
    const { state, host } = table();
    const next = setSettings(state, host.player.id, {
      optionalRoles: ["morgana", "mordred", "oberon"],
      ladyOfTheLake: true,
    });

    expect(next.settings).toEqual({
      optionalRoles: ["morgana", "mordred", "oberon"],
      ladyOfTheLake: true,
      turnTimer: null,
    });
  });

  it("returns the same state when nothing changes, in any role order", () => {
    const { state, host } = table();
    const on = setSettings(state, host.player.id, {
      optionalRoles: ["percival", "morgana"],
      ladyOfTheLake: false,
    });

    expect(
      setSettings(on, host.player.id, {
        optionalRoles: ["morgana", "percival"],
        ladyOfTheLake: false,
      }),
    ).toBe(on);
  });

  it("never stores a role twice", () => {
    const { state, host } = table();
    const next = setSettings(state, host.player.id, {
      optionalRoles: ["oberon", "oberon"],
      ladyOfTheLake: false,
    });

    expect(next.settings.optionalRoles).toEqual(["oberon"]);
    expect(
      setSettings(next, host.player.id, {
        optionalRoles: ["oberon"],
        ladyOfTheLake: false,
      }),
    ).toBe(next);
  });

  it("keeps everyone's ready", () => {
    const { state, host, ansel } = table();
    const on = setReady(state, ansel.player.id, true);
    const next = setSettings(on, host.player.id, {
      optionalRoles: ["oberon"],
      ladyOfTheLake: false,
    });

    expect(readyOf(next)[ansel.player.id]).toBe(true);
  });

  it("is refused for anyone but the host", () => {
    const { state, ansel } = table();

    expect(
      errorCode(() =>
        setSettings(state, ansel.player.id, {
          optionalRoles: [],
          ladyOfTheLake: true,
        }),
      ),
    ).toBe("NOT_HOST");
  });
});

const T = 50_000;

function awayHost(overrides: Partial<RoomState> = {}) {
  const { state, id } = lobby(["A", "B", "C"]);

  return {
    state: { ...state, emptySince: null, hostAwaySince: T, ...overrides },
    id,
  };
}

const ids = (id: (name: string) => string, names: Array<string>) =>
  new Set(names.map(id));

describe("host hand-over (issue 19)", () => {
  it.each<{
    name: string;
    host?: string;
    since: number | null;
    connected: Array<string>;
    now: number;
    expectHost: string;
    expectSince: number | null;
  }>([
    {
      name: "the clock starts when the host's last socket closes",
      since: null,
      connected: ["B"],
      now: T,
      expectHost: "A",
      expectSince: T,
    },
    {
      name: "the clock keeps its start while the host stays away",
      since: T,
      connected: ["B"],
      now: T + 10_000,
      expectHost: "A",
      expectSince: T,
    },
    {
      name: "the host coming back before the deadline cancels it",
      since: T,
      connected: ["A", "B"],
      now: T + HOST_AWAY_MS - 1,
      expectHost: "A",
      expectSince: null,
    },
    {
      name: "nothing happens a moment before the deadline",
      since: T,
      connected: ["B"],
      now: T + HOST_AWAY_MS - 1,
      expectHost: "A",
      expectSince: T,
    },
    {
      name: "at the deadline the role passes to a connected seat",
      since: T,
      connected: ["C"],
      now: T + HOST_AWAY_MS,
      expectHost: "C",
      expectSince: null,
    },
    {
      name: "the pick is the first connected seat after the old host",
      since: T,
      connected: ["B", "C"],
      now: T + HOST_AWAY_MS,
      expectHost: "B",
      expectSince: null,
    },
    {
      name: "the pick wraps round seat order",
      host: "C",
      since: T,
      connected: ["A"],
      now: T + HOST_AWAY_MS,
      expectHost: "A",
      expectSince: null,
    },
    {
      name: "with nobody else connected the away host keeps the role",
      since: T,
      connected: [],
      now: T + 2 * HOST_AWAY_MS,
      expectHost: "A",
      expectSince: T,
    },
    {
      name: "after that, the first seat to connect takes it at once",
      since: T,
      connected: ["B"],
      now: T + 2 * HOST_AWAY_MS,
      expectHost: "B",
      expectSince: null,
    },
  ])("$name", ({ host, since, connected, now, expectHost, expectSince }) => {
    const { state, id } = awayHost({ hostAwaySince: since });
    const start = host ? { ...state, hostId: id(host) } : state;
    const next = withPresence(start, ids(id, connected), now, false);

    expect(next.hostId).toBe(id(expectHost));
    expect(next.hostAwaySince).toBe(expectSince);
  });

  it("clears the ready of both the old and the new host", () => {
    const { state, id } = awayHost();
    const ready = setReady(state, id("B"), true);
    const next = withPresence(ready, ids(id, ["B"]), T + HOST_AWAY_MS, false);

    expect(next.hostId).toBe(id("B"));
    expect(readyOf(next)).toEqual({
      [id("A")]: false,
      [id("B")]: false,
      [id("C")]: false,
    });
  });

  it("never passes back: the old host returns as an ordinary seat", () => {
    const { state, id } = awayHost();
    const handed = withPresence(state, ids(id, ["B"]), T + HOST_AWAY_MS, false);
    const back = withPresence(
      handed,
      ids(id, ["A", "B"]),
      T + HOST_AWAY_MS + 5,
      false,
    );

    expect(back.hostId).toBe(id("B"));
    expect(back.hostAwaySince).toBeNull();
  });

  it("returns the same object when nothing changes", () => {
    const { state, id } = awayHost({ hostAwaySince: null });

    expect(withPresence(state, ids(id, ["A"]), T, false)).toBe(state);
  });

  it("keeps the room's empty clock in step too", () => {
    const { state, id } = awayHost({ hostAwaySince: null });
    const empty = withPresence(state, new Set(), T, false);

    expect(empty.emptySince).toBe(T);
    expect(empty.hostAwaySince).toBe(T);
    expect(
      withPresence(empty, ids(id, ["B"]), T + 1, false).emptySince,
    ).toBeNull();
  });
});

describe("pickConnectedHost", () => {
  const { state, id } = lobby(["A", "B", "C", "D"]);

  it.each([
    ["the next connected seat", "A", ["C", "D"], "C"],
    ["wrapping round", "C", ["B"], "B"],
    ["never the old host itself", "A", ["A", "D"], "D"],
  ])("is %s", (_, from, connected, expected) => {
    expect(pickConnectedHost(state.players, id(from), ids(id, connected))).toBe(
      id(expected),
    );
  });

  it("is nobody when no other seat is connected", () => {
    expect(
      pickConnectedHost(state.players, id("A"), ids(id, ["A"])),
    ).toBeNull();
  });

  it("is refused for a seat that is not in the room", () => {
    expect(
      errorCode(() => pickConnectedHost(state.players, "nobody", new Set())),
    ).toBe("NOT_IN_ROOM");
  });
});

describe("next due", () => {
  const { state } = lobby(["A", "B"]);
  const created = state.createdAt;
  const E = created + 5000;

  it.each<[string, Partial<RoomState>, number, number | "expired"]>([
    [
      "an occupied lobby with its host is due at the idle-lobby cap",
      { emptySince: null, hostAwaySince: null },
      created,
      created + LOBBY_IDLE_TTL_MS,
    ],
    [
      "an empty room is due when it would expire",
      { emptySince: E, hostAwaySince: null },
      E,
      E + EMPTY_ROOM_TTL_MS,
    ],
    [
      "a hand-over deadline ahead comes first",
      { emptySince: null, hostAwaySince: E },
      E,
      E + HOST_AWAY_MS,
    ],
    [
      "a passed deadline with nobody to take over is not counted",
      { emptySince: E, hostAwaySince: E },
      E + HOST_AWAY_MS,
      E + EMPTY_ROOM_TTL_MS,
    ],
    [
      "an empty room expires after the idle time",
      { emptySince: E, hostAwaySince: E },
      E + EMPTY_ROOM_TTL_MS,
      "expired",
    ],
    [
      "any room expires at the age cap",
      { emptySince: null, hostAwaySince: null },
      created + ROOM_MAX_AGE_MS,
      "expired",
    ],
  ])("%s", (_, fields, now, expected) => {
    expect(nextDue({ ...state, ...fields }, now, false)).toBe(expected);
  });
});

describe("saved rooms (upgradeRoom)", () => {
  it("loads a room saved before the hand-over clock with no clock running", () => {
    const { state } = lobby(["A", "B"]);
    const { hostAwaySince: _, ...old } = state;
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- stands in for what an older deploy stored
    const upgraded = upgradeRoom(old as RoomState, 0);

    expect(upgraded).toEqual({ ...state, hostAwaySince: null });
  });

  it("loads a room saved before seats could leave at game over with nobody departed", () => {
    const { state } = lobby(["A", "B"]);
    const { departed: _, ...old } = state;
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- stands in for what an older deploy stored
    const upgraded = upgradeRoom(old as RoomState, 0);

    expect(upgraded).toEqual({ ...state, departed: [] });
  });

  it("loads a room saved before a game could be ended early with nobody named @6g-check-5", () => {
    const { state } = lobby(["A", "B"]);
    const { endedEarlyBy: _, ...old } = state;
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- stands in for what an older deploy stored
    const upgraded = upgradeRoom(old as RoomState, 0);

    expect(upgraded).toEqual({ ...state, endedEarlyBy: null });
  });

  it("returns a current room as it is", () => {
    const { state } = lobby(["A", "B"]);

    expect(upgradeRoom(state, 0)).toBe(state);
  });

  it("creates rooms with no clock running", () => {
    expect(lobby(["A"]).state.hostAwaySince).toBeNull();
  });

  it("loads a room saved before the game existed as a lobby", () => {
    const { state } = lobby(["A", "B"]);
    const { game: _, ...old } = state;
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- stands in for what an older deploy stored
    const upgraded = upgradeRoom(old as RoomState, 0);

    expect(upgraded).toEqual({ ...state, game: null });
  });

  it("loads a game saved before the Lady of the Lake with the Lady off", () => {
    const t = readyTable();
    const lobbyWithLady = setSettings(t.state, t.id("Wren"), {
      optionalRoles: [],
      ladyOfTheLake: true,
    });
    const started = startAs(t, "Wren", lobbyWithLady);

    if (!started.game) {
      throw new Error("no game");
    }

    const { lady: _l, ladyResults: _r, ...oldGame } = started.game;
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- stands in for what an older deploy stored
    const old = { ...started, game: oldGame } as RoomState;
    const upgraded = upgradeRoom(old, 0);

    expect(upgraded.game).toEqual({
      ...oldGame,
      settings: { ...oldGame.settings, ladyOfTheLake: false },
      lady: null,
      ladyResults: {},
    });
    expect(upgraded.settings.ladyOfTheLake).toBe(true);
    expect(
      applyRoomAction(upgraded, t.id("Bram"), { type: "confirm_role" }, NOW)
        .game?.phase.name,
    ).toBe("role_reveal");
  });

  it("leaves a game with the Lady fields as it is", () => {
    const t = readyTable();
    const started = startAs(t, "Wren");

    expect(upgradeRoom(started, 0)).toBe(started);
  });

  it("gives a Lady's turn saved before it was timed a null deadline", () => {
    const t = readyTable();
    const started = startAs(t, "Wren");

    if (!started.game) {
      throw new Error("no game");
    }

    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- stands in for what an older deploy stored
    const old = {
      ...started,
      game: { ...started.game, phase: { name: "lady" } },
    } as RoomState;
    const upgraded = upgradeRoom(old, 0);

    expect(upgraded.game?.phase).toEqual({ name: "lady", deadline: null });
    expect(upgradeRoom(upgraded, 0)).toBe(upgraded);
  });
});

const avatarOf = (state: RoomState, id: string) =>
  state.players.find((p) => p.id === id)?.avatar;

describe("looks (issue 21)", () => {
  const look: Avatar = {
    body: "male",
    skin: "starborn",
    cloak: "moss",
    headwear: "helm",
    emblem: "key",
  };
  const other: Avatar = { ...DEFAULT_AVATAR, cloak: "plum" };

  it.each([
    ["without a look gets the look from its id", undefined, avatarFor("p2")],
    ["with a look keeps it", look, look],
  ])("a join %s", (_case, avatar, expected) => {
    const { deps } = fixedDeps();
    const host = createRoom("BCDF", "Wren", undefined, deps);
    const joined = joinRoom(host.state, "Ansel", avatar, deps);

    expect(joined.player.id).toBe("p2");
    expect(avatarOf(joined.state, "p2")).toEqual(expected);
  });

  it.each([
    ["without a look gets the look from its id", undefined, avatarFor("p1")],
    ["with a look keeps it", look, look],
  ])("a created room's host %s", (_case, avatar, expected) => {
    const { deps } = fixedDeps();
    const { state, player } = createRoom("BCDF", "Wren", avatar, deps);

    expect(player.id).toBe("p1");
    expect(avatarOf(state, "p1")).toEqual(expected);
  });

  it("stores a copy, not the object it was given", () => {
    const { deps } = fixedDeps();
    const given = { ...look };
    const { state } = createRoom("BCDF", "Wren", given, deps);

    given.cloak = "rose";
    expect(avatarOf(state, "p1")).toEqual(look);
  });

  it("a seat changes its own look; nothing else changes, ready included", () => {
    const { state: start, id } = lobby(["Wren", "Ansel", "Mira"]);
    const state = setReady(start, id("Ansel"), true);
    const next = setAvatar(state, id("Ansel"), other);

    expect(avatarOf(next, id("Ansel"))).toEqual(other);
    expect(next.players.find((p) => p.id === id("Ansel"))?.ready).toBe(true);
    expect(next.players.filter((p) => p.id !== id("Ansel"))).toEqual(
      state.players.filter((p) => p.id !== id("Ansel")),
    );
  });

  it("the host may change their look too", () => {
    const { state, id } = lobby(["Wren", "Ansel"]);

    expect(avatarOf(setAvatar(state, id("Wren"), other), id("Wren"))).toEqual(
      other,
    );
  });

  it("the same look again returns the same object", () => {
    const { state, id } = lobby(["Wren", "Ansel"]);
    const same = { ...avatarFor(id("Ansel")) };

    expect(setAvatar(state, id("Ansel"), same)).toBe(state);
  });

  it.each([
    [
      "a player with no seat",
      (state: RoomState) => setAvatar(state, "nobody", look),
      "NOT_IN_ROOM",
    ],
    [
      "anyone during a game",
      (state: RoomState) =>
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- stands in for a started game
        setAvatar({ ...state, game: {} as never }, "p2", look),
      "ROOM_IN_PROGRESS",
    ],
  ])("refuses %s", (_case, run, code) => {
    const { state } = lobby(["Wren", "Ansel"]);

    expect(errorCode(() => run(state))).toBe(code);
  });

  it("two seats may share a look", () => {
    const { state, id } = lobby(["Wren", "Ansel", "Mira"]);
    const next = setAvatar(
      setAvatar(state, id("Ansel"), look),
      id("Mira"),
      look,
    );

    expect(avatarOf(next, id("Ansel"))).toEqual(look);
    expect(avatarOf(next, id("Mira"))).toEqual(look);
  });

  it("an old saved room gives each seat without a look the look from its id", () => {
    const { state: start, id } = lobby(["Wren", "Ansel", "Mira"]);
    const state = setAvatar(start, id("Mira"), look);
    const old = {
      ...state,
      players: state.players.map((p) => {
        if (p.id === id("Mira")) {
          return p;
        }

        const { avatar: _, ...rest } = p;

        return rest;
      }),
    };
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- stands in for what an older deploy stored
    const upgraded = upgradeRoom(old as RoomState, 0);

    expect(avatarOf(upgraded, id("Wren"))).toEqual(avatarFor(id("Wren")));
    expect(avatarOf(upgraded, id("Ansel"))).toEqual(avatarFor(id("Ansel")));
    expect(avatarOf(upgraded, id("Mira"))).toEqual(look);
  });

  it("an old room missing both the clock and the looks gets both", () => {
    const { state } = lobby(["Wren", "Ansel"]);
    const { hostAwaySince: _, ...rest } = state;
    const old = {
      ...rest,
      players: rest.players.map(({ avatar: _a, ...p }) => p),
    };
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- stands in for what an older deploy stored
    const upgraded = upgradeRoom(old as RoomState, 0);

    expect(upgraded).toEqual({ ...state, hostAwaySince: null });
  });
});

function readyTable() {
  const names = ["Wren", "Ansel", "Bram", "Cora", "Dov"];
  const { state: seated, id } = lobby(names);
  let state = seated;

  for (const name of names.slice(1)) {
    state = setReady(state, id(name), true);
  }

  return { state, id, everyone: new Set(state.players.map((p) => p.id)) };
}

type Table = ReturnType<typeof readyTable>;

function startAs(
  t: Table,
  name: string,
  state = t.state,
  connected = t.everyone,
) {
  return startRoomGame(state, t.id(name), connected, seededRng(1));
}

describe("starting the game (lobby:start)", () => {
  it("deals every seat, in seat order, into role reveal", () => {
    const t = readyTable();
    const started = startAs(t, "Wren");
    const seats = t.state.players.map((p) => p.id);

    expect(started.game?.playerIds).toEqual(seats);
    expect(Object.keys(started.game?.roles ?? {}).toSorted()).toEqual(
      seats.toSorted(),
    );
    expect(started.game?.phase).toEqual({
      name: "role_reveal",
      confirmedIds: [],
    });
    expect(started.players).toEqual(t.state.players);
  });

  it("deals the same roles for the same seed", () => {
    const t = readyTable();

    expect(startAs(t, "Wren").game).toEqual(startAs(t, "Wren").game);
  });

  it.each<[string, (t: Table) => RoomState, string]>([
    ["a guest presses Start", (t) => startAs(t, "Ansel"), "NOT_HOST"],
    [
      "a guest is not ready",
      (t) => startAs(t, "Wren", setReady(t.state, t.id("Bram"), false)),
      "GAME_NOT_STARTABLE",
    ],
    [
      "a seat is away",
      (t) => startAs(t, "Wren", t.state, new Set([t.id("Wren")])),
      "GAME_NOT_STARTABLE",
    ],
    [
      "the game has already started",
      (t) => startAs(t, "Wren", startAs(t, "Wren")),
      "NOT_ALLOWED",
    ],
  ])("is refused when %s", (_, start, code) => {
    const t = readyTable();

    expect(errorCode(() => start(t))).toBe(code);
  });

  it("is refused below five seats", () => {
    const { state, id } = lobby(["Wren", "Ansel"]);
    const ready = setReady(state, id("Ansel"), true);
    const both = new Set([id("Wren"), id("Ansel")]);

    expect(
      errorCode(() => startRoomGame(ready, id("Wren"), both, seededRng(1))),
    ).toBe("GAME_NOT_STARTABLE");
  });

  it("keeps lobby changes out once the game is on", () => {
    const t = readyTable();

    expect(
      errorCode(() => setReady(startAs(t, "Wren"), t.id("Ansel"), false)),
    ).toBe("ROOM_IN_PROGRESS");
  });
});

describe("moves in the game (game:action)", () => {
  it("applies a move and keeps it in the room", () => {
    const t = readyTable();
    const moved = applyRoomAction(
      startAs(t, "Wren"),
      t.id("Bram"),
      {
        type: "confirm_role",
      },
      NOW,
    );

    expect(moved.game?.phase).toEqual({
      name: "role_reveal",
      confirmedIds: [t.id("Bram")],
    });
  });

  it("passes on the engine's refusal code", () => {
    const t = readyTable();

    expect(
      errorCode(() =>
        applyRoomAction(
          startAs(t, "Wren"),
          t.id("Bram"),
          {
            type: "vote",
            vote: "approve",
          },
          NOW,
        ),
      ),
    ).toBe("NOT_ALLOWED");
  });

  it("is refused in the lobby", () => {
    const t = readyTable();

    expect(
      errorCode(() =>
        applyRoomAction(t.state, t.id("Bram"), { type: "confirm_role" }, NOW),
      ),
    ).toBe("NOT_ALLOWED");
  });
});

function playToEnd(state: RoomState, seed = 3): RoomState {
  const rng = seededRng(seed);
  let room = state;

  while (room.game && room.game.phase.name !== "game_over") {
    const { actor, action } = legalMove(room.game, rng);

    room = applyRoomAction(room, actor, action, NOW);
  }

  return room;
}

function finished() {
  const t = readyTable();
  let state = setSettings(t.state, t.id("Wren"), {
    optionalRoles: ["percival", "morgana"],
    ladyOfTheLake: false,
  });

  state = setAvatar(state, t.id("Bram"), avatarFor("someone-else"));
  const lobbyBefore = state;
  const over = playToEnd(startAs(t, "Wren", state));

  return { t, lobbyBefore, over };
}

describe("back to lobby (room:reset)", () => {
  it("keeps every seat, the host and the settings, and clears the readies and the game", () => {
    const { t, lobbyBefore, over } = finished();

    expect(over.game?.phase.name).toBe("game_over");
    const reset = resetRoom(over, t.id("Wren"));

    expect(reset.players).toEqual(
      lobbyBefore.players.map((p) => ({ ...p, ready: false })),
    );
    expect(reset.hostId).toBe(lobbyBefore.hostId);
    expect(reset.settings).toEqual(lobbyBefore.settings);
    expect(reset.code).toBe(lobbyBefore.code);
    expect(reset.game).toBeNull();
  });

  it("keeps away seats: nobody is removed, and Start waits on them", () => {
    const { t, over } = finished();
    const reset = resetRoom(over, t.id("Wren"));
    const withoutDov = new Set(
      [...t.everyone].filter((id) => id !== t.id("Dov")),
    );

    expect(reset.players).toHaveLength(5);
    expect(startBlockers(reset, withoutDov)).toContainEqual({
      kind: "disconnected",
      playerIds: [t.id("Dov")],
    });
  });

  it("lets the seats ready up and the host deal a fresh game", () => {
    const { t, over } = finished();
    let state = resetRoom(over, t.id("Wren"));

    for (const name of ["Ansel", "Bram", "Cora", "Dov"]) {
      state = setReady(state, t.id(name), true);
    }

    const again = startAs(t, "Wren", state);

    expect(again.game?.phase).toEqual({
      name: "role_reveal",
      confirmedIds: [],
    });
    expect(again.game?.quests).toEqual([]);
    expect(again.game?.settings).toEqual(over.settings);
  });

  it.each<[string, (t: Table, over: RoomState) => RoomState]>([
    ["in the lobby", (t) => t.state],
    ["during a game", (t) => startAs(t, "Wren")],
    [
      "at the assassination",
      (t, over) =>
        over.game
          ? {
              ...over,
              game: { ...over.game, phase: { name: "assassination" } },
            }
          : over,
    ],
  ])("is refused %s (NOT_ALLOWED), even for the host", (_, at) => {
    const { t, over } = finished();

    expect(errorCode(() => resetRoom(at(t, over), t.id("Wren")))).toBe(
      "NOT_ALLOWED",
    );
  });

  it("is refused for a guest at game over (NOT_HOST)", () => {
    const { t, over } = finished();

    expect(errorCode(() => resetRoom(over, t.id("Ansel")))).toBe("NOT_HOST");
  });
});

const RUNNING_PHASES = [
  "role_reveal",
  "team_building",
  "team_vote",
  "quest",
  "lady",
  "assassination",
] as const;

function roomAtPhase(name: (typeof RUNNING_PHASES)[number]) {
  const { t, state } = admitted();
  const started = startAs(
    t,
    "Wren",
    setSettings(state, t.id("Wren"), {
      optionalRoles: ["percival", "morgana"],
      ladyOfTheLake: true,
    }),
  );

  for (let seed = 1; seed < 50; seed += 1) {
    const rng = seededRng(seed);
    let room = started;

    while (room.game && room.game.phase.name !== "game_over") {
      if (room.game.phase.name === name) {
        return { t, room };
      }

      const { actor, action } = legalMove(room.game, rng);

      room = applyRoomAction(room, actor, action, NOW);
    }
  }

  throw new Error(`no game reached ${name}`);
}

function readyAll(state: RoomState): RoomState {
  return state.players
    .filter((p) => p.id !== state.hostId)
    .reduce((room, p) => setReady(room, p.id, true), state);
}

describe("ending a game early (room:end)", () => {
  it.each(RUNNING_PHASES)(
    "during %s, takes the same room back to the lobby with every seat not ready @6g-check-1",
    (name) => {
      const { t, room } = roomAtPhase(name);

      expect(room.players.some((p) => p.ready)).toBe(true);
      expect(room.screens).toHaveLength(1);
      expect(endRoomGame(room, t.id("Wren"))).toEqual({
        ...room,
        players: room.players.map((p) => ({ ...p, ready: false })),
        game: null,
        endedEarlyBy: t.id("Wren"),
      });
    },
  );

  it.each(RUNNING_PHASES)(
    "during %s, is refused for a guest (NOT_HOST) @6g-check-2",
    (name) => {
      const { t, room } = roomAtPhase(name);

      expect(errorCode(() => endRoomGame(room, t.id("Ansel")))).toBe(
        "NOT_HOST",
      );
    },
  );

  it("is refused in the lobby and at game over, even for the host (NOT_ALLOWED) @6g-check-3", () => {
    const { t, lobbyBefore, over } = finished();

    for (const room of [lobbyBefore, over]) {
      expect(errorCode(() => endRoomGame(room, t.id("Wren")))).toBe(
        "NOT_ALLOWED",
      );
    }
  });

  it.each(RUNNING_PHASES)(
    "leaves room:reset refused during %s (NOT_ALLOWED) @6g-check-3",
    (name) => {
      const { t, room } = roomAtPhase(name);

      expect(errorCode(() => resetRoom(room, t.id("Wren")))).toBe(
        "NOT_ALLOWED",
      );
    },
  );

  it("names who ended it until the next Start, and a normal back to lobby names nobody @6g-check-5", () => {
    const { t, room } = roomAtPhase("team_vote");
    const ended = endRoomGame(room, t.id("Wren"));
    const again = startAs(t, "Wren", readyAll(ended));

    expect(ended.endedEarlyBy).toBe(t.id("Wren"));
    expect(again.endedEarlyBy).toBeNull();
    expect(resetRoom(playToEnd(again), t.id("Wren")).endedEarlyBy).toBeNull();
  });

  it("still names a host who has since left, and keeps nothing else about them (issue 268) @6g-check-5", () => {
    const { t, room } = roomAtPhase("quest");
    const wren = t.id("Wren");
    const left = leaveRoom(endRoomGame(room, wren), wren, t.everyone);

    expect(left?.endedEarlyBy).toBe(wren);
    expect(left?.hostId).toBe(t.id("Ansel"));
    expect(left?.players.map((p) => p.id)).not.toContain(wren);
    expect(left?.departed).toEqual([]);
  });
});

function timedGame() {
  const t = readyTable();
  const lobbyTimed = setSettings(t.state, t.id("Wren"), {
    optionalRoles: [],
    ladyOfTheLake: false,
    turnTimer: 30,
  });
  let room = startAs(t, "Wren", lobbyTimed);

  for (const name of ["Wren", "Ansel", "Bram", "Cora", "Dov"]) {
    room = applyRoomAction(room, t.id(name), { type: "confirm_role" }, NOW);
  }

  return { t, room: { ...room, emptySince: null, hostAwaySince: null } };
}

describe("the turn timer (issue 143)", () => {
  it("saves the host's choice and keeps it when a client leaves it out", () => {
    const { state, host } = table();
    const on = setSettings(state, host.player.id, {
      optionalRoles: [],
      ladyOfTheLake: false,
      turnTimer: 60,
    });

    expect(on.settings.turnTimer).toBe(60);
    expect(
      setSettings(on, host.player.id, {
        optionalRoles: [],
        ladyOfTheLake: false,
      }),
    ).toBe(on);
    expect(
      setSettings(on, host.player.id, {
        optionalRoles: [],
        ladyOfTheLake: false,
        turnTimer: null,
      }).settings.turnTimer,
    ).toBeNull();
  });

  it("wakes the room at the turn deadline, or at once when it has passed", () => {
    const { room } = timedGame();
    const deadline = NOW + 30_000;

    expect(room.game?.settings.turnTimer).toBe(30);
    expect(nextDue(room, NOW, false)).toBe(deadline);
    expect(nextDue(room, deadline + 5, false)).toBe(deadline + 5);
  });

  it("passes the lead on only once the deadline is reached", () => {
    const { t, room } = timedGame();
    const deadline = NOW + 30_000;

    expect(expireRoomTurn(room, deadline - 1, seededRng(1))).toBe(room);

    const passed = expireRoomTurn(room, deadline, seededRng(1));

    expect(passed.game?.rejections).toBe(1);
    expect(passed.game?.timeouts).toEqual([
      {
        kind: "lead",
        questIndex: 0,
        fromId: room.game ? room.game.playerIds[room.game.leaderIndex] : "",
        toId: passed.game ? passed.game.playerIds[passed.game.leaderIndex] : "",
      },
    ]);
    expect(expireRoomTurn(t.state, deadline, seededRng(1))).toBe(t.state);
  });

  it("loads a game saved before the timer with the timer off", () => {
    const { t } = timedGame();
    let room = startAs(t, "Wren");

    for (const name of ["Wren", "Ansel", "Bram", "Cora", "Dov"]) {
      room = applyRoomAction(room, t.id(name), { type: "confirm_role" }, NOW);
    }

    const { game } = room;

    if (game?.phase.name !== "team_building") {
      throw new Error("no team building");
    }

    const { turnTimer: _t, ...oldSettings } = game.settings;
    const { deadline: _d, ...oldPhase } = game.phase;
    const { timeouts: _o, ...oldGame } = game;
    const { turnTimer: _l, ...oldLobby } = room.settings;
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- stands in for what an older deploy stored
    const old = {
      ...room,
      settings: oldLobby,
      game: { ...oldGame, settings: oldSettings, phase: oldPhase },
    } as RoomState;
    const upgraded = upgradeRoom(old, 0);

    expect(upgraded).toEqual(room);
    expect(upgradeRoom(room, 0)).toBe(room);
  });
});

function idleCapRooms() {
  const t = readyTable();
  const lobbyRoom = recordActivity(
    { ...t.state, emptySince: null, hostAwaySince: null },
    NOW,
  );
  const playing = applyRoomAction(
    startAs(t, "Wren", lobbyRoom),
    t.id("Wren"),
    { type: "confirm_role" },
    NOW,
  );
  const over = playToEnd(playing);

  return { t, lobbyRoom, playing, over };
}

describe("the idle-lobby cap (issue 152)", () => {
  const capAt = NOW + LOBBY_IDLE_TTL_MS;

  it("expires a lobby with a connected player once nobody has acted for the cap", () => {
    const { lobbyRoom, t } = idleCapRooms();
    const connected = withPresence(lobbyRoom, t.everyone, capAt - 1, false);

    expect(connected.emptySince).toBeNull();
    expect(nextDue(connected, capAt - 1, false)).toBe(capAt);
    expect(nextDue(connected, capAt, false)).toBe("expired");
  });

  it("does not apply while a game is in progress", () => {
    const { playing } = idleCapRooms();

    expect(playing.game?.phase.name).toBe("role_reveal");
    expect(nextDue(playing, capAt, false)).toBe(
      playing.createdAt + ROOM_MAX_AGE_MS,
    );
  });

  it("applies again once the game is over", () => {
    const { over } = idleCapRooms();

    expect(over.game?.phase.name).toBe("game_over");
    expect(nextDue(over, capAt, false)).toBe("expired");
  });

  it("is pushed back by activity", () => {
    const { lobbyRoom } = idleCapRooms();
    const later = NOW + 20 * 60_000;
    const active = recordActivity(lobbyRoom, later);

    expect(active.lastActivityAt).toBe(later);
    expect(nextDue(active, capAt, false)).toBe(later + LOBBY_IDLE_TTL_MS);
    expect(recordActivity(active, later)).toBe(active);
  });

  it("stamps a new room with its creation time", () => {
    const { deps } = fixedDeps(4321);

    expect(
      createRoom("BCDF", "Wren", undefined, deps).state.lastActivityAt,
    ).toBe(4321);
  });

  it("gives a room saved before the cap a fresh window from when it loads, so players still in it are not closed out", () => {
    const { lobbyRoom } = idleCapRooms();
    const { lastActivityAt: _, ...old } = lobbyRoom;
    const loadedAt = lobbyRoom.createdAt + LOBBY_IDLE_TTL_MS + 1;
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- stands in for what an older deploy stored
    const upgraded = upgradeRoom(old as RoomState, loadedAt);

    expect(upgraded.lastActivityAt).toBe(loadedAt);
    expect(nextDue(upgraded, loadedAt, false)).toBe(
      loadedAt + LOBBY_IDLE_TTL_MS,
    );
    expect(nextDue(upgraded, loadedAt + LOBBY_IDLE_TTL_MS, false)).toBe(
      "expired",
    );
  });
});

const sha = (secret: string) =>
  createHash("sha256").update(secret).digest("hex");

function screenRoom() {
  const t = readyTable();
  const { deps } = fixedDeps(NOW);
  let secrets = 0;
  const screenDeps: RoomDeps = {
    ...deps,
    newSecret: () => `screen-secret-${(secrets += 1)}`,
  };

  return { t, deps: screenDeps };
}

function admitted() {
  const { t, deps } = screenRoom();
  const asked = openScreen(t.state, undefined, [], deps);
  const state = admitScreen(
    t.state,
    t.id("Wren"),
    asked.ticket.id,
    [asked.ticket],
    NOW,
  );

  return { t, deps, asked, state };
}

describe("big screens (Phase 6)", () => {
  it("starts every room with no big screens @6-check-2", () => {
    expect(lobby(["Wren"]).state.screens).toEqual([]);
  });

  it("gives a screen with no token a waiting ticket and a fresh token, and stores nothing @6-check-2", () => {
    const { t, deps } = screenRoom();
    const before = structuredClone(t.state);
    const asked = openScreen(t.state, undefined, [], deps);

    expect(asked).toEqual({
      ticket: { id: "10", tokenHash: sha("screen-secret-1"), admitted: false },
      token: "BCDF.screen-secret-1",
      replaced: null,
    });
    expect(t.state).toEqual(before);
  });

  it("picks a screen id no waiting or admitted screen holds @6-check-2", () => {
    const { t, deps, state } = admitted();
    const waiting: ScreenTicket = {
      id: "11",
      tokenHash: "x",
      admitted: false,
    };

    expect(state.screens.map((s) => s.id)).toEqual(["10"]);
    expect(openScreen(state, undefined, [waiting], deps).ticket.id).toBe("12");
    expect(openScreen(t.state, undefined, [waiting], deps).ticket.id).toBe(
      "10",
    );
  });

  it("picks the id with the injected randomness, as two digits", () => {
    const { t, deps } = screenRoom();
    const last = { ...deps, randomInt: (max: number) => max - 1 };

    expect(openScreen(t.state, undefined, [], last).ticket.id).toBe("99");
  });

  it("resumes an admitted screen from its token while every waiting place is taken @6-check-2", () => {
    const { deps, asked, state } = admitted();
    const waiting = Array.from(
      { length: MAX_SCREEN_REQUESTS },
      (_, i): ScreenTicket => ({
        id: String(20 + i),
        tokenHash: "x",
        admitted: false,
      }),
    );

    expect(openScreen(state, asked.token, waiting, deps)).toEqual({
      ticket: { ...asked.ticket, admitted: true },
      token: asked.token,
      replaced: null,
    });
  });

  it("replaces the oldest waiting screen once every waiting place is taken @6-check-2", () => {
    const { deps, state } = admitted();
    const waiting = Array.from(
      { length: MAX_SCREEN_REQUESTS },
      (_, i): ScreenTicket => ({
        id: String(20 + i),
        tokenHash: "x",
        admitted: false,
      }),
    );
    const admittedOpen: ScreenTicket = {
      id: "10",
      tokenHash: "y",
      admitted: true,
    };

    expect(MAX_SCREEN_REQUESTS).toBe(4);

    const full = openScreen(state, undefined, [admittedOpen, ...waiting], deps);

    expect(full.ticket.admitted).toBe(false);
    expect(full.replaced).toBe("20");
    expect(waiting.map((s) => s.id)).not.toContain(full.ticket.id);
    expect(
      openScreen(state, undefined, waiting.slice(1), deps).replaced,
    ).toBeNull();
  });

  it("sends the host a waiting-screen change at once, then at most one more per gap", () => {
    const sentAt = NOW;

    expect(hostUpdate(0, null, NOW)).toEqual({ kind: "send" });
    expect(hostUpdate(sentAt, null, sentAt + HOST_UPDATE_GAP_MS)).toEqual({
      kind: "send",
    });
    expect(hostUpdate(sentAt, null, sentAt + 1)).toEqual({
      kind: "later",
      at: sentAt + HOST_UPDATE_GAP_MS,
    });
    expect(hostUpdate(sentAt, sentAt + HOST_UPDATE_GAP_MS, sentAt + 2)).toEqual(
      { kind: "queued" },
    );
  });

  it("lets the host admit a waiting screen, keeping only its token's hash @6-check-2", () => {
    const { asked, state } = admitted();

    expect(state.screens).toEqual([
      {
        id: asked.ticket.id,
        tokenHash: sha("screen-secret-1"),
        admittedAt: NOW,
      },
    ]);
    expect(JSON.stringify(state)).not.toContain("screen-secret-1");
  });

  it("admits a screen that is already admitted as a no-op @6-check-2", () => {
    const { t, asked, state } = admitted();

    expect(admitScreen(state, t.id("Wren"), asked.ticket.id, [], NOW + 1)).toBe(
      state,
    );
  });

  it("refuses admission to anyone but the host, and to an unknown screen @6-check-2", () => {
    const { t, deps } = screenRoom();
    const asked = openScreen(t.state, undefined, [], deps);
    const open = [asked.ticket];

    expect(
      errorCode(() =>
        admitScreen(t.state, t.id("Ansel"), asked.ticket.id, open, NOW),
      ),
    ).toBe("NOT_HOST");
    expect(
      errorCode(() =>
        admitScreen(t.state, "stranger", asked.ticket.id, open, NOW),
      ),
    ).toBe("NOT_IN_ROOM");
    expect(
      errorCode(() => admitScreen(t.state, t.id("Wren"), "55", open, NOW)),
    ).toBe("NOT_ALLOWED");
    expect(
      errorCode(() =>
        refuseScreen(t.state, t.id("Ansel"), asked.ticket.id, open),
      ),
    ).toBe("NOT_HOST");
    expect(
      errorCode(() => refuseScreen(t.state, t.id("Wren"), "55", open)),
    ).toBe("NOT_ALLOWED");
  });

  it("resumes an admitted screen from its token without asking again @6-check-2", () => {
    const { deps, asked, state } = admitted();

    expect(openScreen(state, asked.token, [], deps)).toEqual({
      ticket: { ...asked.ticket, admitted: true },
      token: asked.token,
      replaced: null,
    });
  });

  it("makes a screen with a wrong token wait again, under a new id @6-check-2", () => {
    const { deps, asked, state } = admitted();
    const secret = asked.token.slice(asked.token.indexOf(".") + 1);

    for (const token of ["BCDF.wrong", `GHJK.${secret}`, secret]) {
      const again = openScreen(state, token, [], deps);

      expect(again.ticket.admitted).toBe(false);
      expect(again.ticket.id).not.toBe(asked.ticket.id);
      expect(again.token).not.toBe(asked.token);
    }
  });

  it("lets the host refuse a waiting screen, storing nothing @6-check-2", () => {
    const { t, deps } = screenRoom();
    const asked = openScreen(t.state, undefined, [], deps);

    expect(
      refuseScreen(t.state, t.id("Wren"), asked.ticket.id, [asked.ticket]),
    ).toBe(t.state);
  });

  it("lets the host remove an admitted screen, so its token no longer resumes @6-check-2", () => {
    const { t, deps, asked, state } = admitted();
    const removed = refuseScreen(state, t.id("Wren"), asked.ticket.id, []);

    expect(removed.screens).toEqual([]);
    expect(openScreen(removed, asked.token, [], deps).ticket.admitted).toBe(
      false,
    );
  });

  it("makes room for a fifth record by forgetting the oldest screen that is not open @6-check-2", () => {
    const { t, deps } = screenRoom();
    let state = t.state;
    const tickets: Array<ScreenTicket> = [];

    for (let i = 0; i < MAX_SCREENS; i += 1) {
      const asked = openScreen(state, undefined, tickets, deps);

      state = admitScreen(
        state,
        t.id("Wren"),
        asked.ticket.id,
        [asked.ticket],
        NOW + i,
      );
      tickets.push({ ...asked.ticket, admitted: true });
    }

    const fifth = openScreen(state, undefined, [], deps).ticket;
    const open = [...tickets.slice(0, 1), ...tickets.slice(2), fifth];

    expect(
      admitScreen(state, t.id("Wren"), fifth.id, open, NOW + 9).screens.map(
        (s) => s.id,
      ),
    ).toEqual(
      [...tickets.slice(0, 1), ...tickets.slice(2), fifth].map((s) => s.id),
    );
    expect(
      errorCode(() =>
        admitScreen(state, t.id("Wren"), fifth.id, [...tickets, fifth], NOW),
      ),
    ).toBe("SCREENS_FULL");
  });

  it("keeps the big screens when the host goes back to the lobby @6-check-2", () => {
    const { t, state } = admitted();
    const over = playToEnd(startAs(t, "Wren", state));

    expect(resetRoom(over, t.id("Wren")).screens).toEqual(over.screens);
    expect(over.screens).toHaveLength(1);
  });

  it("loads a room saved before big screens with none @6-check-2", () => {
    const { state } = lobby(["A", "B"]);
    const { screens: _, ...old } = state;
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- stands in for what an older deploy stored
    const upgraded = upgradeRoom(old as RoomState, 0);

    expect(upgraded).toEqual({ ...state, screens: [] });
    expect(upgradeRoom(upgraded, 0)).toBe(upgraded);
  });
});

function screenTable() {
  const t = readyTable();
  const lobbyRoom = recordActivity(
    { ...t.state, emptySince: null, hostAwaySince: null },
    NOW,
  );
  const playing = startAs(t, "Wren", lobbyRoom);
  const over = recordActivity(playToEnd(playing), NOW);
  const others = new Set([...t.everyone].filter((id) => id !== t.id("Wren")));
  const maxAgeAt = t.state.createdAt + ROOM_MAX_AGE_MS;

  return { t, lobbyRoom, playing, over, others, maxAgeAt };
}

describe("a big screen holds the host's role (Phase 6)", () => {
  it("keeps the role past 60 s while a game is in progress and a big screen is attached @6-check-3", () => {
    const { t, playing, others, maxAgeAt } = screenTable();
    const held = withPresence(playing, others, NOW, true);

    expect(held).toBe(playing);
    expect(held.hostAwaySince).toBeNull();
    expect(withPresence(held, others, NOW + 5 * HOST_AWAY_MS, true)).toBe(held);
    expect(nextDue(held, NOW, true)).toBe(maxAgeAt);

    const stale = { ...playing, hostAwaySince: NOW - 2 * HOST_AWAY_MS };
    const kept = withPresence(stale, others, NOW, true);

    expect(nextDue(stale, NOW - HOST_AWAY_MS, true)).toBe(maxAgeAt);
    expect(kept.hostId).toBe(t.id("Wren"));
    expect(kept.hostAwaySince).toBeNull();
  });

  it("gives the away host a fresh 60 s from the moment the big screen detaches @6-check-3", () => {
    const { t, playing, others, maxAgeAt } = screenTable();
    const held = withPresence(playing, others, NOW, true);
    const detachedAt = NOW + 5 * HOST_AWAY_MS;
    const detached = withPresence(held, others, detachedAt, false);

    expect(detached.hostId).toBe(t.id("Wren"));
    expect(detached.hostAwaySince).toBe(detachedAt);
    expect(nextDue(detached, detachedAt, false)).toBe(
      Math.min(detachedAt + HOST_AWAY_MS, maxAgeAt),
    );
    expect(
      withPresence(detached, others, detachedAt + HOST_AWAY_MS - 1, false)
        .hostId,
    ).toBe(t.id("Wren"));
    expect(
      withPresence(detached, others, detachedAt + HOST_AWAY_MS, false).hostId,
    ).toBe(t.id("Ansel"));
  });

  it("gives the away host a fresh 60 s from the moment the game ends @6-check-3", () => {
    const { t, playing, others } = screenTable();
    const held = withPresence(playing, others, NOW, true);
    const endedAt = NOW + 5 * 60_000;
    const over = playToEnd(held);
    const ended = withPresence(over, others, endedAt, true);

    expect(over.game?.phase.name).toBe("game_over");
    expect(over.hostAwaySince).toBeNull();
    expect(ended.hostAwaySince).toBe(endedAt);
    expect(nextDue(ended, endedAt, true)).toBe(endedAt + HOST_AWAY_MS);
    expect(
      withPresence(ended, others, endedAt + HOST_AWAY_MS - 1, true).hostId,
    ).toBe(t.id("Wren"));
    expect(
      withPresence(ended, others, endedAt + HOST_AWAY_MS, true).hostId,
    ).toBe(t.id("Ansel"));
  });

  it.each(["lobby", "game over"] as const)(
    "keeps the 60 s hand-over in the %s with a big screen attached @6-check-3",
    (stage) => {
      const rooms = screenTable();
      const room = stage === "lobby" ? rooms.lobbyRoom : rooms.over;
      const { t, others } = rooms;
      const away = withPresence(room, others, NOW, true);

      expect(away.hostAwaySince).toBe(NOW);
      expect(nextDue(away, NOW, true)).toBe(NOW + HOST_AWAY_MS);
      expect(
        withPresence(away, others, NOW + HOST_AWAY_MS - 1, true).hostId,
      ).toBe(t.id("Wren"));
      expect(withPresence(away, others, NOW + HOST_AWAY_MS, true).hostId).toBe(
        t.id("Ansel"),
      );
    },
  );
});

describe("a big screen holds an empty room open (Phase 6)", () => {
  const nobody = new Set<string>();

  it("outlives the 10 minute rule with no seat connected while a game is in progress and a big screen is attached @6-check-4", () => {
    const { playing, maxAgeAt } = screenTable();
    const held = withPresence(playing, nobody, NOW, true);

    expect(held.emptySince).toBeNull();
    expect(held.hostAwaySince).toBeNull();
    expect(nextDue(held, NOW + EMPTY_ROOM_TTL_MS, true)).toBe(maxAgeAt);
    expect(withPresence(held, nobody, NOW + 2 * EMPTY_ROOM_TTL_MS, true)).toBe(
      held,
    );

    const stale = { ...playing, emptySince: NOW };

    expect(nextDue(stale, NOW + EMPTY_ROOM_TTL_MS, true)).toBe(maxAgeAt);
    expect(withPresence(stale, nobody, NOW, true).emptySince).toBeNull();
  });

  it("starts the 10 minute clock when the last big screen detaches @6-check-4", () => {
    const { playing } = screenTable();
    const held = withPresence(playing, nobody, NOW, true);
    const detachedAt = NOW + 3 * EMPTY_ROOM_TTL_MS;
    const empty = withPresence(held, nobody, detachedAt, false);

    expect(empty.emptySince).toBe(detachedAt);
    expect(nextDue(empty, detachedAt + EMPTY_ROOM_TTL_MS - 1, false)).not.toBe(
      "expired",
    );
    expect(nextDue(empty, detachedAt + EMPTY_ROOM_TTL_MS, false)).toBe(
      "expired",
    );
  });

  it("starts the 10 minute clock when the game ends with a big screen attached @6-check-4", () => {
    const { playing } = screenTable();
    const held = withPresence(playing, nobody, NOW, true);
    const endedAt = NOW + 3 * EMPTY_ROOM_TTL_MS;
    const ended = withPresence(playToEnd(held), nobody, endedAt, true);

    expect(ended.emptySince).toBe(endedAt);
    expect(nextDue(ended, endedAt + EMPTY_ROOM_TTL_MS, true)).toBe("expired");
  });

  it.each(["lobby", "game over"] as const)(
    "keeps the 10 minute rule in the %s with a big screen attached @6-check-4",
    (stage) => {
      const rooms = screenTable();
      const room = stage === "lobby" ? rooms.lobbyRoom : rooms.over;
      const empty = withPresence(room, nobody, NOW, true);

      expect(empty.emptySince).toBe(NOW);
      expect(nextDue(empty, NOW + EMPTY_ROOM_TTL_MS - 1, true)).not.toBe(
        "expired",
      );
      expect(nextDue(empty, NOW + EMPTY_ROOM_TTL_MS, true)).toBe("expired");
    },
  );

  it("keeps the idle rule and the maximum age with a big screen attached @6-check-4", () => {
    const { t, lobbyRoom, playing, over, maxAgeAt } = screenTable();
    const idleAt = NOW + LOBBY_IDLE_TTL_MS;

    for (const room of [lobbyRoom, over]) {
      const occupied = withPresence(room, t.everyone, NOW, true);

      expect(nextDue(occupied, idleAt - 1, true)).toBe(idleAt);
      expect(nextDue(occupied, idleAt, true)).toBe("expired");
    }

    const held = withPresence(playing, nobody, NOW, true);

    expect(nextDue(held, maxAgeAt - 1, true)).toBe(maxAgeAt);
    expect(nextDue(held, maxAgeAt, true)).toBe("expired");
  });
});
