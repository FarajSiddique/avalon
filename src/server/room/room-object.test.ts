import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  HOST_AWAY_MS,
  LOBBY_IDLE_TTL_MS,
  MESSAGE_BURST,
  ROOM_MAX_AGE_MS,
  type TurnTimer,
} from "@/shared/constants";
import type { GameAction, ServerMessage } from "@/shared/protocol";
import type { PlayerId, RoomView } from "@/shared/views";
import { legalMove } from "../game/random-play";
import { seededRng } from "../game/rng";
import { RoomObject } from "./room-object";
import {
  applyRoomAction,
  createRoom,
  joinRoom,
  setReady,
  setSettings,
  startRoomGame,
  withPresence,
  type RoomDeps,
  type RoomState,
} from "./state";

vi.mock("cloudflare:workers", () => ({
  DurableObject: class {
    constructor(
      public ctx: unknown,
      public env: unknown,
    ) {}
  },
}));

const createdAt = 1000;

function storedBeforeIssue152() {
  const fixed = (id: string) => ({
    now: () => createdAt,
    newId: () => id,
    newSecret: () => `${id}-secret`,
    randomInt: () => 0,
  });
  const created = createRoom("BCDF", "Wren", undefined, fixed("host")).state;
  const joined = joinRoom(created, "Gawain", undefined, fixed("guest"));
  const occupied = withPresence(
    joined.state,
    new Set([created.hostId, joined.player.id]),
    createdAt,
    false,
  );
  const legacy: Partial<RoomState> = { ...occupied };

  delete legacy.lastActivityAt;

  return { legacy, guestId: joined.player.id };
}

function wakeStoredRoom() {
  const { legacy, guestId } = storedBeforeIssue152();
  const storage = {
    alarmAt: createdAt + ROOM_MAX_AGE_MS,
    saved: legacy as unknown,
  };

  interface Attached {
    value: unknown;
  }
  const attached: Attached = { value: { playerId: guestId } };
  const socket = {
    deserializeAttachment: () => attached.value,
    serializeAttachment: (next: unknown) => {
      attached.value = next;
    },
    send: vi.fn(),
    close: vi.fn(),
  };
  const ctx = {
    setWebSocketAutoResponse: () => {},
    getWebSockets: () => [socket],
    storage: {
      get: async () => storage.saved,
      put: async (_key: string, next: unknown) => {
        storage.saved = next;
      },
      setAlarm: async (next: number) => {
        storage.alarmAt = next;
      },
      deleteAll: async () => {
        storage.saved = null;
      },
    },
  };
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion, quality/no-chained-type-assertions -- a fake with only the storage the room touches
  const room = new RoomObject(ctx as unknown as DurableObjectState, {} as Env);

  return { room, socket, storage, attached };
}

function tokensLeft(attachment: unknown): number | null {
  return typeof attachment === "object" &&
    attachment !== null &&
    "tokens" in attachment &&
    typeof attachment.tokens === "number"
    ? attachment.tokens
    : null;
}

describe("a room stored before the idle-lobby cap (issue 152)", () => {
  const wokenAt = createdAt + 2 * LOBBY_IDLE_TTL_MS;

  beforeEach(() => {
    vi.stubGlobal("WebSocketRequestResponsePair", class {});
    vi.useFakeTimers({ now: wokenAt, toFake: ["Date"] });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("moves its old 12-hour alarm to 30 minutes after it wakes, however old the room is", async () => {
    const { room, socket, storage } = wakeStoredRoom();

    await room.webSocketMessage(
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion, quality/no-chained-type-assertions -- a fake socket with only an attachment and send
      socket as unknown as WebSocket,
      JSON.stringify({
        id: 1,
        event: "lobby:ready",
        payload: { ready: false },
      }),
    );

    expect(socket.send).toHaveBeenCalledWith(
      JSON.stringify({ type: "ack", id: 1, result: { ok: true, data: null } }),
    );
    expect(storage.alarmAt).toBe(wokenAt + LOBBY_IDLE_TTL_MS);
    expect(storage.saved).toMatchObject({ lastActivityAt: wokenAt });
  });

  it("keeps the room for its players when an alarm wakes it before anyone sends a request", async () => {
    const { room, socket, storage } = wakeStoredRoom();

    await room.alarm();

    expect(socket.close).not.toHaveBeenCalled();
    expect(storage.saved).toMatchObject({ lastActivityAt: wokenAt });
    expect(storage.alarmAt).toBeGreaterThan(wokenAt);
  });
});

const heldAt = 5_000_000;
const SCREEN_SECRET = "screen-secret";

interface FakeAttachment {
  playerId: string | null;
  screen?: { id: string; tokenHash: string; admitted: boolean } | null;
}

interface FakeSocket {
  attachment: FakeAttachment;
  deserializeAttachment: () => FakeAttachment;
  serializeAttachment: (next: FakeAttachment) => void;
  send: ReturnType<typeof vi.fn>;
  close: ReturnType<typeof vi.fn>;
}

function asSocket(socket: FakeSocket): WebSocket {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion, quality/no-chained-type-assertions -- the room reads only what the fake socket has
  return socket as unknown as WebSocket;
}

function fakeSocket(attachment: FakeAttachment): FakeSocket {
  const socket: FakeSocket = {
    attachment,
    deserializeAttachment: () => socket.attachment,
    serializeAttachment: (next) => {
      socket.attachment = next;
    },
    send: vi.fn(),
    close: vi.fn(),
  };

  return socket;
}

function gameWithScreen(turnTimer: TurnTimer = null): RoomState {
  let n = 0;
  const deps = {
    now: () => heldAt,
    newId: () => `p${(n += 1)}`,
    newSecret: () => `secret-${n}`,
    randomInt: () => 0,
  };
  let state = createRoom("BCDF", "Wren", undefined, deps).state;

  for (const name of ["Ansel", "Bram", "Cora", "Dov"]) {
    const joined = joinRoom(state, name, undefined, deps);

    state = setReady(joined.state, joined.player.id, true);
  }

  const everyone = new Set(state.players.map((p) => p.id));
  const timed = setSettings(state, "p1", {
    optionalRoles: [],
    ladyOfTheLake: false,
    turnTimer,
  });
  const playing = startRoomGame(timed, "p1", everyone, seededRng(1));

  return {
    ...playing,
    emptySince: null,
    hostAwaySince: null,
    screens: [
      {
        id: "42",
        tokenHash: createHash("sha256").update(SCREEN_SECRET).digest("hex"),
        admittedAt: heldAt,
      },
    ],
  };
}

interface LastMove {
  room: RoomState;
  actor: string;
  action: GameAction;
}

function lastMoveOf(playing: RoomState, seed: number): LastMove {
  const rng = seededRng(seed);
  let room = playing;

  for (;;) {
    if (!room.game) {
      throw new Error("no game");
    }

    const { actor, action } = legalMove(room.game, rng);
    const next = applyRoomAction(room, actor, action, heldAt);

    if (next.game?.phase.name === "game_over") {
      return { room, actor, action };
    }

    room = next;
  }
}

function lastMoveByAGuest(playing: RoomState): LastMove {
  for (let seed = 1; seed < 50; seed += 1) {
    const move = lastMoveOf(playing, seed);

    if (move.actor !== playing.hostId) {
      return move;
    }
  }

  throw new Error("every game ended on the host's move");
}

interface FakeStorage {
  alarmAt: number;
  saved: RoomState | null;
}

function heldRoom(stored: RoomState, screenAdmitted: boolean) {
  const storage: FakeStorage = { alarmAt: 0, saved: stored };
  const seats = stored.players
    .filter((p) => p.id !== stored.hostId)
    .map((p) => fakeSocket({ playerId: p.id }));
  const screen = fakeSocket({
    playerId: null,
    screen: {
      id: "42",
      tokenHash: stored.screens[0]?.tokenHash ?? "",
      admitted: screenAdmitted,
    },
  });
  const sockets = [...seats, screen];
  const ctx = {
    setWebSocketAutoResponse: () => {},
    getWebSockets: () => sockets.filter((s) => s.close.mock.calls.length === 0),
    storage: {
      get: async () => storage.saved,
      put: async (_key: string, next: RoomState) => {
        storage.saved = next;
      },
      setAlarm: async (next: number) => {
        storage.alarmAt = next;
      },
      deleteAll: async () => {
        storage.saved = null;
      },
    },
  };
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion, quality/no-chained-type-assertions -- a fake with only the storage and sockets the room touches
  const room = new RoomObject(ctx as unknown as DurableObjectState, {} as Env);

  const saved = (): RoomState => {
    if (!storage.saved) {
      throw new Error("the room was deleted");
    }

    return storage.saved;
  };

  return { room, storage, seats, screen, sockets, saved };
}

describe("a big screen and the room's clocks (Phase 6)", () => {
  beforeEach(() => {
    vi.stubGlobal("WebSocketRequestResponsePair", class {});
    vi.useFakeTimers({ now: heldAt, toFake: ["Date"] });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("gives the away host a fresh 60 s when the big screen's socket closes mid-game, and not before @6-check-3", async () => {
    const stored = gameWithScreen();
    const { room, storage, screen, saved } = heldRoom(stored, true);

    vi.setSystemTime(heldAt + 5 * HOST_AWAY_MS);
    await room.alarm();

    expect(saved().hostId).toBe(stored.hostId);
    expect(saved().hostAwaySince).toBeNull();

    const closedAt = heldAt + 6 * HOST_AWAY_MS;

    vi.setSystemTime(closedAt);
    await room.webSocketClose(asSocket(screen));

    expect(saved().hostAwaySince).toBe(closedAt);
    expect(storage.alarmAt).toBe(closedAt + HOST_AWAY_MS);

    vi.setSystemTime(closedAt + HOST_AWAY_MS);
    await room.alarm();

    expect(saved().hostId).not.toBe(stored.hostId);
  });

  it("stops the clocks a restart started once the big screen resumes with its token", async () => {
    const restartedAt = heldAt - 10_000;
    const stored = {
      ...gameWithScreen(),
      hostAwaySince: restartedAt,
      emptySince: null,
    };
    const { room, storage, sockets, saved } = heldRoom(stored, false);
    const resumed = fakeSocket({ playerId: null, screen: null });

    sockets.pop();
    sockets.push(resumed);
    await room.webSocketMessage(
      asSocket(resumed),
      JSON.stringify({
        id: 1,
        event: "room:watch",
        payload: { token: `BCDF.${SCREEN_SECRET}` },
      }),
    );

    expect(resumed.send).toHaveBeenCalledWith(
      expect.stringContaining('"admitted":true'),
    );
    expect(saved().hostAwaySince).toBeNull();
    expect(storage.alarmAt).toBe(stored.createdAt + ROOM_MAX_AGE_MS);
    expect(saved().lastActivityAt).toBe(stored.lastActivityAt);
  });

  it("gives the away host a fresh 60 s when a move ends the game in front of a big screen @6-check-3", async () => {
    const {
      room: lastMove,
      actor,
      action,
    } = lastMoveByAGuest(gameWithScreen());
    const { room, storage, seats, saved } = heldRoom(lastMove, true);
    const actorSocket = seats.find((s) => s.attachment.playerId === actor);
    const endedAt = heldAt + 3 * HOST_AWAY_MS;

    if (!actorSocket) {
      throw new Error("the last mover has no socket");
    }

    vi.setSystemTime(endedAt);
    await room.webSocketMessage(
      asSocket(actorSocket),
      JSON.stringify({ id: 1, event: "game:action", payload: action }),
    );

    expect(saved().game?.phase.name).toBe("game_over");
    expect(saved().hostAwaySince).toBe(endedAt);
    expect(storage.alarmAt).toBe(endedAt + HOST_AWAY_MS);
  });

  it.each([
    ["with a big screen attached", true],
    ["with no big screen", false],
  ])(
    "at game over %s, moves the role off an away host after 60 s, and the new host resets (issue 268)",
    async (_, screenAdmitted) => {
      const last = lastMoveByAGuest(gameWithScreen());
      const over = applyRoomAction(last.room, last.actor, last.action, heldAt);
      const { room, storage, seats, saved } = heldRoom(over, screenAdmitted);

      await room.alarm();
      expect(saved().hostAwaySince).toBe(heldAt);
      expect(storage.alarmAt).toBe(heldAt + HOST_AWAY_MS);

      vi.setSystemTime(heldAt + HOST_AWAY_MS - 1);
      await room.alarm();
      expect(saved().hostId).toBe(over.hostId);

      vi.setSystemTime(heldAt + HOST_AWAY_MS);
      await room.alarm();
      const { hostId } = saved();
      const newHost = seats.find((s) => s.attachment.playerId === hostId);

      if (!newHost) {
        throw new Error("the role did not reach a connected seat");
      }

      await room.webSocketMessage(
        asSocket(newHost),
        JSON.stringify({ id: 1, event: "room:reset", payload: null }),
      );

      expect(saved().game).toBeNull();
      expect(saved().hostId).toBe(hostId);
    },
  );
});

interface HeldRoom {
  room: RoomObject;
  sockets: Array<FakeSocket>;
}

function connectSeat({ sockets }: HeldRoom, playerId: PlayerId): FakeSocket {
  const socket = fakeSocket({ playerId });

  sockets.push(socket);

  return socket;
}

function sentTo(socket: FakeSocket): Array<string> {
  return socket.send.mock.calls.map(([frame]) => String(frame));
}

async function askEnd(
  { room }: HeldRoom,
  socket: FakeSocket,
): Promise<string | undefined> {
  await room.webSocketMessage(
    asSocket(socket),
    JSON.stringify({ id: 9, event: "room:end", payload: null }),
  );

  return sentTo(socket).findLast((frame) => frame.includes('"type":"ack"'));
}

function midGame(name: "team_vote" | "quest" | "assassination"): RoomState {
  for (let seed = 1; seed < 50; seed += 1) {
    const rng = seededRng(seed);
    let room = gameWithScreen();

    while (room.game && room.game.phase.name !== "game_over") {
      const { phase } = room.game;
      const begun =
        (phase.name === "team_vote" && Object.keys(phase.votes).length > 0) ||
        (phase.name === "quest" && Object.keys(phase.cards).length > 0) ||
        phase.name === "assassination";

      if (phase.name === name && begun) {
        return room;
      }

      const { actor, action } = legalMove(room.game, rng);

      room = applyRoomAction(room, actor, action, heldAt);
    }
  }

  throw new Error(`no game reached ${name}`);
}

const ENDED = JSON.stringify({
  type: "ack",
  id: 9,
  result: { ok: true, data: null },
});
const SECRET_WORDS =
  /merlin|percival|servant|assassin|minion|mordred|morgana|oberon|"good"|"evil"|approve|reject|success|"fail"|"votes?"|"cards?"|"role"|"knowledge"|"proposals"|"quests"/;

describe("ending a game early (room:end)", () => {
  beforeEach(() => {
    vi.stubGlobal("WebSocketRequestResponsePair", class {});
    vi.useFakeTimers({ now: heldAt, toFake: ["Date"] });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("is refused for a guest and a big screen, and the game carries on unchanged @6g-check-2", async () => {
    const stored = midGame("team_vote");
    const held = heldRoom(stored, true);
    const [guest] = held.seats;

    if (!guest) {
      throw new Error("no guest socket");
    }

    connectSeat(held, stored.hostId);

    expect(await askEnd(held, guest)).toContain('"code":"NOT_HOST"');
    expect(await askEnd(held, held.screen)).toContain('"code":"NOT_ALLOWED"');
    expect(held.saved()).toEqual(stored);
  });

  it("is refused in the lobby and at game over, and changes nothing @6g-check-3", async () => {
    const last = lastMoveByAGuest(gameWithScreen());
    const over = applyRoomAction(last.room, last.actor, last.action, heldAt);

    for (const stored of [{ ...over, game: null }, over]) {
      const held = heldRoom(stored, true);
      const host = connectSeat(held, stored.hostId);

      expect(await askEnd(held, host)).toContain('"code":"NOT_ALLOWED"');
      expect(held.saved()).toEqual(stored);
    }
  });

  it.each(["team_vote", "quest", "assassination"] as const)(
    "during %s, sends every seat and big screen the lobby with no role, vote or card in it @6g-check-4",
    async (name) => {
      const stored = midGame(name);
      const held = heldRoom(stored, true);
      const host = connectSeat(held, stored.hostId);

      expect(JSON.stringify(stored.game)).toMatch(SECRET_WORDS);
      expect(await askEnd(held, host)).toBe(ENDED);
      expect(held.sockets).toHaveLength(6);

      for (const socket of held.sockets) {
        const frames = sentTo(socket);

        expect(frames.join("\n")).toContain(
          `"endedEarlyBy":"${stored.hostId}"`,
        );
        expect(frames.join("\n")).not.toMatch(SECRET_WORDS);
      }
    },
  );

  it("drops a running turn deadline, and counts the idle lobby from the early end @6g-check-6", async () => {
    let stored = gameWithScreen(30);

    for (const { id } of stored.players) {
      stored = applyRoomAction(stored, id, { type: "confirm_role" }, heldAt);
    }

    const held = heldRoom(stored, true);
    const host = connectSeat(held, stored.hostId);
    const turnEndsAt = heldAt + 30_000;

    await held.room.alarm();
    expect(held.storage.alarmAt).toBe(turnEndsAt);

    const endedAt = heldAt + 10_000;

    vi.setSystemTime(endedAt);
    expect(await askEnd(held, host)).toBe(ENDED);
    const ended = held.saved();

    expect(ended.game).toBeNull();
    expect(held.storage.alarmAt).toBe(endedAt + LOBBY_IDLE_TTL_MS);

    vi.setSystemTime(turnEndsAt);
    await held.room.alarm();
    expect(held.saved()).toEqual(ended);

    vi.setSystemTime(endedAt + LOBBY_IDLE_TTL_MS - 1);
    await held.room.alarm();
    expect(held.storage.saved).toEqual(ended);

    vi.setSystemTime(endedAt + LOBBY_IDLE_TTL_MS);
    await held.room.alarm();
    expect(held.storage.saved).toBeNull();
  });

  it("with no big screen, moves to the host who replaced one away for 60 s, and refuses the old host @6g-check-8", async () => {
    const stored = midGame("quest");
    const held = heldRoom(stored, false);

    await held.room.alarm();
    expect(held.storage.alarmAt).toBe(heldAt + HOST_AWAY_MS);

    vi.setSystemTime(heldAt + HOST_AWAY_MS);
    await held.room.alarm();
    const { hostId } = held.saved();
    const newHost = held.seats.find((s) => s.attachment.playerId === hostId);

    if (!newHost) {
      throw new Error("the role did not reach a connected seat");
    }

    const oldHost = connectSeat(held, stored.hostId);

    expect(await askEnd(held, oldHost)).toContain('"code":"NOT_HOST"');
    expect(held.saved().game).toEqual(stored.game);
    expect(await askEnd(held, newHost)).toBe(ENDED);
    expect(held.saved()).toMatchObject({
      game: null,
      hostId,
      endedEarlyBy: hostId,
    });
  });
});

describe("the message budget of a room socket", () => {
  const sentAt = createdAt + 5000;

  beforeEach(() => {
    vi.stubGlobal("WebSocketRequestResponsePair", class {});
    vi.useFakeTimers({ now: sentAt, toFake: ["Date"] });
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("charges one token for every unreadable frame, so the next request is refused", async () => {
    const { room, socket, attached } = wakeStoredRoom();

    // oxlint-disable-next-line typescript/no-unsafe-type-assertion, quality/no-chained-type-assertions -- a fake socket with only an attachment and send
    const live = socket as unknown as WebSocket;
    const left: Array<number | null> = [];

    for (let frame = 0; frame < MESSAGE_BURST; frame += 1) {
      await room.webSocketMessage(live, "not json");
      left.push(tokensLeft(attached.value));
    }

    expect(left).toEqual(
      Array.from(
        { length: MESSAGE_BURST },
        (_, frame) => MESSAGE_BURST - frame - 1,
      ),
    );
    expect(socket.send).not.toHaveBeenCalled();

    await room.webSocketMessage(
      live,
      JSON.stringify({ id: 7, event: "lobby:ready", payload: { ready: true } }),
    );

    expect(socket.send).toHaveBeenCalledTimes(1);
    expect(socket.send.mock.calls[0]?.[0]).toContain('"code":"RATE_LIMITED"');
  });
});

const SEATS = ["Wren", "Ansel", "Bram", "Cato", "Dov"] as const;

function finishedRoom(at: number): RoomState {
  let next = 0;
  const deps: RoomDeps = {
    now: () => at,
    newId: () => SEATS[next++] ?? "extra",
    newSecret: () => `${SEATS[next] ?? "extra"}-secret`,
    randomInt: () => 0,
  };
  let state = createRoom("BCDF", "Wren", undefined, deps).state;

  for (const name of SEATS.slice(1)) {
    state = setReady(joinRoom(state, name, undefined, deps).state, name, true);
  }

  const rng = seededRng(3);

  state = startRoomGame(state, "Wren", new Set(SEATS), rng);

  while (state.game && state.game.phase.name !== "game_over") {
    const { actor, action } = legalMove(state.game, rng);

    state = applyRoomAction(state, actor, action, at);
  }

  return state;
}

function playerSocket(playerId: PlayerId) {
  return {
    playerId,
    deserializeAttachment: () => ({ playerId }),
    serializeAttachment: () => {},
    send: vi.fn<(message: string) => void>(),
    close: vi.fn(),
  };
}

function lastView(socket: ReturnType<typeof playerSocket>): RoomView | null {
  const states = socket.send.mock.calls
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the room only ever sends ServerMessage JSON
    .map(([raw]) => JSON.parse(raw) as ServerMessage)
    .flatMap((message) =>
      message.type === "state" && message.view.stage !== "watch"
        ? [message.view]
        : [],
    );

  return states.at(-1) ?? null;
}

function finishedRoomWithHostAway(awayAt: number) {
  const over = finishedRoom(awayAt);
  const host = playerSocket("Wren");
  const present = ["Bram", "Cato", "Dov"].map(playerSocket);
  const everyone = [host, ...present];

  host.close.mockImplementation(() => {
    everyone.splice(everyone.indexOf(host), 1);
  });

  const storage = {
    alarmAt: 0,
    saved: withPresence(
      over,
      new Set(everyone.map((s) => s.playerId)),
      awayAt,
      false,
    ) as unknown,
  };
  const ctx = {
    setWebSocketAutoResponse: () => {},
    getWebSockets: () => everyone,
    storage: {
      get: async () => storage.saved,
      put: async (_key: string, value: unknown) => {
        storage.saved = value;
      },
      setAlarm: async (at: number) => {
        storage.alarmAt = at;
      },
      deleteAll: async () => {
        storage.saved = null;
      },
    },
  };
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion, quality/no-chained-type-assertions -- a fake with only the storage and sockets the room touches
  const room = new RoomObject(ctx as unknown as DurableObjectState, {} as Env);

  return { over, room, host, present, storage };
}

describe("a finished game whose host goes away", () => {
  const awayAt = 5000;

  beforeEach(() => {
    vi.stubGlobal("WebSocketRequestResponsePair", class {});
    vi.useFakeTimers({ now: awayAt, toFake: ["Date"] });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("hands the host to the next connected guest when the alarm fires, and that guest can go back to the lobby", async () => {
    const { over, room, host, present, storage } =
      finishedRoomWithHostAway(awayAt);

    expect(over.game?.phase.name).toBe("game_over");
    expect(storage.saved).toMatchObject({ hostAwaySince: null });

    // oxlint-disable-next-line typescript/no-unsafe-type-assertion, quality/no-chained-type-assertions -- a fake socket with only an attachment and send
    await room.webSocketClose(host as unknown as WebSocket);

    expect(storage.saved).toMatchObject({
      hostId: "Wren",
      hostAwaySince: awayAt,
    });
    expect(storage.alarmAt).toBe(awayAt + HOST_AWAY_MS);

    vi.setSystemTime(awayAt + HOST_AWAY_MS - 1);
    await room.alarm();

    expect(storage.saved).toMatchObject({ hostId: "Wren" });
    expect(storage.alarmAt).toBe(awayAt + HOST_AWAY_MS);

    vi.setSystemTime(awayAt + HOST_AWAY_MS);
    await room.alarm();

    expect(storage.saved).toMatchObject({ hostId: "Bram" });

    for (const socket of present) {
      const view = lastView(socket);

      expect(view?.stage).toBe("game");
      expect(view?.players.filter((p) => p.isHost).map((p) => p.id)).toEqual([
        "Bram",
      ]);
      expect(view?.players.every((p) => p.ready)).toBe(true);
      expect(view?.you).toMatchObject({
        id: socket.playerId,
        isHost: socket.playerId === "Bram",
      });
    }

    const [bram] = present;

    await room.webSocketMessage(
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion, quality/no-chained-type-assertions -- a fake socket with only an attachment and send
      bram as unknown as WebSocket,
      JSON.stringify({ id: 1, event: "room:reset", payload: null }),
    );

    expect(bram?.send).toHaveBeenCalledWith(
      JSON.stringify({ type: "ack", id: 1, result: { ok: true, data: null } }),
    );
    expect(storage.saved).toMatchObject({ hostId: "Bram", game: null });
    expect(present.map((socket) => lastView(socket)?.stage)).toEqual([
      "lobby",
      "lobby",
      "lobby",
    ]);
  });
});
