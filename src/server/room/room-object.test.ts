import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  HOST_AWAY_MS,
  LOBBY_IDLE_TTL_MS,
  ROOM_MAX_AGE_MS,
} from "@/shared/constants";
import type { GameAction } from "@/shared/protocol";
import { legalMove } from "../game/random-play";
import { seededRng } from "../game/rng";
import { RoomObject } from "./room-object";
import {
  applyRoomAction,
  createRoom,
  joinRoom,
  setReady,
  startRoomGame,
  withPresence,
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
  const socket = {
    deserializeAttachment: () => ({ playerId: guestId }),
    serializeAttachment: () => {},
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

  return { room, socket, storage };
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

function gameWithScreen(): RoomState {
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
  const playing = startRoomGame(state, "p1", everyone, seededRng(1));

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
});
