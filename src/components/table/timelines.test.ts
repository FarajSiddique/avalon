import { describe, expect, it } from "vitest";
import { REVEAL_GRACE_MS } from "@/shared/constants";
import {
  BIG_SCREEN_REVEAL,
  RESULT_TIMELINE,
  REVEAL_TIMELINE,
} from "./timelines";

describe("the big screen's reveal hold", () => {
  it("holds each reveal for less than the reveal grace @6-check-6", () => {
    expect(BIG_SCREEN_REVEAL.vote).toBeLessThan(REVEAL_GRACE_MS);
    expect(BIG_SCREEN_REVEAL.quest).toBeLessThan(REVEAL_GRACE_MS);
  });

  it("holds each reveal for longer than the reveal it wraps @6-check-6", () => {
    expect(BIG_SCREEN_REVEAL.vote).toBeGreaterThan(REVEAL_TIMELINE.end);
    expect(BIG_SCREEN_REVEAL.quest).toBeGreaterThan(RESULT_TIMELINE.end);
  });
});
