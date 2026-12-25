import { describe, expect, it } from "vitest";
import type { WatchLobbyView } from "@/shared/views";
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
} from "./watch-state";

const lobby: WatchLobbyView = {
  stage: "watch",
  code: "KNGT",
  players: [],
  settings: { optionalRoles: [], ladyOfTheLake: false, turnTimer: null },
  startBlockers: [],
  endedEarlyBy: null,
  game: null,
};

const waiting = afterGrant(afterStart(initialWatch), {
  screenId: "47",
  token: "KNGT.secret",
  admitted: false,
});

describe("the watch state", () => {
  it("starts idle and connects on Start, once", () => {
    expect(initialWatch.status).toBe("idle");
    expect(afterStart(initialWatch).status).toBe("connecting");
    expect(afterStart(waiting)).toBe(waiting);
  });

  it("waits with its id when the host has not allowed it", () => {
    expect(waiting).toMatchObject({
      status: "waiting",
      screenId: "47",
      view: null,
    });
  });

  it("draws the watch view once it arrives", () => {
    const watching = afterState(waiting, lobby);

    expect(watching.status).toBe("watching");
    expect(watching.view).toBe(lobby);
  });

  it("marks each view with the socket it came on", () => {
    expect(initialWatch.link).toBe(0);
    expect(afterState(waiting, lobby, 2).link).toBe(2);
    expect(afterState(afterState(waiting, lobby, 2), lobby).link).toBe(2);
  });

  it("waits for the view after an admitted ack, and keeps drawing when it was already there", () => {
    const grant = { screenId: "47", token: "KNGT.secret", admitted: true };

    expect(afterGrant(afterStart(initialWatch), grant).status).toBe(
      "connecting",
    );
    expect(afterGrant(afterState(waiting, lobby), grant).status).toBe(
      "watching",
    );
  });

  it("goes back to waiting, with no view, when a reconnect is not admitted", () => {
    const again = afterGrant(afterState(waiting, lobby), {
      screenId: "52",
      token: "KNGT.new",
      admitted: false,
    });

    expect(again).toMatchObject({
      status: "waiting",
      screenId: "52",
      view: null,
    });
  });

  it("ignores a seat view", () => {
    const seat = {
      stage: "lobby" as const,
      code: "KNGT",
      players: [],
      settings: lobby.settings,
      bigScreen: false,
      you: { id: "p1", isHost: true, screenRequests: [] },
      startBlockers: [],
      endedEarlyBy: null,
    };

    expect(afterState(waiting, seat)).toBe(waiting);
  });

  it("keeps the picture and goes quietly offline when the socket drops", () => {
    const watching = afterOpen(afterState(waiting, lobby));
    const dropped = afterDrop(watching);

    expect(dropped.online).toBe(false);
    expect(dropped.status).toBe("watching");
    expect(dropped.view).toBe(lobby);
    expect(afterOpen(dropped).online).toBe(true);
  });

  it("closes with the reason and drops the view", () => {
    const closed = afterClosed(afterState(waiting, lobby), "refused");

    expect(closed).toMatchObject({
      status: "closed",
      closedReason: "refused",
      view: null,
      online: false,
    });
    expect(afterState(closed, lobby)).toBe(closed);
  });

  it("reads a missing room on the ack as the same closed page as a phone", () => {
    const gone = afterRefusal(afterStart(initialWatch), {
      code: "ROOM_NOT_FOUND",
      message: "No room",
    });

    expect(gone).toMatchObject({ status: "closed", closedReason: "not_found" });
  });

  it("says so when the room has all the big screens it can take", () => {
    const full = afterRefusal(afterStart(initialWatch), {
      code: "SCREENS_FULL",
      message: "This room has all the big screens it can take.",
    });

    expect(full.status).toBe("unavailable");
    expect(full.error?.code).toBe("SCREENS_FULL");
  });

  it("does not treat an offline ack as an answer", () => {
    const start = afterStart(initialWatch);

    expect(afterRefusal(start, { code: "OFFLINE", message: "Offline" })).toBe(
      start,
    );
  });

  it("forgets its token when refused or when the room is gone, not when it left", () => {
    expect(shouldForgetToken("refused")).toBe(true);
    expect(shouldForgetToken("not_found")).toBe(true);
    expect(shouldForgetToken("expired")).toBe(true);
    expect(shouldForgetToken("kicked")).toBe(false);
  });
});
