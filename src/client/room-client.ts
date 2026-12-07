/**
 * Client-side room state. It holds the latest `RoomView` the room sent and
 * nothing else: the browser never computes game state on its own.
 */

import type { StoreApi } from "zustand/vanilla";
import type { Avatar } from "@/shared/avatar";
import type {
  GameAction,
  ProtocolError,
  RoomClosedReason,
  RoomEvent,
  RoomRequests,
} from "@/shared/protocol";
import type { GameSettings, RoomCode, RoomView } from "@/shared/views";
import { RoomConnection } from "./connection";
import { hostChangeNotice } from "@/shared/copy";
import { createDevStore } from "./dev-store";
import {
  clearToken,
  loadToken,
  rememberKicked,
  saveToken,
  wasKicked,
} from "./session";
import { play } from "./sound";
import { loadSavedAvatar } from "./use-avatar";

export type RoomStatus =
  /** Waiting for the socket or for the room to answer. */
  | "connecting"
  /** No seat in this room yet. Show the name form. */
  | "needs_name"
  /** Seated. `view` is set. */
  | "seated"
  /** The room is gone. */
  | "closed";

export interface RoomSnapshot {
  status: RoomStatus;
  view: RoomView | null;
  error: ProtocolError | null;
  /** False while the socket is reconnecting. */
  online: boolean;
  /** Why the room closed for this browser. Set with status "closed". */
  closedReason: RoomClosedReason | null;
  /**
   * A short notice for the table ("Sam is now the host"), from a change
   * between two views. `id` tells one notice from the next with the same
   * words. Kept until dismissed or replaced by the next notice.
   */
  notice: { text: string; id: number } | null;
  /**
   * Which socket sent `view`: a new number for each one opened. The first
   * view on a new socket (a reconnect) is a fresh start, not news: a phone
   * that slept through a vote must not replay it.
   */
  link: number;
}

const initial: RoomSnapshot = {
  status: "connecting",
  view: null,
  error: null,
  online: false,
  closedReason: null,
  notice: null,
  link: 0,
};

/**
 * The socket is open while anything is subscribed: the first subscriber
 * opens it and the last one closes it, so a component reads the room with
 * `useSyncExternalStore` and needs no effect. Closing waits a microtask,
 * because React StrictMode unsubscribes and subscribes again in the same
 * commit and that must not drop the socket.
 */
export class RoomClient {
  private readonly store: StoreApi<RoomSnapshot>;
  private readonly connection: RoomConnection;
  private subscribers = 0;
  private readonly removed: boolean;
  /** Sockets opened so far: the next view's `link`. */
  private opened = 0;

  constructor(private readonly code: RoomCode) {
    // Removed from this room before: show that notice, and open no socket.
    this.removed = wasKicked(code);
    this.store = createDevStore<RoomSnapshot>(`room:${code}`, () =>
      this.removed
        ? { ...initial, status: "closed", closedReason: "kicked" }
        : initial,
    );
    this.connection = new RoomConnection(code, {
      onOpen: this.onOpen,
      onDrop: () => this.set({ online: false }),
      onState: this.onState,
      onClosed: (reason) => {
        clearToken(this.code);

        if (reason === "kicked") {
          rememberKicked(this.code);
        }

        this.set({
          status: "closed",
          view: null,
          online: false,
          closedReason: reason,
        });
      },
    });
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    const unsubscribe = this.store.subscribe(listener);

    this.subscribers += 1;

    if (!this.removed) {
      this.connection.start();
    }

    return () => {
      unsubscribe();
      this.subscribers -= 1;
      queueMicrotask(this.stopIfUnused);
    };
  };

  readonly getSnapshot = (): RoomSnapshot => this.store.getState();
  readonly getServerSnapshot = (): RoomSnapshot => initial;

  readonly join = (name: string): void => {
    this.set({ error: null });
    // The look saved in this browser, if one was ever picked; otherwise the
    // room gives the seat a look of its own.
    const avatar = loadSavedAvatar();

    void this.connection
      .request("room:join", avatar ? { name, avatar } : { name })
      .then((result) => {
        if (result.ok) {
          saveToken(result.data.code, result.data.token);
        } else {
          const gone = result.error.code === "ROOM_NOT_FOUND";

          this.set({
            error: result.error,
            status: gone ? "closed" : "needs_name",
            closedReason: gone ? "not_found" : null,
          });
        }
      });
  };

  /** Host only. The room answers with a new view, or the reason it refused. */
  readonly kick = (playerId: string): void => {
    void this.send("lobby:kick", { playerId });
  };

  /** Guests only: the host has no ready (Start is the host's ready). */
  readonly setReady = (ready: boolean): void => {
    void this.send("lobby:ready", { ready });
  };

  /** Host only. The whole settings object, not a change. */
  readonly setSettings = (settings: GameSettings): void => {
    void this.send("lobby:settings", settings);
  };

  /** Your own look. The same look again changes nothing in the room. */
  readonly setAvatar = (avatar: Avatar): Promise<boolean> =>
    this.send("lobby:avatar", { avatar });

  /** Host only. Refused while a start blocker stands, like any refusal. */
  readonly start = (): void => {
    void this.send("lobby:start", null);
  };

  /** A move in the game. The room checks it against the full game state. */
  readonly act = (action: GameAction): Promise<boolean> =>
    this.send("game:action", action);

  /**
   * Give up this seat. The room closes this browser's sockets with reason
   * "left", which is what moves the screen on; the ack usually never comes.
   */
  readonly leave = (): void => {
    this.set({ error: null });
    void this.connection.request("room:leave", null).then((result) => {
      if (!result.ok && result.error.code !== "OFFLINE") {
        this.set({ error: result.error });
      }
    });
  };

  /** The notice has been shown for its time. */
  readonly dismissNotice = (): void => {
    this.set({ notice: null });
  };

  /**
   * Send a request and show its refusal. Offline is not shown: the
   * reconnect brings a fresh view either way. Resolves true on success.
   */
  private send<E extends RoomEvent>(
    event: E,
    payload: RoomRequests[E]["input"],
  ): Promise<boolean> {
    this.set({ error: null });

    return this.connection.request(event, payload).then((result) => {
      if (!result.ok && result.error.code !== "OFFLINE") {
        this.set({ error: result.error });
      }

      return result.ok;
    });
  }

  private readonly onState = (view: RoomView): void => {
    const { view: before, notice } = this.store.getState();
    const text = hostChangeNotice(before, view);

    this.set({
      status: "seated",
      view,
      error: null,
      notice: text ? { text, id: (notice?.id ?? 0) + 1 } : notice,
      link: this.opened,
    });

    // Everyone is ready: the host's phone says so (only the host's, since
    // the players share one room and Start is the host's). Not on the first
    // view, so a reload is quiet.
    if (
      before?.stage === "lobby" &&
      view.stage === "lobby" &&
      view.you.isHost &&
      before.startBlockers.length > 0 &&
      view.startBlockers.length === 0
    ) {
      play("all-ready");
    }
  };

  private set(patch: Partial<RoomSnapshot>): void {
    this.store.setState(patch);
  }

  private readonly stopIfUnused = (): void => {
    if (this.subscribers === 0) {
      this.connection.stop();
    }
  };

  /** Runs on the first connect and on every reconnect: take the seat back. */
  private readonly onOpen = (): void => {
    this.opened += 1;
    this.set({ online: true });
    const token = loadToken(this.code);

    if (!token) {
      this.set({ status: "needs_name", closedReason: null });

      return;
    }

    void this.connection.request("room:resume", { token }).then((result) => {
      if (result.ok || result.error.code === "OFFLINE") {
        return;
      }

      clearToken(this.code);
      // For example a seat removed while its phone slept.
      this.set({
        status: "needs_name",
        view: null,
        error: result.error,
        closedReason: null,
      });
    });
  };
}
