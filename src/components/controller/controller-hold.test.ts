import { describe, expect, it } from "vitest";
import type { GameView } from "@/shared/views";
import {
  assassinationView,
  endingView,
  PLAYER_IDS,
  tableViews,
} from "@/components/table/table-fixtures";
import {
  BIG_SCREEN_REVEAL,
  ENDING_BRANCH,
  ENDING_OPENING,
  SHORT_ENDING,
} from "@/components/table/timelines";
import {
  controllerHold,
  firstHold,
  heldStep,
  questResultLine,
  revealNews,
  voteResultLine,
  type ControllerHold,
} from "./controller-hold";

const ARRIVED = 50_000;

function held(before: GameView, after: GameView, link = 1): ControllerHold {
  return controllerHold(firstHold(before, 1), after, link, ARRIVED);
}

const vote = tableViews.vote;
const approved = tableViews.reveal;

function rejectedFifth(): GameView {
  const record = {
    questIndex: 2,
    leaderId: PLAYER_IDS.wren,
    team: [PLAYER_IDS.wren, PLAYER_IDS.mira, PLAYER_IDS.bram],
    votes: Object.fromEntries(
      vote.players.map(
        (p) => [p.id, p.id === PLAYER_IDS.wren ? "approve" : "reject"] as const,
      ),
    ),
    approved: false,
  };

  return {
    ...vote,
    rejections: 5,
    proposals: [...vote.proposals, record],
    phase: {
      name: "game_over",
      winner: "evil",
      reason: "five_rejections",
      roles: {},
      assassinTargetId: null,
    },
  };
}

function leadTimedOut(): GameView {
  const propose = tableViews.propose;

  return {
    ...propose,
    leaderId: PLAYER_IDS.ansel,
    rejections: propose.rejections + 1,
    timeouts: [
      {
        kind: "lead",
        questIndex: propose.questIndex,
        fromId: PLAYER_IDS.wren,
        toId: PLAYER_IDS.ansel,
      },
    ],
    phase: { name: "team_building", teamSize: 3, draftIds: [] },
  };
}

describe("the controller's reveal hold", () => {
  it("holds a vote for the big screen's vote reveal, then shows its result line @6-check-7", () => {
    const hold = held(vote, approved);

    expect(hold.until).toBe(ARRIVED + BIG_SCREEN_REVEAL.vote);
    expect(heldStep(hold, approved, ARRIVED)).toEqual({
      holding: true,
      reveal: "vote",
      result: null,
    });
    expect(
      heldStep(hold, approved, ARRIVED + BIG_SCREEN_REVEAL.vote - 1).result,
    ).toBeNull();
    expect(heldStep(hold, approved, ARRIVED + BIG_SCREEN_REVEAL.vote)).toEqual({
      holding: false,
      reveal: null,
      result: { tone: "approve", text: "Team approved, 5 to 2" },
    });
  });

  it("holds a quest for the big screen's quest reveal, then shows its result line @6-check-7", () => {
    const hold = held(tableViews.quest, tableViews.result);

    expect(hold.until).toBe(ARRIVED + BIG_SCREEN_REVEAL.quest);
    expect(
      heldStep(hold, tableViews.result, ARRIVED + BIG_SCREEN_REVEAL.quest - 1),
    ).toMatchObject({ holding: true, reveal: "quest", result: null });
    expect(
      heldStep(hold, tableViews.result, ARRIVED + BIG_SCREEN_REVEAL.quest)
        .result,
    ).toEqual({ tone: "fail", text: "Quest failed, 1 Fail" });
  });

  it("holds the ending for the whole script after an assassination", () => {
    const over = endingView("hit");
    const hold = held(assassinationView(), over);

    expect(hold.until - ARRIVED).toBe(
      ENDING_OPENING.strike + ENDING_BRANCH.end,
    );
    expect(hold.until - ARRIVED).toBe(5500);
    expect(heldStep(hold, over, ARRIVED + 5499)).toMatchObject({
      holding: true,
      reveal: "ending",
    });
    expect(heldStep(hold, over, ARRIVED + 5500).holding).toBe(false);
  });

  it("holds the vote and then the short ending when the fifth team is rejected", () => {
    const over = rejectedFifth();
    const hold = held(vote, over);

    expect(hold.until - ARRIVED).toBe(
      BIG_SCREEN_REVEAL.vote + SHORT_ENDING.end,
    );
    expect(heldStep(hold, over, hold.until).result).toEqual({
      tone: "reject",
      text: "Team rejected, 1 to 6",
    });
  });

  it("holds nothing for a lead that times out, and says so at once", () => {
    const passed = leadTimedOut();
    const hold = held(tableViews.propose, passed);

    expect(hold.until).toBe(0);
    expect(heldStep(hold, passed, ARRIVED)).toEqual({
      holding: false,
      reveal: null,
      result: {
        tone: "lead",
        text: "Time ran out: your lead passed to Ansel.",
      },
    });
  });

  it("holds nothing for the Lady's public line", () => {
    const before: GameView = {
      ...tableViews.propose,
      ladyHolderId: PLAYER_IDS.mira,
      phase: {
        name: "lady",
        holderId: PLAYER_IDS.mira,
        eligibleIds: [PLAYER_IDS.kay],
      },
    };
    const after: GameView = {
      ...tableViews.propose,
      ladyHolderId: PLAYER_IDS.kay,
      ladyLog: [{ holderId: PLAYER_IDS.mira, targetId: PLAYER_IDS.kay }],
    };

    expect(revealNews(before, after).length).toBe(0);
    expect(heldStep(held(before, after), after, ARRIVED)).toEqual({
      holding: false,
      reveal: null,
      result: null,
    });
  });

  it("holds nothing on a first view", () => {
    const hold = firstHold(approved, 1);

    expect(heldStep(hold, approved, 0)).toEqual({
      holding: false,
      reveal: null,
      result: null,
    });
  });

  it("holds nothing on a reconnect, even when a result came in meanwhile", () => {
    const hold = held(vote, approved, 2);

    expect(hold.until).toBe(0);
    expect(heldStep(hold, approved, ARRIVED)).toEqual({
      holding: false,
      reveal: null,
      result: null,
    });
  });

  it("queues a second reveal behind the first, as the big screen does", () => {
    const first = held(vote, approved);
    const second = controllerHold(
      { ...first, seen: tableViews.quest },
      tableViews.result,
      1,
      ARRIVED + 1000,
    );

    expect(second.until).toBe(
      ARRIVED + BIG_SCREEN_REVEAL.vote + BIG_SCREEN_REVEAL.quest,
    );
  });

  it("remembers the view from before the hold, and keeps it through a queued reveal", () => {
    const first = held(vote, approved);
    const second = controllerHold(first, tableViews.result, 1, ARRIVED + 1000);
    const later = controllerHold(
      first,
      tableViews.result,
      1,
      first.until + 1000,
    );

    expect(firstHold(vote, 1).before).toBeNull();
    expect(first.before).toBe(vote);
    expect(second.before).toBe(vote);
    expect(later.before).toBe(approved);
  });

  it("keeps the view from before the hold when an update without news arrives", () => {
    const first = held(vote, approved);

    expect(
      controllerHold(first, tableViews.quest, 1, ARRIVED + 1000).before,
    ).toBe(vote);
  });

  it("drops the result line when the next step starts", () => {
    const hold = held(vote, approved);
    const next: GameView = {
      ...tableViews.result,
      proposals: approved.proposals,
    };
    const moved = controllerHold(hold, next, 1, ARRIVED + 9000);

    expect(heldStep(moved, next, ARRIVED + 9000).result).toBeNull();
  });

  it("keeps the Lady's answer for the holder, across a reconnect too", () => {
    const after: GameView = {
      ...tableViews.propose,
      you: {
        ...tableViews.propose.you,
        ladyResults: [{ playerId: PLAYER_IDS.kay, alignment: "evil" }],
      },
    };

    expect(held(tableViews.propose, after).answer).toEqual({
      targetId: PLAYER_IDS.kay,
      alignment: "evil",
    });
    expect(held(tableViews.propose, after, 2).answer).toEqual({
      targetId: PLAYER_IDS.kay,
      alignment: "evil",
    });
  });
});

describe("the controller's result lines", () => {
  it("count the votes for and against", () => {
    const record = approved.proposals.at(-1);

    if (!record) {
      throw new Error("The fixture has no vote");
    }

    expect(voteResultLine(record)).toEqual({
      tone: "approve",
      text: "Team approved, 5 to 2",
    });
  });

  it("count the Fail cards of a quest", () => {
    const quest = { teamSize: 3, failsRequired: 1 as const };

    expect(
      questResultLine({ ...quest, status: "success", failCount: 0 }),
    ).toEqual({ tone: "success", text: "Quest succeeded, no Fails" });
    expect(questResultLine({ ...quest, status: "fail", failCount: 1 })).toEqual(
      { tone: "fail", text: "Quest failed, 1 Fail" },
    );
    expect(questResultLine({ ...quest, status: "fail", failCount: 2 })).toEqual(
      { tone: "fail", text: "Quest failed, 2 Fails" },
    );
    expect(
      questResultLine({
        teamSize: 4,
        failsRequired: 2,
        status: "success",
        failCount: 1,
      }),
    ).toEqual({ tone: "success", text: "Quest succeeded, 1 Fail" });
  });
});
