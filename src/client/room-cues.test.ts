import { describe, expect, it } from "vitest";
import { DEFAULT_AVATAR } from "@/shared/avatar";
import type { GameView, LobbyView, SeatView } from "@/shared/views";
import { roomCues } from "./room-cues";

function seat(id: string, isHost = false): SeatView {
  return {
    id,
    name: id,
    isHost,
    connected: true,
    ready: false,
    avatar: DEFAULT_AVATAR,
  };
}

function lobby(
  ids: ReadonlyArray<string>,
  you = "a",
  blocked = true,
): LobbyView {
  return {
    stage: "lobby",
    code: "ABCD",
    players: ids.map((id, index) => seat(id, index === 0)),
    settings: { optionalRoles: [], ladyOfTheLake: false, turnTimer: null },
    bigScreen: false,
    you: { id: you, isHost: you === ids[0], screenRequests: [] },
    startBlockers: blocked ? [{ kind: "too_few_players", needed: 5 }] : [],
    endedEarlyBy: null,
  };
}

function game(from: LobbyView): GameView {
  return {
    stage: "game",
    code: from.code,
    players: from.players,
    settings: from.settings,
    bigScreen: false,
    you: {
      ...from.you,
      role: "servant",
      alignment: "good",
      knowledge: { kind: "none" },
      ladyResults: [],
    },
    quests: [],
    questIndex: 0,
    leaderId: from.players[0]?.id ?? from.you.id,
    rejections: 0,
    score: { good: 0, evil: 0 },
    phase: { name: "role_reveal", confirmedIds: [], youConfirmed: false },
    proposals: [],
    ladyHolderId: null,
    ladyLog: [],
    turn: null,
    timeouts: [],
  };
}

const steady = { relinked: false, tookSeat: false };

describe("roomCues", () => {
  it("plays the seat ripple once when you take a new seat", () => {
    expect(
      roomCues(null, lobby(["a", "b", "c"], "c"), {
        ...steady,
        tookSeat: true,
      }),
    ).toEqual([{ cue: "join", index: 2 }]);
  });

  it("stays quiet when a reload reopens a seat you already had", () => {
    expect(roomCues(null, lobby(["a", "b"], "b"), steady)).toEqual([]);
  });

  it("plays one ripple for the newest seat when others arrive", () => {
    expect(roomCues(lobby(["a"]), lobby(["a", "b", "c"]), steady)).toEqual([
      { cue: "join", index: 2 },
    ]);
  });

  it("stays quiet on a repeated snapshot and when a seat empties", () => {
    expect(roomCues(lobby(["a", "b"]), lobby(["a", "b"]), steady)).toEqual([]);
    expect(roomCues(lobby(["a", "b"]), lobby(["a"]), steady)).toEqual([]);
  });

  it("hears a different player in the same seat count as a new seat", () => {
    expect(roomCues(lobby(["a", "b"]), lobby(["a", "c"]), steady)).toEqual([
      { cue: "join", index: 1 },
    ]);
  });

  it("starts the game once the server has moved the room on", () => {
    const before = lobby(["a", "b", "c", "d", "e"], "b", false);

    expect(roomCues(before, game(before), steady)).toEqual([{ cue: "start" }]);
    expect(roomCues(game(before), game(before), steady)).toEqual([]);
  });

  it("tells only the host that everyone is ready", () => {
    const ids = ["a", "b", "c", "d", "e"];

    expect(roomCues(lobby(ids, "a"), lobby(ids, "a", false), steady)).toEqual([
      { cue: "all-ready" },
    ]);
    expect(roomCues(lobby(ids, "b"), lobby(ids, "b", false), steady)).toEqual(
      [],
    );
  });

  it("plays only the reconnect knock on a new socket, whatever changed", () => {
    const before = lobby(["a", "b"], "a");

    expect(
      roomCues(before, game(lobby(["a", "b", "c"], "a", false)), {
        relinked: true,
        tookSeat: false,
      }),
    ).toEqual([{ cue: "reconnected" }]);
    expect(roomCues(null, before, { relinked: true, tookSeat: false })).toEqual(
      [],
    );
  });
});
