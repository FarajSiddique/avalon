import { describe, expect, it } from "vitest";
import { proposal, quests, seat, SEATS, table } from "./watch-fixtures";
import {
  endingLine,
  ladyNotice,
  ladyNoticeLine,
  leadNotice,
  leadNoticeWords,
  stepWords,
  voteTimeoutLine,
  waitingLine,
  watchTimerLabel,
} from "./watch-game-words";

const AWAY = SEATS.map((s) => (s.name === "Kay" ? seat("Kay", false) : s));

function texts(view: ReturnType<typeof table>): Array<string> {
  return stepWords(view).lines.map((line) => line.text);
}

describe("the big screen's words", () => {
  it("sends everyone to their phone for their role, and counts who is ready", () => {
    const view = table(
      { name: "role_reveal", confirmedIds: ["wren", "ansel", "bram"] },
      {},
      AWAY,
    );
    const words = stepWords(view);

    expect(words.title).toBe("Look at your phone.");
    expect(texts(view)).toEqual([
      "3 of 5 ready",
      "Waiting for Kay (away) and Cora.",
    ]);
  });

  it("names the leader and the size of the team", () => {
    const view = table({
      name: "team_building",
      teamSize: 3,
      draftIds: ["wren"],
    });

    expect(stepWords(view).title).toBe("Kay is choosing a team of 3.");
    expect(texts(view)).toEqual([
      "Chosen so far: Wren.",
      "1 of 3 chosen",
      "Waiting for Kay.",
    ]);
    expect(stepWords(view).lead).toBe("Kay leads. Next: Ansel, then Bram.");
  });

  it("names an away seat in the waiting line", () => {
    const view = table(
      { name: "team_building", teamSize: 2, draftIds: [] },
      {},
      AWAY,
    );

    expect(texts(view)).toContain("Waiting for Kay (away).");
    expect(waitingLine({ players: AWAY }, ["kay", "cora"])).toBe(
      "Waiting for Kay (away) and Cora.",
    );
  });

  it("counts the votes in without saying any of them", () => {
    const view = table({
      name: "team_vote",
      teamIds: ["wren", "kay"],
      votedIds: ["wren", "ansel"],
    });

    expect(texts(view)).toEqual([
      "Kay proposes Wren and Kay for quest 1.",
      "2 of 5 have voted.",
      "Waiting for Kay, Bram and Cora.",
      "Votes stay hidden until everyone has voted, then all show at once.",
    ]);
  });

  it("counts the quest cards and never says who played", () => {
    const view = table({
      name: "quest",
      teamIds: ["wren", "kay"],
      playedCount: 1,
    });

    expect(texts(view)).toEqual([
      "On the quest: Wren and Kay.",
      "1 of 2 cards played",
      "Waiting for 1 card.",
      "The cards are shuffled before they turn, so nobody learns whose was whose.",
    ]);
  });

  it("says who holds the Lady, then the public line after she is used", () => {
    const lady = table(
      { name: "lady", holderId: "wren", eligibleIds: ["kay"] },
      { quests: quests(["success", "fail"]) },
    );

    expect(texts(lady)[0]).toBe(
      "Wren holds the Lady of the Lake and is choosing who to examine.",
    );

    const after = table(
      { name: "team_building", teamSize: 2, draftIds: [] },
      {
        quests: quests(["success", "fail"]),
        ladyLog: [{ holderId: "wren", targetId: "kay" }],
        ladyHolderId: "kay",
        proposals: [proposal(0, true), proposal(1, true)],
      },
    );
    const entry = ladyNotice(after.game);

    expect(entry).toEqual({ holderId: "wren", targetId: "kay" });
    expect(entry && ladyNoticeLine(after, entry)).toBe(
      "Wren examined Kay. Only Wren knows the answer.",
    );

    const rejected = table(
      { name: "team_building", teamSize: 2, draftIds: [] },
      {
        ...after.game,
        proposals: [...after.game.proposals, proposal(2, false)],
      },
    );

    expect(ladyNotice(rejected.game)).toBeNull();
  });

  it("never names the Assassin while they choose", () => {
    const view = table({ name: "assassination" });
    const words = stepWords(view);

    expect(words.title).toBe("The Assassin is choosing.");
    expect(JSON.stringify(words)).not.toMatch(/Wren|Kay|Ansel|Bram|Cora/);
  });

  it("counts down for the whole room", () => {
    expect(
      watchTimerLabel({ players: SEATS }, "team_building", "kay", 40),
    ).toBe("for Kay to choose a team");
    expect(watchTimerLabel({ players: SEATS }, "team_vote", "kay", 40)).toBe(
      "until votes close",
    );
    expect(watchTimerLabel({ players: SEATS }, "quest", "kay", 8)).toBe(
      "Last 10 seconds",
    );
    expect(watchTimerLabel({ players: SEATS }, "quest", "kay", 0)).toBe(
      "Time's up",
    );
  });

  it("tells the room a lead timed out while the new leader chooses", () => {
    const view = table(
      { name: "team_building", teamSize: 2, draftIds: [] },
      {
        leaderId: "ansel",
        rejections: 2,
        timeouts: [
          { kind: "lead", questIndex: 0, fromId: "kay", toId: "ansel" },
        ],
      },
    );
    const timeout = leadNotice(view.game);

    expect(timeout && leadNoticeWords(view, timeout, 2)).toEqual({
      line: "Time ran out: Kay's lead passed to Ansel.",
      detail: "That counts as a rejection (2 of 5).",
    });
    expect(voteTimeoutLine({ players: SEATS }, ["cora", "kay"])).toBe(
      "Time ran out: Kay and Cora counted as Approve.",
    );
  });

  it("still explains the lead that timed out when it was the fifth rejection", () => {
    const over = {
      name: "game_over",
      winner: "evil",
      reason: "five_rejections",
      roles: {},
      assassinTargetId: null,
    } as const;
    const lead = {
      kind: "lead",
      questIndex: 0,
      fromId: "kay",
      toId: "ansel",
    } as const;
    const view = table(over, {
      leaderId: "ansel",
      rejections: 5,
      timeouts: [lead],
    });
    const timeout = leadNotice(view.game);

    expect(timeout && leadNoticeWords(view, timeout, 5)).toEqual({
      line: "Time ran out: Kay's lead passed to Ansel.",
      detail: "That was the fifth rejection.",
    });

    const votedOut = table(over, {
      leaderId: "bram",
      rejections: 5,
      timeouts: [lead],
      proposals: [proposal(0, false)],
    });

    expect(leadNotice(votedOut.game)).toBeNull();
  });

  it("opens the ending the same way for a hit and a miss", () => {
    const roles = {
      wren: "merlin",
      kay: "assassin",
      ansel: "servant",
      bram: "minion",
      cora: "percival",
    } as const;
    const hit = {
      name: "game_over",
      winner: "evil",
      reason: "merlin_assassinated",
      roles,
      assassinTargetId: "wren",
    } as const;
    const miss = { ...hit, winner: "good", reason: "merlin_survived" } as const;
    const seated = { players: SEATS };
    const opening = { struck: false, merlin: false };

    expect(endingLine(seated, hit, opening)).toBe("Kay names Wren.");
    expect(endingLine(seated, miss, opening)).toBe("Kay names Wren.");
    expect(endingLine(seated, hit, { struck: true, merlin: true })).toBe(
      "Merlin is found.",
    );
    expect(
      endingLine(
        seated,
        { ...miss, assassinTargetId: "cora" },
        { struck: true, merlin: true },
      ),
    ).toBe("Wren was Merlin.");
  });
});
