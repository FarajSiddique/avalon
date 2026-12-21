import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PING, PONG } from "@/shared/protocol";
import {
  HEARTBEAT_EVERY_MS,
  HEARTBEAT_GRACE_MS,
  RoomConnection,
} from "./connection";

type Listener = (event: { data?: string; code?: number }) => void;

class FakeSocket {
  static readonly OPEN = 1;
  static instances: Array<FakeSocket> = [];
  readyState = 0;
  sent: Array<string> = [];
  closed = false;
  private readonly listeners = new Map<string, Array<Listener>>();

  constructor(readonly url: string) {
    FakeSocket.instances.push(this);
  }

  addEventListener(type: string, listener: Listener): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }

  send(data: string): void {
    this.sent.push(data);
  }

  close(): void {
    this.closed = true;
    this.readyState = 3;
  }

  emit(type: string, event: { data?: string; code?: number } = {}): void {
    for (const listener of this.listeners.get(type) ?? []) {
      listener(event);
    }
  }

  open(): void {
    this.readyState = FakeSocket.OPEN;
    this.emit("open");
  }

  pong(): void {
    this.emit("message", { data: PONG });
  }

  get pings(): number {
    return this.sent.filter((message) => message === PING).length;
  }
}

function latestSocket(): FakeSocket {
  const socket = FakeSocket.instances.at(-1);

  if (!socket) {
    throw new Error("no socket was opened");
  }

  return socket;
}

function connect() {
  const connection = new RoomConnection("ABCD", {
    onOpen: vi.fn(),
    onDrop: vi.fn(),
    onState: vi.fn(),
    onClosed: vi.fn(),
  });

  connection.start();
  const socket = latestSocket();

  socket.open();

  return { connection, socket };
}

describe("the heartbeat", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    FakeSocket.instances = [];
    vi.stubGlobal("WebSocket", FakeSocket);
    vi.stubGlobal("window", {
      location: { protocol: "http:", host: "localhost" },
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
    vi.stubGlobal("document", {
      hidden: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("pings on every beat while pongs come back", () => {
    const { connection, socket } = connect();

    for (let beat = 1; beat <= 3; beat += 1) {
      vi.advanceTimersByTime(HEARTBEAT_EVERY_MS);
      socket.pong();
    }

    expect(socket.pings).toBe(3);
    expect(socket.closed).toBe(false);
    connection.stop();
  });

  it("closes a socket whose ping stays unanswered past the grace", () => {
    const { connection, socket } = connect();

    vi.advanceTimersByTime(HEARTBEAT_EVERY_MS);
    expect(socket.pings).toBe(1);
    expect(socket.closed).toBe(false);

    vi.advanceTimersByTime(HEARTBEAT_EVERY_MS);
    expect(socket.closed).toBe(true);
    connection.stop();
  });

  it("does not close on a beat that runs late with no ping outstanding", () => {
    const { connection, socket } = connect();

    vi.setSystemTime(Date.now() + 2 * HEARTBEAT_EVERY_MS);
    vi.advanceTimersByTime(HEARTBEAT_EVERY_MS);

    expect(socket.closed).toBe(false);
    expect(socket.pings).toBe(1);
    connection.stop();
  });

  it("does not close while the outstanding ping is younger than the grace", () => {
    const { connection, socket } = connect();

    vi.advanceTimersByTime(HEARTBEAT_EVERY_MS);
    vi.setSystemTime(
      Date.now() - (HEARTBEAT_EVERY_MS - HEARTBEAT_GRACE_MS + 1),
    );
    vi.advanceTimersByTime(HEARTBEAT_EVERY_MS);

    expect(socket.pings).toBe(1);
    expect(socket.closed).toBe(false);
    connection.stop();
  });

  it("clears the outstanding ping when its pong arrives", () => {
    const { connection, socket } = connect();

    vi.advanceTimersByTime(HEARTBEAT_EVERY_MS);
    socket.pong();
    vi.setSystemTime(Date.now() + HEARTBEAT_GRACE_MS * 3);
    vi.advanceTimersByTime(HEARTBEAT_EVERY_MS);

    expect(socket.closed).toBe(false);
    expect(socket.pings).toBe(2);
    connection.stop();
  });

  it("starts clean on a reconnect", () => {
    const { connection, socket } = connect();

    vi.advanceTimersByTime(HEARTBEAT_EVERY_MS);
    socket.emit("close", { code: 1006 });
    vi.advanceTimersByTime(10_000);
    const next = latestSocket();

    next.open();
    vi.advanceTimersByTime(HEARTBEAT_EVERY_MS);

    expect(next.closed).toBe(false);
    expect(next.pings).toBe(1);
    connection.stop();
  });

  it("pings as soon as the page is shown again and retires a socket that stays silent past the grace", () => {
    const { connection, socket } = connect();
    const shown = vi
      .mocked(document.addEventListener)
      .mock.calls.find(([type]) => type === "visibilitychange")?.[1];

    if (typeof shown !== "function") {
      throw new Error("no visibility listener");
    }

    shown(new Event("visibilitychange"));
    expect(socket.pings).toBe(1);
    expect(socket.closed).toBe(false);

    vi.advanceTimersByTime(HEARTBEAT_GRACE_MS);
    expect(socket.closed).toBe(true);
    connection.stop();
  });

  it("keeps a socket that answers the ping sent when the page is shown again", () => {
    const { connection, socket } = connect();
    const shown = vi
      .mocked(document.addEventListener)
      .mock.calls.find(([type]) => type === "visibilitychange")?.[1];

    if (typeof shown !== "function") {
      throw new Error("no visibility listener");
    }

    shown(new Event("visibilitychange"));
    socket.pong();
    vi.advanceTimersByTime(HEARTBEAT_GRACE_MS);

    expect(socket.closed).toBe(false);
    connection.stop();
  });
});
