import type { StoreApi } from "zustand/vanilla";
import type { Avatar } from "@/shared/avatar";
import type {
  GameAction,
  ProtocolError,
  Result,
  RoomClosedReason,
  RoomEvent,
  RoomRequests,
} from "@/shared/protocol";
import type {
  GameSettings,
  RoomCode,
  RoomView,
  ScreenId,
  ServerView,
} from "@/shared/views";
import { RoomConnection } from "./connection";
import { hostChangeNotice } from "@/shared/copy";
import { createDevStore } from "./dev-store";
import { earlyEndNotice, endOutcome, type EndOutcome } from "./early-end";
import {
  clearToken,
  loadToken,
  rememberKicked,
  saveToken,
  takeNewSeat,
  wasKicked,
} from "./session";
import { roomCues } from "./room-cues";
import { play } from "./sound";
import { isController, readTableHere } from "./table-here";
import { loadSavedAvatar } from "./use-avatar";

export type ActOutcome = "ok" | "refused" | "offline";

export type RoomStatus = "connecting" | "needs_name" | "seated" | "closed";

export interface RoomNotice {
  kind: "host" | "ended";
  text: string;
  id: number;
}

export interface RoomSnapshot {
  status: RoomStatus;
  view: RoomView | null;
  error: ProtocolError | null;
  online: boolean;
  joining: boolean;
  closedReason: RoomClosedReason | null;
  notice: RoomNotice | null;
  link: number;
}

const initial: RoomSnapshot = {
  status: "connecting",
  view: null,
  error: null,
  online: false,
  joining: false,
  closedReason: null,
  notice: null,
  link: 0,
};

export class RoomClient {
  private readonly store: StoreApi<RoomSnapshot>;
  private readonly connection: RoomConnection;
  private subscribers = 0;
  private readonly removed: boolean;
  private opened = 0;
  private tookSeat = false;
  private heldView: RoomView | null = null;

  constructor(private readonly code: RoomCode) {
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
    if (this.store.getState().joining) {
      return;
    }

    this.set({ error: null, joining: true });
    this.tookSeat = true;
    const avatar = loadSavedAvatar();

    void this.connection
      .request("room:join", avatar ? { name, avatar } : { name }, {
        untilDrop: true,
      })
      .then((result) => {
        const seatedView = this.heldView;

        this.heldView = null;
        this.set({ joining: false });

        if (this.store.getState().status === "closed") {
          this.tookSeat = false;

          return;
        }

        if (result.ok) {
          saveToken(result.data.code, result.data.token);

          if (seatedView) {
            this.onState(seatedView);
          }
        } else if (seatedView && result.error.code !== "OFFLINE") {
          this.tookSeat = false;
          this.onState(seatedView);
        } else {
          const gone = result.error.code === "ROOM_NOT_FOUND";

          this.tookSeat = false;

          this.set({
            error: result.error,
            status: gone ? "closed" : "needs_name",
            closedReason: gone ? "not_found" : null,
          });
        }
      });
  };

  readonly kick = (playerId: string): void => {
    void this.send("lobby:kick", { playerId });
  };

  readonly setReady = (ready: boolean): void => {
    void this.send("lobby:ready", { ready });
  };

  readonly setSettings = (settings: GameSettings): void => {
    void this.send("lobby:settings", settings);
  };

  readonly setAvatar = (avatar: Avatar): Promise<boolean> =>
    this.send("lobby:avatar", { avatar });

  readonly start = (): void => {
    void this.send("lobby:start", null);
  };

  readonly admitScreen = (
    screenId: ScreenId,
    allow: boolean,
  ): Promise<boolean> => this.send("screen:admit", { screenId, allow });

  readonly reset = (): void => {
    void this.send("room:reset", null);
  };

  readonly end = async (): Promise<EndOutcome> => {
    const result = await this.connection.request("room:end", null);

    return endOutcome(result, this.getSnapshot().view);
  };

  readonly act = (action: GameAction): Promise<boolean> =>
    this.send("game:action", action);

  readonly attempt = (action: GameAction): Promise<ActOutcome> =>
    this.request("game:action", action).then((result) => {
      if (result.ok) {
        return "ok";
      }

      return result.error.code === "OFFLINE" ? "offline" : "refused";
    });

  readonly leave = (): void => {
    this.set({ error: null });
    void this.connection.request("room:leave", null).then((result) => {
      if (!result.ok && result.error.code !== "OFFLINE") {
        this.set({ error: result.error });
      }
    });
  };

  readonly dismissNotice = (): void => {
    this.set({ notice: null });
  };

  private send<E extends RoomEvent>(
    event: E,
    payload: RoomRequests[E]["input"],
  ): Promise<boolean> {
    return this.request(event, payload).then((result) => result.ok);
  }

  private request<E extends RoomEvent>(
    event: E,
    payload: RoomRequests[E]["input"],
  ): Promise<Result<RoomRequests[E]["output"]>> {
    this.set({ error: null });

    return this.connection.request(event, payload).then((result) => {
      if (!result.ok && result.error.code !== "OFFLINE") {
        this.set({ error: result.error });
      }

      return result;
    });
  }

  private readonly onState = (view: ServerView): void => {
    if (view.stage === "watch") {
      return;
    }

    if (this.store.getState().joining) {
      this.heldView = view;

      return;
    }

    const { view: before, notice, link } = this.store.getState();
    const relinked = link !== this.opened;
    const ended = relinked ? null : earlyEndNotice(before, view);
    const text = ended ?? hostChangeNotice(before, view);
    const tookSeat = takeNewSeat(this.code) || this.tookSeat;

    this.tookSeat = false;
    this.set({
      status: "seated",
      view,
      error: null,
      notice: text
        ? { kind: ended ? "ended" : "host", text, id: (notice?.id ?? 0) + 1 }
        : notice,
      link: this.opened,
    });

    if (isController(view, readTableHere())) {
      return;
    }

    roomCues(before, view, {
      relinked,
      tookSeat,
    }).forEach(({ cue, index }) => play(cue, { index }));
  };

  private set(patch: Partial<RoomSnapshot>): void {
    this.store.setState(patch);
  }

  private readonly stopIfUnused = (): void => {
    if (this.subscribers === 0) {
      this.connection.stop();
    }
  };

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
      this.set({
        status: "needs_name",
        view: null,
        error: result.error,
        closedReason: null,
      });
    });
  };
}
