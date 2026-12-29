import { describe, expect, it } from "vitest";
import { DEFAULT_AVATAR } from "@/shared/avatar";
import type { WatchLobbyView } from "@/shared/views";
import { joinLink, lobbyLines, waitingTitle } from "./watch-words";

function seat(
  id: string,
  name: string,
  extra: Partial<WatchLobbyView["players"][number]> = {},
) {
  return {
    id,
    name,
    isHost: false,
    connected: true,
    ready: false,
    avatar: DEFAULT_AVATAR,
    ...extra,
  };
}

const lobby: WatchLobbyView = {
  stage: "watch",
  code: "KNGT",
  players: [seat("a", "Wren", { isHost: true }), seat("b", "Ansel")],
  settings: { optionalRoles: [], ladyOfTheLake: false, turnTimer: null },
  startBlockers: [],
  endedEarlyBy: null,
  game: null,
};

describe("the big screen's words", () => {
  it("names a screen by the id it was given", () => {
    expect(waitingTitle("47")).toBe("Big screen 47");
  });

  it("builds the join link from the page's own origin", () => {
    expect(joinLink("https://avalononline.app", "KNGT")).toBe(
      "https://avalononline.app/room/KNGT",
    );
    expect(joinLink("http://localhost:4173", "KNGT")).toBe(
      "http://localhost:4173/room/KNGT",
    );
  });

  it("says how many more players are needed", () => {
    expect(
      lobbyLines({
        ...lobby,
        startBlockers: [{ kind: "too_few_players", needed: 2 }],
      }),
    ).toEqual(["Waiting for 2 more players."]);
    expect(
      lobbyLines({
        ...lobby,
        startBlockers: [{ kind: "too_few_players", needed: 1 }],
      }),
    ).toEqual(["Waiting for 1 more player."]);
  });

  it("names who is not ready, and never offers the host's removal", () => {
    expect(
      lobbyLines({
        ...lobby,
        startBlockers: [
          { kind: "not_ready", playerIds: ["b"] },
          { kind: "disconnected", playerIds: ["b"] },
        ],
      }),
    ).toEqual(["Waiting for Ansel to ready up.", "Ansel is away."]);
  });

  it("says the table is ready, naming the host, when nothing blocks the start", () => {
    expect(lobbyLines(lobby)).toEqual([
      "Everyone is here and ready. Wren can start the game.",
    ]);
  });
});
