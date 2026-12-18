import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RoomConnection, type ConnectionEvents } from "./connection";

type Listener = (event: { code?: number }) => void;

class FakeSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;
  static readonly made: Array<FakeSocket> = [];

  readyState = FakeSocket.CONNECTING;
  closeCalls = 0;
  private readonly listeners = new Map<string, Array<Listener>>();

  constructor(readonly url: string) {
    FakeSocket.made.push(this);
  }

  addEventListener(type: string, listener: Listener): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }

  send(): void {}

  close(): void {
    this.closeCalls += 1;
    this.readyState = FakeSocket.CLOSING;
  }

  emit(type: "open" | "close", event: { code?: number } = {}): void {
    this.readyState = type === "open" ? FakeSocket.OPEN : FakeSocket.CLOSED;
    this.listeners.get(type)?.forEach((listener) => listener(event));
  }
}

function fakeBrowser() {
  const windowListeners = new Map<string, Set<() => void>>();
  const visibilityListeners = new Set<() => void>();
  const fakeDocument = {
    hidden: false,
    addEventListener: (_type: string, fn: () => void) => {
      visibilityListeners.add(fn);
    },
    removeEventListener: (_type: string, fn: () => void) => {
      visibilityListeners.delete(fn);
    },
  };

  vi.stubGlobal("WebSocket", FakeSocket);
  vi.stubGlobal("document", fakeDocument);
  vi.stubGlobal("window", {
    location: { protocol: "http:", host: "localhost" },
    addEventListener: (type: string, fn: () => void) => {
      windowListeners.set(
        type,
        new Set([...(windowListeners.get(type) ?? []), fn]),
      );
    },
    removeEventListener: (type: string, fn: () => void) => {
      windowListeners.get(type)?.delete(fn);
    },
  });

  return {
    fire(type: "online" | "offline") {
      windowListeners.get(type)?.forEach((fn) => fn());
    },
    setHidden(hidden: boolean) {
      fakeDocument.hidden = hidden;
      visibilityListeners.forEach((fn) => fn());
    },
  };
}

const events: ConnectionEvents = {
  onOpen: () => {},
  onDrop: () => {},
  onState: () => {},
  onClosed: () => {},
};

function lastSocket(): FakeSocket {
  const socket = FakeSocket.made.at(-1);

  if (!socket) {
    throw new Error("no socket was opened");
  }

  return socket;
}

describe("RoomConnection when the network returns", () => {
  let connection: RoomConnection;

  beforeEach(() => {
    vi.useFakeTimers();
    FakeSocket.made.length = 0;
  });

  afterEach(() => {
    connection.stop();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("retires a handshake begun before the outage when online comes before its close", () => {
    const browser = fakeBrowser();

    connection = new RoomConnection("ABCD", events);
    connection.start();
    const stale = lastSocket();

    browser.fire("offline");
    browser.fire("online");

    expect(stale.closeCalls).toBe(1);
    expect(FakeSocket.made).toHaveLength(2);
    expect(lastSocket().readyState).toBe(FakeSocket.CONNECTING);

    stale.emit("close");

    expect(FakeSocket.made).toHaveLength(2);
    vi.advanceTimersByTime(60_000);
    expect(FakeSocket.made).toHaveLength(2);
  });

  it("retires a stale handshake while hidden and reconnects once the player returns", () => {
    const browser = fakeBrowser();

    connection = new RoomConnection("ABCD", events);
    connection.start();
    const stale = lastSocket();

    browser.setHidden(true);
    browser.fire("offline");
    browser.fire("online");

    expect(stale.closeCalls).toBe(1);
    expect(FakeSocket.made).toHaveLength(1);

    stale.emit("close");
    vi.advanceTimersByTime(60_000);
    expect(FakeSocket.made).toHaveLength(1);

    browser.setHidden(false);

    expect(FakeSocket.made).toHaveLength(2);
    expect(lastSocket().readyState).toBe(FakeSocket.CONNECTING);
  });

  it("keeps a handshake begun after the network returned", () => {
    const browser = fakeBrowser();

    connection = new RoomConnection("ABCD", events);
    connection.start();
    browser.fire("offline");
    browser.fire("online");
    const fresh = lastSocket();

    browser.fire("online");

    expect(fresh.closeCalls).toBe(0);
    expect(FakeSocket.made).toHaveLength(2);
  });

  it("keeps a handshake when online comes without an outage", () => {
    const browser = fakeBrowser();

    connection = new RoomConnection("ABCD", events);
    connection.start();
    const socket = lastSocket();

    browser.fire("online");

    expect(socket.closeCalls).toBe(0);
    expect(FakeSocket.made).toHaveLength(1);
  });

  it("keeps an open socket when the network returns", () => {
    const browser = fakeBrowser();

    connection = new RoomConnection("ABCD", events);
    connection.start();
    const socket = lastSocket();

    socket.emit("open");
    browser.fire("offline");
    browser.fire("online");

    expect(socket.closeCalls).toBe(0);
    expect(FakeSocket.made).toHaveLength(1);
  });
});
