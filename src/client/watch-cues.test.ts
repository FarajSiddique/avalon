import { describe, expect, it } from "vitest";
import { DEFAULT_AVATAR } from "@/shared/avatar";
import type { SeatView, WatchLobbyView, WatchTableView } from "@/shared/views";
import { watchCues } from "./watch-cues";

function seat(id: string): SeatView {
  return {
    id,
    name: id,
    isHost: id === "a",
    connected: true,
    ready: true,
    avatar: DEFAULT_AVATAR,
  };
}

function lobby(ids: ReadonlyArray<string>): WatchLobbyView {
  return {
    stage: "watch",
    code: "ABCD",
    players: ids.map(seat),
    settings: { optionalRoles: [], ladyOfTheLake: false, turnTimer: null },
    startBlockers: [],
    endedEarlyBy: null,
    game: null,
  };
}

function table(ids: ReadonlyArray<string>): WatchTableView {
  return {
    stage: "watch",
    code: "ABCD",
    players: ids.map(seat),
    settings: { optionalRoles: [], ladyOfTheLake: false, turnTimer: null },
    game: {
      quests: [],
      questIndex: 0,
      leaderId: "a",
      rejections: 0,
      score: { good: 0, evil: 0 },
      proposals: [],
      ladyHolderId: null,
      ladyLog: [],
      turn: null,
      timeouts: [],
      phase: { name: "role_reveal", confirmedIds: [] },
    },
  };
}

describe("the big screen's room cues", () => {
  it("plays nothing on the first view", () => {
    expect(watchCues(null, lobby(["a", "b"]), true)).toEqual([]);
  });

  it("rings once for each new seat in the lobby", () => {
    expect(watchCues(lobby(["a"]), lobby(["a", "b"]), false)).toEqual([
      { cue: "join", index: 1 },
    ]);
    expect(watchCues(lobby(["a", "b"]), lobby(["a"]), false)).toEqual([]);
  });

  it("plays the start when the room moves into the game", () => {
    const names = ["a", "b", "c", "d", "e"];

    expect(watchCues(lobby(names), table(names), false)).toEqual([
      { cue: "start" },
    ]);
    expect(watchCues(table(names), table(names), false)).toEqual([]);
  });

  it("only knocks after a new socket", () => {
    expect(watchCues(lobby(["a"]), lobby(["a", "b"]), true)).toEqual([
      { cue: "reconnected" },
    ]);
  });
});
