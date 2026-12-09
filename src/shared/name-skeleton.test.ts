import { describe, expect, it } from "vitest";
import { nameSkeleton } from "./name-skeleton";

describe("nameSkeleton", () => {
  it.each([
    ["Alice ", "alice"],
    ["White Cloak", "White Clоak"],
    ["white cloαk", "White Cloak"],
    ["José", "Jose"],
    ["Анна", "Anna"],
    ["Ｗren", "Wren"],
    ["Mira Vale", "miravale"],
  ])("reads %j and %j as the same name", (a, b) => {
    expect(nameSkeleton(a)).toBe(nameSkeleton(b));
  });

  it.each([
    ["Иван", "Ivan"],
    ["Ansel", "Ansei"],
    ["Ωmega", "Omega"],
  ])("tells %j and %j apart", (a, b) => {
    expect(nameSkeleton(a)).not.toBe(nameSkeleton(b));
  });
});
