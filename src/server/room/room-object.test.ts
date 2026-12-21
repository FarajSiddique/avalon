import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  HOST_AWAY_MS,
  LOBBY_IDLE_TTL_MS,
  MESSAGE_BURST,
  ROOM_MAX_AGE_MS,
} from "@/shared/constants";
import type { ServerMessage } from "@/shared/protocol";
import type { PlayerId, RoomView } from "@/shared/views";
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
  });
  const created = createRoom("BCDF", "Wren", undefined, fixed("host")).state;
  const joined = joinRoom(created, "Gawain", undefined, fixed("guest"));
  const occupied = withPresence(
    joined.state,
    new Set([created.hostId, joined.player.id]),
    createdAt,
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

function fakeSocket(playerId: PlayerId) {
  return {
    playerId,
    deserializeAttachment: () => ({ playerId }),
    serializeAttachment: () => {},
    send: vi.fn<(message: string) => void>(),
    close: vi.fn(),
  };
}

function lastView(socket: ReturnType<typeof fakeSocket>): RoomView | null {
  const states = socket.send.mock.calls
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the room only ever sends ServerMessage JSON
    .map(([raw]) => JSON.parse(raw) as ServerMessage)
    .flatMap((message) => (message.type === "state" ? [message.view] : []));

  return states.at(-1) ?? null;
}

function finishedRoomWithHostAway(awayAt: number) {
  const over = finishedRoom(awayAt);
  const host = fakeSocket("Wren");
  const present = ["Bram", "Cato", "Dov"].map(fakeSocket);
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
