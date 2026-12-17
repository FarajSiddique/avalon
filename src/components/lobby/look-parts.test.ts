import { describe, expect, it } from "vitest";
import { DEFAULT_AVATAR } from "@/shared/avatar";
import { LOOK_PARTS, PART_LABELS, nextPart, withChange } from "./look-parts";

describe("LOOK_PARTS", () => {
  it("lists every part of a look once, skin first and body last", () => {
    expect(LOOK_PARTS).toEqual(["skin", "headwear", "cloak", "emblem", "body"]);
    expect([...LOOK_PARTS].sort()).toEqual(Object.keys(DEFAULT_AVATAR).sort());
    expect([...LOOK_PARTS].sort()).toEqual(Object.keys(PART_LABELS).sort());
  });
});

describe("withChange", () => {
  it("changes one part and keeps every other choice", () => {
    const look = { ...DEFAULT_AVATAR, cloak: "white" as const };

    expect(withChange(look, "headwear", "wizard")).toEqual({
      ...look,
      headwear: "wizard",
    });
    expect(look.headwear).toBe(DEFAULT_AVATAR.headwear);
  });
});

describe("nextPart", () => {
  it("moves between parts with the arrow keys, Home and End, wrapping round", () => {
    expect(nextPart("skin", "ArrowRight")).toBe("headwear");
    expect(nextPart("skin", "ArrowLeft")).toBe("body");
    expect(nextPart("body", "ArrowRight")).toBe("skin");
    expect(nextPart("cloak", "Home")).toBe("skin");
    expect(nextPart("cloak", "End")).toBe("body");
    expect(nextPart("cloak", "Enter")).toBeNull();
  });
});
