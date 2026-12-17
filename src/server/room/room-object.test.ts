import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LOBBY_IDLE_TTL_MS, ROOM_MAX_AGE_MS } from "@/shared/constants";
import { RoomObject } from "./room-object";
import { createRoom, joinRoom, withPresence, type RoomState } from "./state";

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
