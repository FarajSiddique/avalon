import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  lobbyAfter,
  PLAYER_IDS,
  tableViews,
} from "@/components/table/table-fixtures";
import { DEFAULT_AVATAR } from "@/shared/avatar";
import {
  CLOSE_ROOM_GONE,
  PING,
  PONG,
  type ClientMessage,
  type ServerMessage,
} from "@/shared/protocol";
import type { LobbyView, RoomView } from "@/shared/views";
import { UNTIL_DROP_DEADLINE_MS } from "./connection";
import { RoomClient } from "./room-client";
import { seatKey } from "./session";

vi.mock("./sound", () => ({ play: () => {} }));
vi.mock("./use-avatar", () => ({ loadSavedAvatar: () => null }));

type Listener = (event: { data?: string; code?: number }) => void;

class FakeSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;
  static readonly made: Array<FakeSocket> = [];

  readyState = FakeSocket.CONNECTING;
  answersPings = true;
  readonly sent: Array<ClientMessage> = [];
  private readonly listeners = new Map<string, Array<Listener>>();

  constructor(readonly url: string) {
    FakeSocket.made.push(this);
  }

  addEventListener(type: string, listener: Listener): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }

  send(data: string): void {
    if (data === PING) {
      if (this.answersPings) {
        this.listeners
          .get("message")
          ?.forEach((listener) => listener({ data: PONG }));
      }

      return;
    }

    const message: unknown = JSON.parse(data);

    if (typeof message === "object" && message !== null && "event" in message) {
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the client under test wrote this frame
      this.sent.push(message as ClientMessage);
    }
  }

  close(): void {
    this.readyState = FakeSocket.CLOSING;
  }

  open(): void {
    this.readyState = FakeSocket.OPEN;
    this.listeners.get("open")?.forEach((listener) => listener({}));
  }

  drop(code?: number): void {
    this.readyState = FakeSocket.CLOSED;
    this.listeners.get("close")?.forEach((listener) => listener({ code }));
  }

  deliver(message: ServerMessage): void {
    const data = JSON.stringify(message);

    this.listeners.get("message")?.forEach((listener) => listener({ data }));
  }

  joins(): Array<ClientMessage> {
    return this.sent.filter((message) => message.event === "room:join");
  }
}

function fakeBrowser(): Map<string, string> {
  const storage = new Map<string, string>();

  vi.stubGlobal("WebSocket", FakeSocket);
  vi.stubGlobal("document", {
    hidden: false,
    addEventListener: () => {},
    removeEventListener: () => {},
  });
  vi.stubGlobal("window", {
    location: { protocol: "http:", host: "localhost" },
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => true,
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    },
  });

  return storage;
}

const code = "ABCD";

function lobby(names: ReadonlyArray<string>): LobbyView {
  return {
    stage: "lobby",
    code,
    bigScreen: false,
    players: names.map((name, index) => ({
      id: name,
      name,
      isHost: index === 0,
      connected: true,
      ready: false,
      avatar: DEFAULT_AVATAR,
    })),
    settings: { optionalRoles: [], ladyOfTheLake: false, turnTimer: null },
    you: {
      id: names.at(-1) ?? "",
      isHost: names.length === 1,
      screenRequests: [],
    },
    startBlockers: [{ kind: "too_few_players", needed: 5 }],
    endedEarlyBy: null,
  };
}

function lastSocket(): FakeSocket {
  const socket = FakeSocket.made.at(-1);

  if (!socket) {
    throw new Error("no socket was opened");
  }

  return socket;
}

function joinId(socket: FakeSocket, index = 0): number {
  const join = socket.joins()[index];

  if (!join) {
    throw new Error("no join was sent");
  }

  return join.id;
}

async function settle(): Promise<void> {
  await vi.advanceTimersByTimeAsync(0);
}

describe("RoomClient joining a room", () => {
  let storage: Map<string, string>;
  let client: RoomClient;
  let unsubscribe: () => void;

  beforeEach(() => {
    vi.useFakeTimers();
    FakeSocket.made.length = 0;
    storage = fakeBrowser();
    client = new RoomClient(code);
    unsubscribe = client.subscribe(() => {});
    lastSocket().open();
  });

  afterEach(async () => {
    unsubscribe();
    await settle();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("shows the seat only once the token from the join's answer is saved", async () => {
    const socket = lastSocket();
    const tokenWhenSeated: Array<string | undefined> = [];
    const stopWatching = client.subscribe(() => {
      if (client.getSnapshot().status === "seated") {
        tokenWhenSeated.push(storage.get(seatKey(code)));
      }
    });

    client.join("Ansel");
    socket.deliver({ type: "state", view: lobby(["Wren", "Ansel"]) });
    await settle();

    expect(client.getSnapshot().status).toBe("needs_name");
    expect(storage.get(seatKey(code))).toBeUndefined();

    socket.deliver({
      type: "ack",
      id: joinId(socket),
      result: { ok: true, data: { code, token: "seat-token" } },
    });
    await settle();

    stopWatching();

    expect(tokenWhenSeated[0]).toBe("seat-token");
    expect(client.getSnapshot().status).toBe("seated");
    expect(client.getSnapshot().view?.players.map((p) => p.name)).toEqual([
      "Wren",
      "Ansel",
    ]);
  });

  it("keeps waiting past the request timeout and takes a late seat", async () => {
    const socket = lastSocket();

    client.join("Ansel");
    socket.deliver({ type: "state", view: lobby(["Wren", "Ansel"]) });
    await vi.advanceTimersByTimeAsync(9000);
    socket.deliver({ type: "state", view: lobby(["Wren", "Ansel"]) });
    await settle();

    expect(client.getSnapshot().status).toBe("needs_name");
    expect(client.getSnapshot().joining).toBe(true);

    socket.deliver({
      type: "ack",
      id: joinId(socket),
      result: { ok: true, data: { code, token: "late-token" } },
    });
    await settle();

    expect(storage.get(seatKey(code))).toBe("late-token");
    expect(client.getSnapshot().status).toBe("seated");
    expect(client.getSnapshot().joining).toBe(false);
  });

  it("sends one join at a time, so a refusal cannot release another join's seat", async () => {
    const socket = lastSocket();

    client.join("Wren");
    client.join("Ansel");

    expect(socket.joins()).toHaveLength(1);
    expect(client.getSnapshot().joining).toBe(true);

    socket.deliver({
      type: "ack",
      id: joinId(socket),
      result: {
        ok: false,
        error: { code: "NAME_TAKEN", message: "That name is taken." },
      },
    });
    await settle();

    expect(client.getSnapshot().joining).toBe(false);
    expect(client.getSnapshot().error?.code).toBe("NAME_TAKEN");

    client.join("Ansel");
    socket.deliver({ type: "state", view: lobby(["Wren", "Ansel"]) });
    await settle();

    expect(socket.joins()).toHaveLength(2);
    expect(client.getSnapshot().status).toBe("needs_name");
    expect(storage.get(seatKey(code))).toBeUndefined();
  });

  it("gives up the join when its socket drops before the answer", async () => {
    const socket = lastSocket();

    client.join("Ansel");
    socket.deliver({ type: "state", view: lobby(["Wren", "Ansel"]) });
    socket.drop();
    await settle();

    expect(client.getSnapshot().joining).toBe(false);
    expect(client.getSnapshot().status).toBe("needs_name");
    expect(client.getSnapshot().error?.code).toBe("OFFLINE");
    expect(storage.get(seatKey(code))).toBeUndefined();
  });

  it("abandons a join whose answer never comes on a live socket, then reconnects", async () => {
    const socket = lastSocket();

    client.join("Ansel");
    socket.deliver({
      type: "ack",
      id: 999,
      result: {
        ok: false,
        error: { code: "NOT_ALLOWED", message: "Not now." },
      },
    });
    await vi.advanceTimersByTimeAsync(UNTIL_DROP_DEADLINE_MS - 1000);

    expect(client.getSnapshot().joining).toBe(true);
    expect(socket.readyState).toBe(FakeSocket.OPEN);

    await vi.advanceTimersByTimeAsync(1000);

    expect(client.getSnapshot().joining).toBe(false);
    expect(client.getSnapshot().status).toBe("needs_name");
    expect(client.getSnapshot().error?.code).toBe("OFFLINE");
    expect(socket.readyState).toBe(FakeSocket.CLOSING);

    await vi.advanceTimersByTimeAsync(1000);
    const next = lastSocket();

    expect(next).not.toBe(socket);

    next.open();
    client.join("Ansel");

    expect(next.joins()).toHaveLength(1);
    expect(client.getSnapshot().joining).toBe(true);
  });

  it("keeps the expired screen when the room closes during a join", async () => {
    const socket = lastSocket();

    client.join("Ansel");
    socket.deliver({ type: "closed", reason: "expired" });
    socket.drop(CLOSE_ROOM_GONE);
    await settle();

    expect(client.getSnapshot().status).toBe("closed");
    expect(client.getSnapshot().closedReason).toBe("expired");
    expect(client.getSnapshot().joining).toBe(false);
    expect(storage.get(seatKey(code))).toBeUndefined();
  });

  it("never reopens a room whose closed message came before a late socket close", async () => {
    const socket = lastSocket();

    client.join("Ansel");
    await vi.advanceTimersByTimeAsync(UNTIL_DROP_DEADLINE_MS - 1000);
    socket.deliver({ type: "closed", reason: "expired" });
    await vi.advanceTimersByTimeAsync(10_000);

    expect(FakeSocket.made).toHaveLength(1);
    expect(client.getSnapshot().status).toBe("closed");
    expect(client.getSnapshot().closedReason).toBe("expired");
    expect(client.getSnapshot().joining).toBe(false);

    socket.drop(CLOSE_ROOM_GONE);
    client.subscribe(() => {})();
    await vi.advanceTimersByTimeAsync(10_000);

    expect(FakeSocket.made).toHaveLength(1);
    expect(client.getSnapshot().status).toBe("closed");
  });

  it("takes the resumed seat when a join races a seat token saved by another tab", async () => {
    lastSocket().drop();
    storage.set(seatKey(code), "other-tab-token");
    await vi.advanceTimersByTimeAsync(1000);
    const socket = lastSocket();

    socket.open();
    client.join("Ansel");
    const resume = socket.sent.find(
      (message) => message.event === "room:resume",
    );

    if (!resume) {
      throw new Error("no resume was sent");
    }

    socket.deliver({
      type: "ack",
      id: resume.id,
      result: { ok: true, data: { code, token: "other-tab-token" } },
    });
    socket.deliver({ type: "state", view: lobby(["Wren", "Ansel"]) });
    socket.deliver({
      type: "ack",
      id: joinId(socket),
      result: {
        ok: false,
        error: { code: "NAME_TAKEN", message: "That name is taken." },
      },
    });
    await settle();

    expect(client.getSnapshot().joining).toBe(false);
    expect(client.getSnapshot().status).toBe("seated");
    expect(client.getSnapshot().error).toBeNull();
    expect(client.getSnapshot().view?.you.id).toBe("Ansel");
    expect(storage.get(seatKey(code))).toBe("other-tab-token");
  });

  it("reconnects as soon as the heartbeat finds the socket silent, before it reports closing", async () => {
    const socket = lastSocket();

    socket.answersPings = false;
    await vi.advanceTimersByTimeAsync(15_000);
    client.join("Ansel");
    await vi.advanceTimersByTimeAsync(25_000);

    expect(socket.readyState).toBe(FakeSocket.CLOSING);
    expect(client.getSnapshot().joining).toBe(false);
    expect(client.getSnapshot().online).toBe(false);

    await vi.advanceTimersByTimeAsync(1000);

    expect(FakeSocket.made).toHaveLength(2);

    socket.drop();
    await vi.advanceTimersByTimeAsync(10_000);

    expect(FakeSocket.made).toHaveLength(2);
  });

  async function seatWith(view: RoomView): Promise<FakeSocket> {
    const socket = lastSocket();

    client.join("Ansel");
    socket.deliver({
      type: "ack",
      id: joinId(socket),
      result: { ok: true, data: { code, token: "seat-token" } },
    });
    socket.deliver({ type: "state", view });
    await settle();

    return socket;
  }

  const endedByWren: LobbyView = {
    ...lobbyAfter(),
    endedEarlyBy: PLAYER_IDS.wren,
  };

  it("ends the game with one request and keeps a failure out of the shared error", async () => {
    const socket = await seatWith(tableViews.vote);
    const outcome = client.end();
    const asked = socket.sent.filter((message) => message.event === "room:end");

    expect(asked).toEqual([
      { id: expect.any(Number), event: "room:end", payload: null },
    ]);

    socket.deliver({
      type: "ack",
      id: asked[0]?.id ?? 0,
      result: {
        ok: false,
        error: { code: "RATE_LIMITED", message: "Too fast." },
      },
    });

    await expect(outcome).resolves.toBe("failed");
    expect(client.getSnapshot().error).toBeNull();
  });

  it("tells a guest who ended the game, ahead of a new host in the same update", async () => {
    const guestView = { ...tableViews.vote, you: { ...tableViews.vote.you } };

    guestView.you.id = PLAYER_IDS.isolde;
    guestView.you.isHost = false;
    const socket = await seatWith(guestView);

    socket.deliver({
      type: "state",
      view: {
        ...endedByWren,
        players: endedByWren.players.map((player) => ({
          ...player,
          isHost: player.id === PLAYER_IDS.ansel,
        })),
      },
    });
    await settle();

    expect(client.getSnapshot().notice).toEqual({
      kind: "ended",
      text: "Wren ended the game",
      id: 1,
    });
  });

  it("gives no early-end notice to a player who was away when the game ended", async () => {
    const socket = await seatWith(tableViews.vote);

    socket.drop();
    await vi.advanceTimersByTimeAsync(1000);
    const back = lastSocket();

    expect(back).not.toBe(socket);
    back.open();
    const resume = back.sent.find((message) => message.event === "room:resume");

    back.deliver({
      type: "ack",
      id: resume?.id ?? 0,
      result: { ok: true, data: { code, token: "seat-token" } },
    });
    back.deliver({ type: "state", view: endedByWren });
    await settle();

    expect(client.getSnapshot().view?.stage).toBe("lobby");
    expect(client.getSnapshot().notice).toBeNull();
  });
});
