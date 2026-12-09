import { describe, expect, it } from "vitest";
import type { GameView, TurnTimeout } from "@/shared/views";
import { PLAYER_IDS as ids, tableViews } from "./table-fixtures";
import { finalLeadIn } from "./use-final-lead";

const lead: TurnTimeout = {
  kind: "lead",
  questIndex: 2,
  fromId: ids.kay,
  toId: ids.bram,
};

const over = (
  reason: "five_rejections" | "three_quests_failed",
  timeouts: Array<TurnTimeout>,
): GameView => ({
  ...tableViews.propose,
  rejections: 5,
  timeouts,
  phase: {
    name: "game_over",
    winner: "evil",
    reason,
    roles: {},
    assassinTargetId: null,
  },
});

describe("the lead that ended the game", () => {
  it("is the new lead timeout when it brought the fifth rejection", () => {
    expect(finalLeadIn(over("five_rejections", [lead]), 0)).toEqual(lead);
  });

  it("is nothing when the timeout was already known, as after a reload", () => {
    expect(finalLeadIn(over("five_rejections", [lead]), 1)).toBeNull();
  });

  it("is nothing when the fifth rejection came from a vote", () => {
    const vote: TurnTimeout = { kind: "vote", questIndex: 2, playerIds: [] };

    expect(finalLeadIn(over("five_rejections", [vote]), 0)).toBeNull();
  });

  it("is nothing when the game ended another way or is still going", () => {
    expect(finalLeadIn(over("three_quests_failed", [lead]), 0)).toBeNull();
    expect(
      finalLeadIn({ ...tableViews.propose, timeouts: [lead] }, 0),
    ).toBeNull();
  });
});
