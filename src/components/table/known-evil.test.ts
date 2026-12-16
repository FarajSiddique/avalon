import { describe, expect, it } from "vitest";
import { ROLES } from "@/shared/roles";
import type { GameView } from "@/shared/views";
import { knownEvilIds } from "./known-evil";

function you(over: Partial<GameView["you"]>): GameView["you"] {
  return {
    id: "me",
    isHost: false,
    screenRequests: [],
    role: "servant",
    alignment: ROLES.servant.alignment,
    knowledge: { kind: "none" },
    ladyResults: [],
    ...over,
  };
}

function known(over: Partial<GameView["you"]>): Array<string> {
  return [...knownEvilIds(you(over))].toSorted();
}

describe("knownEvilIds", () => {
  it("gives Merlin exactly the Evil players the server sent", () => {
    expect(
      known({
        role: "merlin",
        knowledge: { kind: "merlin", evilIds: ["b", "a"] },
      }),
    ).toEqual(["a", "b"]);
  });

  it("gives an Evil player their allies and never their own seat", () => {
    expect(
      known({
        role: "assassin",
        knowledge: { kind: "evil", allyIds: ["c", "me"] },
      }),
    ).toEqual(["c"]);
  });

  it("never marks Percival's candidates", () => {
    expect(
      known({
        role: "percival",
        knowledge: { kind: "percival", merlinCandidateIds: ["m", "n"] },
      }),
    ).toEqual([]);
  });

  it("marks a Lady answer of Evil and nothing for Good", () => {
    expect(
      known({
        ladyResults: [
          { playerId: "g", alignment: "good" },
          { playerId: "e", alignment: "evil" },
        ],
      }),
    ).toEqual(["e"]);
  });

  it("joins what a role knows with what the Lady showed, once each", () => {
    expect(
      known({
        role: "merlin",
        knowledge: { kind: "merlin", evilIds: ["e"] },
        ladyResults: [
          { playerId: "e", alignment: "evil" },
          { playerId: "f", alignment: "evil" },
        ],
      }),
    ).toEqual(["e", "f"]);
  });
});
