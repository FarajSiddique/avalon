import { describe, expect, it } from "vitest";
import type { Role } from "@/shared/roles";
import type { GameView } from "@/shared/views";
import { evilSeats } from "./evil-seats";

type Over = Extract<GameView["phase"], { name: "game_over" }>;

function over(roles: Record<string, Role>): Over {
  return {
    name: "game_over",
    winner: "good",
    reason: "merlin_survived",
    roles,
    assassinTargetId: null,
  };
}

const five = over({
  a: "merlin",
  b: "servant",
  c: "assassin",
  d: "servant",
  e: "minion",
});

const ten = over({
  a: "merlin",
  b: "percival",
  c: "servant",
  d: "servant",
  e: "servant",
  f: "servant",
  g: "assassin",
  h: "morgana",
  i: "mordred",
  j: "oberon",
});

describe("evilSeats", () => {
  it("is empty before the roles turn over", () => {
    expect(evilSeats(five, false)).toEqual([]);
    expect(evilSeats(ten, false)).toEqual([]);
  });

  it("is empty without a game over", () => {
    expect(evilSeats(null, true)).toEqual([]);
  });

  it("names exactly the Evil seats once the roles turn over", () => {
    expect([...evilSeats(five, true)].sort()).toEqual(["c", "e"]);
    expect([...evilSeats(ten, true)].sort()).toEqual(["g", "h", "i", "j"]);
  });
});
