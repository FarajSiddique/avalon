import { describe, expect, it } from "vitest";
import { knownNames, nameSeparator } from "./known-names";

describe("known names on the role card", () => {
  it("keeps names that differ early as they are", () => {
    expect(knownNames(["Wren", "Wrenna", "Alexandria Smith"])).toEqual([
      { full: "Wren", shown: "Wren" },
      { full: "Wrenna", shown: "Wrenna" },
      { full: "Alexandria Smith", shown: "Alexandria Smith" },
    ]);
  });

  it("shows where names that share a long start differ", () => {
    const shown = knownNames([
      "WWWWWWWWWWWWWWWA",
      "WWWWWWWWWWWWWWWB",
      "Cora",
    ]).map((name) => name.shown);

    expect(shown).toEqual(["WWW…WA", "WWW…WB", "Cora"]);
  });

  it("compares names without case and keeps every shown name different", () => {
    const names = ["Alexandria Smith", "ALEXANDRIA SMYTH", "Alexandria Sm"];
    const shown = knownNames(names).map((name) => name.shown);

    expect(shown).toEqual(["Ale…mith", "ALE…MYTH", "Ale…m"]);
    expect(new Set(shown).size).toBe(names.length);
  });

  it("cuts names whose letters change length when lower-cased", () => {
    const shown = knownNames(["İbrahim İnanırA", "İbrahim İnanırB"]).map(
      (name) => name.shown,
    );

    expect(shown).toEqual(["İbr…rA", "İbr…rB"]);
  });

  it("reads the names as a list", () => {
    expect([0, 1, 2].map((i) => nameSeparator(i, 3))).toEqual([
      ", ",
      " and ",
      "",
    ]);
    expect([0, 1].map((i) => nameSeparator(i, 2))).toEqual([" and ", ""]);
    expect(nameSeparator(0, 1)).toBe("");
  });
});
