import { describe, expect, it } from "vitest";
import { KICKED_ROOMS_CAP, parseKickedRooms, withKickedRoom } from "./session";

describe("the kicked rooms list", () => {
  it("reads a missing, broken or foreign value as empty", () => {
    expect(parseKickedRooms(null)).toEqual([]);
    expect(parseKickedRooms("{not json")).toEqual([]);
    expect(parseKickedRooms('{"ABCD":true}')).toEqual([]);
    expect(parseKickedRooms('["ABCD",7,null,"WXYZ"]')).toEqual([
      "ABCD",
      "WXYZ",
    ]);
  });

  it("adds a room last and keeps each room once", () => {
    expect(withKickedRoom(["ABCD", "WXYZ"], "ABCD")).toEqual(["WXYZ", "ABCD"]);
  });

  it("drops the oldest room past the cap", () => {
    const full = Array.from({ length: KICKED_ROOMS_CAP }, (_, i) => `R${i}`);
    const next = withKickedRoom(full, "NEW");

    expect(next).toHaveLength(KICKED_ROOMS_CAP);
    expect(next[0]).toBe("R1");
    expect(next.at(-1)).toBe("NEW");
  });
});
