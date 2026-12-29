import { describe, expect, it } from "vitest";
import { DEFAULT_AVATAR } from "./avatar";
import { hostChangeNotice, listNames, startBlockerMessages } from "./copy";
import type { GameView, LobbyView, RoomView, SeatView } from "./views";

const NAMES = ["Wren", "Sam", "Ansel"] as const;

function seats(host: string): Array<SeatView> {
  return NAMES.map((name) => ({
    id: name.toLowerCase(),
    name,
    isHost: name === host,
    connected: true,
    ready: false,
    avatar: DEFAULT_AVATAR,
  }));
}

function lobby(host: string, viewer: string): LobbyView {
  return {
    stage: "lobby",
    code: "BCDF",
    players: seats(host),
    settings: { optionalRoles: [], ladyOfTheLake: false, turnTimer: null },
    bigScreen: false,
    you: {
      id: viewer.toLowerCase(),
      isHost: host === viewer,
      screenRequests: [],
    },
    startBlockers: [],
    endedEarlyBy: null,
  };
}

function game(host: string, viewer: string): GameView {
  return {
    stage: "game",
    code: "BCDF",
    players: seats(host),
    settings: { optionalRoles: [], ladyOfTheLake: false, turnTimer: null },
    bigScreen: false,
    you: {
      id: viewer.toLowerCase(),
      isHost: host === viewer,
      screenRequests: [],
      role: "servant",
      alignment: "good",
      knowledge: { kind: "none" },
      ladyResults: [],
    },
    quests: [],
    questIndex: 0,
    leaderId: "wren",
    rejections: 0,
    score: { good: 0, evil: 0 },
    phase: { name: "role_reveal", confirmedIds: [], youConfirmed: false },
    proposals: [],
    ladyHolderId: null,
    ladyLog: [],
    timeouts: [],
    turn: null,
  };
}

describe("hostChangeNotice", () => {
  const cases: Array<[string, RoomView | null, RoomView, string | null]> = [
    ["no earlier view", null, lobby("Wren", "Sam"), null],
    ["the same host", lobby("Wren", "Sam"), lobby("Wren", "Sam"), null],
    [
      "you became host",
      lobby("Wren", "Sam"),
      lobby("Sam", "Sam"),
      "You are now the host",
    ],
    [
      "someone else became host",
      lobby("Wren", "Ansel"),
      lobby("Sam", "Ansel"),
      "Sam is now the host",
    ],
    [
      "the old host sees the new one",
      lobby("Wren", "Wren"),
      lobby("Sam", "Wren"),
      "Sam is now the host",
    ],
    [
      "from the lobby into a game",
      lobby("Wren", "Ansel"),
      game("Sam", "Ansel"),
      "Sam is now the host",
    ],
  ];

  it.each(cases)("%s", (_label, before, after, expected) => {
    expect(hostChangeNotice(before, after)).toBe(expected);
  });
});

function awayLobby(viewer: string, away: Array<string>): LobbyView {
  return {
    ...lobby("Wren", viewer),
    startBlockers: [
      { kind: "disconnected", playerIds: away.map((n) => n.toLowerCase()) },
    ],
  };
}

describe("listNames", () => {
  it("joins a list the way a sentence does", () => {
    expect(listNames([])).toBe("");
    expect(listNames(["Wren"])).toBe("Wren");
    expect(listNames(["Wren", "Sam"])).toBe("Wren and Sam");
    expect(listNames(["Wren", "Sam", "Ansel"])).toBe("Wren, Sam and Ansel");
  });
});

describe("startBlockerMessages for away seats", () => {
  const cases: Array<[string, LobbyView, string]> = [
    [
      "the host, one seat away",
      awayLobby("Wren", ["Sam"]),
      "Sam is away. Wait for them, or remove them to start.",
    ],
    [
      "the host, two seats away",
      awayLobby("Wren", ["Sam", "Ansel"]),
      "Sam and Ansel are away. Wait for them, or remove them to start.",
    ],
    ["a guest, one seat away", awayLobby("Ansel", ["Sam"]), "Sam is away."],
    [
      "a guest, two seats away",
      awayLobby("Ansel", ["Sam", "Wren"]),
      "Sam and Wren are away.",
    ],
  ];

  it.each(cases)("%s", (_label, view, expected) => {
    expect(startBlockerMessages(view)).toEqual([expected]);
  });
});
