import { describe, expect, it } from "vitest";
import { countCue } from "./use-count-cues";

describe("countCue", () => {
  const was = { count: 2, link: 1 };

  it("plays the rising cue when the count goes up and the falling one when it goes down", () => {
    expect(countCue(was, { count: 3, link: 1 }, "away", "back")).toBe("away");
    expect(countCue(was, { count: 1, link: 1 }, "away", "back")).toBe("back");
  });

  it("stays quiet when nothing changed or the falling cue is not wanted", () => {
    expect(countCue(was, was, "vote-in", null)).toBeNull();
    expect(countCue(was, { count: 0, link: 1 }, "vote-in", null)).toBeNull();
  });

  it("adopts a count that arrives on a new socket without a sound", () => {
    expect(countCue(was, { count: 5, link: 2 }, "card-in", null)).toBeNull();
    expect(countCue(was, { count: 0, link: 2 }, "away", "back")).toBeNull();
  });
});
