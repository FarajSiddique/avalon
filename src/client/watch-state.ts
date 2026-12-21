import type {
  ProtocolError,
  RoomClosedReason,
  WatchGrant,
} from "@/shared/protocol";
import type { ScreenId, ServerView, WatchView } from "@/shared/views";

export type WatchStatus =
  "idle" | "connecting" | "waiting" | "watching" | "closed" | "unavailable";

export interface WatchSnapshot {
  status: WatchStatus;
  screenId: ScreenId | null;
  view: WatchView | null;
  closedReason: RoomClosedReason | null;
  error: ProtocolError | null;
  online: boolean;
  link: number;
}

export const initialWatch: WatchSnapshot = {
  status: "idle",
  screenId: null,
  view: null,
  closedReason: null,
  error: null,
  online: false,
  link: 0,
};

export function afterStart(snapshot: WatchSnapshot): WatchSnapshot {
  return snapshot.status === "idle"
    ? { ...snapshot, status: "connecting" }
    : snapshot;
}

export function afterOpen(snapshot: WatchSnapshot): WatchSnapshot {
  return { ...snapshot, online: true };
}

export function afterDrop(snapshot: WatchSnapshot): WatchSnapshot {
  return { ...snapshot, online: false };
}

export function afterGrant(
  snapshot: WatchSnapshot,
  grant: WatchGrant,
): WatchSnapshot {
  if (!grant.admitted) {
    return {
      ...snapshot,
      status: "waiting",
      screenId: grant.screenId,
      view: null,
      error: null,
    };
  }

  return {
    ...snapshot,
    status: snapshot.view ? "watching" : "connecting",
    screenId: grant.screenId,
    error: null,
  };
}

export function afterState(
  snapshot: WatchSnapshot,
  view: ServerView,
  link: number = snapshot.link,
): WatchSnapshot {
  if (view.stage !== "watch" || snapshot.status === "closed") {
    return snapshot;
  }

  return { ...snapshot, status: "watching", view, error: null, link };
}

export function afterClosed(
  snapshot: WatchSnapshot,
  reason: RoomClosedReason,
): WatchSnapshot {
  return {
    ...snapshot,
    status: "closed",
    view: null,
    online: false,
    closedReason: reason,
  };
}

export function afterRefusal(
  snapshot: WatchSnapshot,
  error: ProtocolError,
): WatchSnapshot {
  if (error.code === "OFFLINE") {
    return snapshot;
  }

  if (error.code === "ROOM_NOT_FOUND") {
    return afterClosed(snapshot, "not_found");
  }

  return { ...snapshot, status: "unavailable", view: null, error };
}

export function shouldForgetToken(reason: RoomClosedReason): boolean {
  return reason === "refused" || reason === "not_found" || reason === "expired";
}
