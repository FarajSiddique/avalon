import {
  CLOSE_ROOM_GONE,
  PING,
  PONG,
  SOCKET_PATH,
  type ClientMessage,
  type Result,
  type RoomClosedReason,
  type RoomEvent,
  type RoomRequests,
  type ServerMessage,
} from "@/shared/protocol";
import type { RoomCode, ServerView } from "@/shared/views";

export interface ConnectionEvents {
  onOpen: () => void;
  onDrop: () => void;
  onState: (view: ServerView) => void;
  onClosed: (reason: RoomClosedReason) => void;
}

const REQUEST_TIMEOUT_MS = 8000;

export const UNTIL_DROP_DEADLINE_MS = 30_000;
export const HEARTBEAT_EVERY_MS = 20_000;
export const HEARTBEAT_GRACE_MS = 8000;
const RETRY_MIN_MS = 400;
const RETRY_MAX_MS = 8000;

const offline: Result<never> = {
  ok: false,
  error: { code: "OFFLINE", message: "You are offline. Trying to reconnect." },
};

const SERVER_MESSAGE_TYPES: ReadonlySet<unknown> = new Set<
  ServerMessage["type"]
>(["ack", "state", "closed"]);

function isServerMessage(value: unknown): value is ServerMessage {
  return (
    typeof value === "object" &&
    value !== null &&
    "type" in value &&
    SERVER_MESSAGE_TYPES.has(value.type)
  );
}

interface Pending {
  resolve: (result: Result<unknown>) => void;
  timer: ReturnType<typeof setTimeout> | null;
}

export interface RequestOptions {
  untilDrop?: boolean;
}

export class RoomConnection {
  private socket: WebSocket | null = null;
  private stopped = true;
  private ended = false;
  private nextId = 1;
  private retryMs = RETRY_MIN_MS;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private heartbeat: ReturnType<typeof setInterval> | null = null;
  private wakeCheck: ReturnType<typeof setTimeout> | null = null;
  private wentOffline = false;
  private pingSentAt: number | null = null;
  private readonly pending = new Map<number, Pending>();

  constructor(
    private readonly code: RoomCode,
    private readonly events: ConnectionEvents,
  ) {}

  start(): void {
    if (!this.stopped || this.ended) {
      return;
    }

    this.stopped = false;
    document.addEventListener("visibilitychange", this.onVisible);
    window.addEventListener("offline", this.onOffline);
    window.addEventListener("online", this.onOnline);
    this.open();
  }

  stop(): void {
    this.stopped = true;
    document.removeEventListener("visibilitychange", this.onVisible);
    window.removeEventListener("offline", this.onOffline);
    window.removeEventListener("online", this.onOnline);

    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
    }

    this.retryTimer = null;
    this.teardown();
  }

  request<E extends RoomEvent>(
    event: E,
    payload: RoomRequests[E]["input"],
    options: RequestOptions = {},
  ): Promise<Result<RoomRequests[E]["output"]>> {
    const socket = this.socket;

    if (!socket || socket.readyState !== WebSocket.OPEN) {
      return Promise.resolve(offline);
    }

    const id = this.nextId;

    this.nextId += 1;

    return new Promise((resolve) => {
      const timer = options.untilDrop
        ? setTimeout(() => {
            if (this.socket === socket) {
              this.retire();
            }
          }, UNTIL_DROP_DEADLINE_MS)
        : setTimeout(() => {
            this.pending.delete(id);
            resolve(offline);
          }, REQUEST_TIMEOUT_MS);

      this.pending.set(id, {
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- protocol boundary, typed by RoomRequests
        resolve: resolve as (result: Result<unknown>) => void,
        timer,
      });
      const message: ClientMessage = { id, event, payload };

      socket.send(JSON.stringify(message));
    });
  }

  private open(): void {
    if (this.stopped || this.socket) {
      return;
    }

    const scheme = window.location.protocol === "https:" ? "wss:" : "ws:";
    const socket = new WebSocket(
      `${scheme}//${window.location.host}${SOCKET_PATH}/${this.code}`,
    );

    this.socket = socket;

    socket.addEventListener("open", () => {
      if (this.socket !== socket) {
        return;
      }

      this.retryMs = RETRY_MIN_MS;
      this.pingSentAt = null;
      this.heartbeat = setInterval(this.beat, HEARTBEAT_EVERY_MS);
      this.events.onOpen();
    });

    socket.addEventListener("message", (event) => {
      if (this.socket !== socket || typeof event.data !== "string") {
        return;
      }

      if (event.data === PONG) {
        this.pingSentAt = null;

        return;
      }

      const message: unknown = JSON.parse(event.data);

      if (isServerMessage(message)) {
        this.receive(message);
      }
    });

    socket.addEventListener("close", (event) => {
      if (this.socket !== socket) {
        return;
      }

      if (event.code === CLOSE_ROOM_GONE) {
        this.end();

        return;
      }

      this.retire();
    });
  }

  private retire(): void {
    this.teardown();

    if (this.stopped) {
      return;
    }

    this.events.onDrop();
    this.scheduleRetry();
  }

  private receive(message: ServerMessage): void {
    switch (message.type) {
      case "ack": {
        const pending = this.pending.get(message.id);

        if (!pending) {
          return;
        }

        this.pending.delete(message.id);

        if (pending.timer) {
          clearTimeout(pending.timer);
        }

        pending.resolve(message.result);

        return;
      }

      case "state":
        this.events.onState(message.view);

        return;
      case "closed":
        this.end();
        this.events.onClosed(message.reason);

        return;
    }
  }

  private end(): void {
    this.ended = true;
    this.stop();
  }

  private teardown(): void {
    if (this.heartbeat) {
      clearInterval(this.heartbeat);
    }

    if (this.wakeCheck) {
      clearTimeout(this.wakeCheck);
    }

    this.heartbeat = null;
    this.wakeCheck = null;
    const socket = this.socket;

    this.socket = null;

    if (socket && socket.readyState <= WebSocket.OPEN) {
      socket.close();
    }

    for (const [id, pending] of this.pending) {
      if (pending.timer) {
        clearTimeout(pending.timer);
      }

      pending.resolve(offline);
      this.pending.delete(id);
    }
  }

  private scheduleRetry(): void {
    if (this.stopped || this.retryTimer) {
      return;
    }

    const wait = this.retryMs * (0.75 + Math.random() * 0.5);

    this.retryMs = Math.min(this.retryMs * 2, RETRY_MAX_MS);
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      this.open();
    }, wait);
  }

  private readonly beat = (): void => {
    const socket = this.socket;

    if (!socket || socket.readyState !== WebSocket.OPEN) {
      return;
    }

    const now = Date.now();

    if (this.pingSentAt === null) {
      this.pingSentAt = now;
      socket.send(PING);

      return;
    }

    if (now - this.pingSentAt >= HEARTBEAT_GRACE_MS) {
      this.retire();
    }
  };

  private checkAwake(socket: WebSocket): void {
    if (this.wakeCheck || socket.readyState !== WebSocket.OPEN) {
      return;
    }

    this.pingSentAt ??= Date.now();
    socket.send(PING);
    this.wakeCheck = setTimeout(() => {
      this.wakeCheck = null;

      if (
        this.socket === socket &&
        this.pingSentAt !== null &&
        Date.now() - this.pingSentAt >= HEARTBEAT_GRACE_MS
      ) {
        this.retire();
      }
    }, HEARTBEAT_GRACE_MS);
  }

  private readonly onVisible = (): void => {
    if (this.stopped || document.hidden) {
      return;
    }

    if (this.socket) {
      this.checkAwake(this.socket);

      return;
    }

    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
    }

    this.retryTimer = null;
    this.retryMs = RETRY_MIN_MS;
    this.open();
  };

  private readonly onOffline = (): void => {
    this.wentOffline = true;
  };

  private readonly onOnline = (): void => {
    const handshakeFromBeforeOutage =
      this.wentOffline && this.socket?.readyState === WebSocket.CONNECTING;

    this.wentOffline = false;

    if (handshakeFromBeforeOutage && !this.stopped) {
      this.teardown();
    }

    this.onVisible();
  };
}
