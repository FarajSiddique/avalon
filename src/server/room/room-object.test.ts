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

async function wakeAndSendUnchangedReady(): Promise<{
  alarmAt: number;
  saved: unknown;
}> {
  const { legacy, guestId } = storedBeforeIssue152();
  let alarmAt = createdAt + ROOM_MAX_AGE_MS;
  let saved: unknown = legacy;
  const socket = {
    deserializeAttachment: () => ({ playerId: guestId }),
    serializeAttachment: () => {},
    send: vi.fn(),
  };
  const ctx = {
    setWebSocketAutoResponse: () => {},
    getWebSockets: () => [socket],
    storage: {
      get: async () => saved,
      put: async (_key: string, next: unknown) => {
        saved = next;
      },
      setAlarm: async (next: number) => {
        alarmAt = next;
      },
    },
  };
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion, quality/no-chained-type-assertions -- a fake with only the storage the room touches
  const room = new RoomObject(ctx as unknown as DurableObjectState, {} as Env);

  await room.webSocketMessage(
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion, quality/no-chained-type-assertions -- a fake socket with only an attachment and send
    socket as unknown as WebSocket,
    JSON.stringify({ id: 1, event: "lobby:ready", payload: { ready: false } }),
  );

  expect(socket.send).toHaveBeenCalledWith(
    JSON.stringify({ type: "ack", id: 1, result: { ok: true, data: null } }),
  );

  return { alarmAt, saved };
}

describe("a room stored before the idle-lobby cap (issue 152)", () => {
  beforeEach(() => {
    vi.stubGlobal("WebSocketRequestResponsePair", class {});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("moves its old alarm to now when it wakes already idle past the cap", async () => {
    const now = createdAt + LOBBY_IDLE_TTL_MS + 1;

    vi.useFakeTimers({ now, toFake: ["Date"] });

    const { alarmAt, saved } = await wakeAndSendUnchangedReady();

    expect(alarmAt).toBe(now);
    expect(saved).toMatchObject({ lastActivityAt: createdAt });
  });

  it("moves its old alarm to the cap when it wakes inside it", async () => {
    vi.useFakeTimers({ now: createdAt + 60_000, toFake: ["Date"] });

    const { alarmAt } = await wakeAndSendUnchangedReady();

    expect(alarmAt).toBe(createdAt + LOBBY_IDLE_TTL_MS);
  });
});
