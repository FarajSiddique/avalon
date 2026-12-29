import { describe, expect, it } from "vitest";
import { questsSummary } from "./summaries";

describe("the closed Quests row", () => {
  it("gives the score and how close the table is to five rejected teams", () => {
    expect(questsSummary({ score: { good: 1, evil: 2 }, rejections: 4 })).toBe(
      "Good 1, Evil 2 · 4 of 5 rejected",
    );
  });
});
