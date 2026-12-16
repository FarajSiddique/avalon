import { describe, expect, it } from "vitest";
import type { GameView } from "@/shared/views";
import {
  PLAYER_IDS,
  roleViews,
  tableViews,
} from "@/components/table/table-fixtures";
import {
  choosingLine,
  proposalLine,
  stepEyebrow,
  winnerLine,
} from "./controller-words";

describe("the controller's words", () => {
  it("names the step above the action", () => {
    expect(stepEyebrow(roleViews.merlin)).toBe("For your eyes only");
    expect(stepEyebrow(tableViews.propose)).toBe("Quest 3 · Team proposal");
    expect(stepEyebrow(tableViews.vote)).toBe("Quest 3 · Team vote");
    expect(stepEyebrow(tableViews.quest)).toBe("Quest 3 · Quest cards");
  });

  it("says who is choosing a team", () => {
    const waiting: GameView = {
      ...tableViews.propose,
      leaderId: PLAYER_IDS.kay,
    };

    expect(choosingLine(waiting)).toBe("Kay is choosing a team.");
  });

  it("says who proposes which team", () => {
    expect(
      proposalLine(tableViews.vote, [PLAYER_IDS.wren, PLAYER_IDS.mira]),
    ).toBe("You propose Wren and Mira for quest 3.");
    expect(
      proposalLine({ ...tableViews.vote, leaderId: PLAYER_IDS.kay }, [
        PLAYER_IDS.kay,
        PLAYER_IDS.bram,
      ]),
    ).toBe("Kay proposes Kay and Bram for quest 3.");
  });

  it("says the winner in one line", () => {
    expect(winnerLine("good")).toEqual({ tone: "good", text: "Good wins" });
    expect(winnerLine("evil")).toEqual({ tone: "evil", text: "Evil wins" });
  });
});
