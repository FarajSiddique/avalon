import type { StoreApi } from "zustand/vanilla";
import type { RoomCode, ServerView } from "@/shared/views";
import { RoomConnection } from "./connection";
import { createDevStore } from "./dev-store";
import {
  clearScreenToken,
  loadScreenToken,
  saveScreenToken,
} from "./screen-token";
import { play, setEnabled } from "./sound";
import { holdWakeLock } from "./wake-lock";
import { watchCues } from "./watch-cues";
import {
  afterClosed,
  afterDrop,
  afterGrant,
  afterOpen,
  afterRefusal,
  afterStart,
  afterState,
  initialWatch,
  shouldForgetToken,
  type WatchSnapshot,
} from "./watch-state";

export class WatchClient {
  private readonly store: StoreApi<WatchSnapshot>;
  private readonly connection: RoomConnection;
  private subscribers = 0;
  private opened = 0;
  private releaseWake: (() => void) | null = null;

  constructor(private readonly code: RoomCode) {
    this.store = createDevStore<WatchSnapshot>(
      `watch:${code}`,
      () => initialWatch,
    );
    this.connection = new RoomConnection(code, {
      onOpen: this.onOpen,
      onDrop: () => this.update(afterDrop),
      onState: this.onState,
      onClosed: (reason) => {
        if (shouldForgetToken(reason)) {
          clearScreenToken(this.code);
        }

        this.update((snapshot) => afterClosed(snapshot, reason));
      },
    });
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    const unsubscribe = this.store.subscribe(listener);

    this.subscribers += 1;

    if (this.store.getState().status !== "idle") {
      this.run();
    }

    return () => {
      unsubscribe();
      this.subscribers -= 1;
      queueMicrotask(this.stopIfUnused);
    };
  };

  readonly getSnapshot = (): WatchSnapshot => this.store.getState();
  readonly getServerSnapshot = (): WatchSnapshot => initialWatch;

  readonly start = (): void => {
    if (this.store.getState().status !== "idle") {
      return;
    }

    setEnabled(true);
    this.update(afterStart);
    this.run();
  };

  private run(): void {
    this.releaseWake ??= holdWakeLock();
    this.connection.start();
  }

  private update(change: (snapshot: WatchSnapshot) => WatchSnapshot): void {
    this.store.setState(change(this.store.getState()));
  }

  private readonly onState = (view: ServerView): void => {
    const before = this.store.getState();

    this.update((snapshot) => afterState(snapshot, view, this.opened));

    if (view.stage !== "watch" || before.status === "closed") {
      return;
    }

    watchCues(before.view, view, before.link !== this.opened).forEach(
      ({ cue, index }) => play(cue, { index }),
    );
  };

  private readonly onOpen = (): void => {
    this.opened += 1;
    this.update(afterOpen);
    const token = loadScreenToken(this.code);

    void this.connection
      .request("room:watch", token ? { token } : {})
      .then((result) => {
        if (result.ok) {
          saveScreenToken(this.code, result.data.token);
          this.update((snapshot) => afterGrant(snapshot, result.data));

          return;
        }

        this.update((snapshot) => afterRefusal(snapshot, result.error));
      });
  };

  private readonly stopIfUnused = (): void => {
    if (this.subscribers > 0) {
      return;
    }

    this.connection.stop();
    this.releaseWake?.();
    this.releaseWake = null;
  };
}
