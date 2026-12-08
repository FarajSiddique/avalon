import { describe, expect, it } from "vitest";
import { cardsFromKey, cardsKey, failLine, questCards } from "./quest-cards";
import { cardTurns, RESULT_TIMELINE } from "./timelines";

describe("questCards", () => {
  it("rebuilds the team's cards from the Fail count", () => {
    const cards = questCards("ABCD", 1, { teamSize: 3, failCount: 1 });

    expect(cards).toHaveLength(3);
    expect(cards.filter((card) => card === "fail")).toHaveLength(1);
  });

  it("lays them in the same order on every phone", () => {
    const quest = { teamSize: 5, failCount: 2 };

    expect(questCards("ABCD", 3, quest)).toEqual(questCards("ABCD", 3, quest));
  });

  it("does not always put the Fail cards first", () => {
    const orders = new Set(
      ["ABCD", "WXYZ", "KLMN", "PQRS", "EFGH", "TUVW"].flatMap((code) =>
        [0, 1, 2, 3, 4].map((index) =>
          questCards(code, index, { teamSize: 3, failCount: 1 }).join(","),
        ),
      ),
    );

    expect(orders.size).toBe(3);
  });

  it("has no Fail card when none was played", () => {
    expect(questCards("ABCD", 0, { teamSize: 2, failCount: 0 })).toEqual([
      "success",
      "success",
    ]);
  });

  it("goes to a short key and back", () => {
    const cards = questCards("ABCD", 2, { teamSize: 4, failCount: 2 });

    expect(cardsFromKey(cardsKey(cards))).toEqual(cards);
    expect(cardsFromKey(cardsKey(null))).toBeNull();
  });
});

describe("failLine", () => {
  it("says how many Fail cards were played", () => {
    expect(failLine(0)).toBe("No Fail cards were played.");
    expect(failLine(1)).toBe("1 Fail card was played.");
    expect(failLine(2)).toBe("2 Fail cards were played.");
  });
});

describe("cardTurns", () => {
  it("turns three cards as the timeline says", () => {
    expect(cardTurns(3)).toEqual([...RESULT_TIMELINE.turns]);
  });

  it("keeps the held breath before the last card, for any team", () => {
    for (const count of [2, 3, 4, 5]) {
      const turns = cardTurns(count);

      expect(turns).toHaveLength(count);
      expect(turns.at(-1)).toBe(1700);
      expect(turns.at(-2)).toBeLessThanOrEqual(1300);
      expect([...turns].sort((a, b) => a - b)).toEqual(turns);
      expect(turns.at(-1)).toBeLessThan(RESULT_TIMELINE.outcome);
    }
  });
});
