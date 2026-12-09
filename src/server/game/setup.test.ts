import { describe, expect, it } from "vitest";
import type { PlayerCount } from "@/shared/constants";
import type { OptionalRole, Role } from "@/shared/roles";
import { rolesFor, settingsBlockers } from "./setup";

function settings(optionalRoles: Array<OptionalRole>) {
  return { optionalRoles, ladyOfTheLake: false, turnTimer: null };
}

describe("rolesFor", () => {
  it.each<[PlayerCount, Array<OptionalRole>, Array<Role>]>([
    [5, [], ["merlin", "servant", "servant", "assassin", "minion"]],
    [
      6,
      ["percival", "morgana"],
      ["merlin", "percival", "servant", "servant", "assassin", "morgana"],
    ],
    [
      7,
      ["oberon"],
      [
        "merlin",
        "servant",
        "servant",
        "servant",
        "assassin",
        "oberon",
        "minion",
      ],
    ],
    [
      10,
      ["percival", "morgana", "mordred", "oberon"],
      [
        "merlin",
        "percival",
        "servant",
        "servant",
        "servant",
        "servant",
        "assassin",
        "morgana",
        "mordred",
        "oberon",
      ],
    ],
  ])("%i players with %j", (count, optional, roles) => {
    expect(rolesFor(count, settings(optional))).toEqual(roles);
  });

  it("throws on more Evil roles than Evil seats", () => {
    expect(() => rolesFor(5, settings(["morgana", "mordred"]))).toThrow();
  });
});

describe("settingsBlockers", () => {
  it("is empty when the settings fit the seats", () => {
    expect(
      settingsBlockers(5, {
        optionalRoles: ["percival"],
        ladyOfTheLake: true,
        turnTimer: null,
      }),
    ).toEqual([]);
  });

  it("blocks too many Evil roles for the seats", () => {
    expect(
      settingsBlockers(6, {
        optionalRoles: ["morgana", "mordred"],
        ladyOfTheLake: false,
        turnTimer: null,
      }),
    ).toEqual([{ kind: "too_many_evil_roles", allowed: 2 }]);
  });

  it("never blocks on a settings hint", () => {
    expect(
      settingsBlockers(5, {
        optionalRoles: ["morgana"],
        ladyOfTheLake: true,
        turnTimer: null,
      }),
    ).toEqual([]);
  });
});
