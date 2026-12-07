import { describe, expect, it } from "vitest";
import type { Role } from "@/shared/roles";
import type { Knowledge, PlayerId } from "@/shared/views";
import { knowledgeFor } from "./knowledge";
import type { GameState } from "./state";

/** A game whose seats are the letters a, b, c... holding these roles. */
function seated(roles: Array<Role>): GameState {
  const seats = roles.map((role, i): [PlayerId, Role] => [
    String.fromCodePoint(97 + i),
    role,
  ]);

  return {
    playerIds: seats.map(([id]) => id),
    roles: Object.fromEntries(seats),
    settings: { optionalRoles: [], ladyOfTheLake: false },
    questIndex: 0,
    leaderIndex: 0,
    rejections: 0,
    quests: [],
    proposals: [],
    phase: { name: "role_reveal", confirmedIds: [] },
    lady: null,
    ladyResults: {},
  };
}

// Ten seats with every optional role: a Merlin, b Assassin, c Percival,
// d Morgana, e Servant, f Mordred, g Servant, h Oberon, i Servant, j Servant.
const full = seated([
  "merlin",
  "assassin",
  "percival",
  "morgana",
  "servant",
  "mordred",
  "servant",
  "oberon",
  "servant",
  "servant",
]);

// Five seats, no options: a Merlin, b Minion, c Servant, d Assassin, e Servant.
const basic = seated(["merlin", "minion", "servant", "assassin", "servant"]);

describe("knowledgeFor, the knowledge matrix", () => {
  it.each<[string, GameState, string, Knowledge]>([
    // Merlin sees Evil without Mordred, Oberon included.
    ["Merlin", full, "a", { kind: "merlin", evilIds: ["b", "d", "h"] }],
    ["Merlin, no options", basic, "a", { kind: "merlin", evilIds: ["b", "d"] }],
    // Percival sees Merlin and Morgana in seat order.
    [
      "Percival",
      full,
      "c",
      { kind: "percival", merlinCandidateIds: ["a", "d"] },
    ],
    ["Loyal Servant", full, "e", { kind: "none" }],
    // Evil roles see each other, never Oberon, never themselves.
    ["Assassin", full, "b", { kind: "evil", allyIds: ["d", "f"] }],
    ["Morgana", full, "d", { kind: "evil", allyIds: ["b", "f"] }],
    ["Mordred", full, "f", { kind: "evil", allyIds: ["b", "d"] }],
    ["Minion of Mordred", basic, "b", { kind: "evil", allyIds: ["d"] }],
    ["Assassin, no options", basic, "d", { kind: "evil", allyIds: ["b"] }],
    ["Oberon", full, "h", { kind: "none" }],
  ])("%s", (_, state, viewer, expected) => {
    expect(knowledgeFor(state, viewer)).toEqual(expected);
  });

  it("gives Percival only Merlin when Morgana is not in the game", () => {
    const state = seated([
      "percival",
      "servant",
      "merlin",
      "assassin",
      "minion",
    ]);

    expect(knowledgeFor(state, "a")).toEqual({
      kind: "percival",
      merlinCandidateIds: ["c"],
    });
  });

  it("gives nothing to a stranger", () => {
    expect(knowledgeFor(full, "zz")).toEqual({ kind: "none" });
  });
});
