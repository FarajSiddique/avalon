import { describe, expect, it } from "vitest";
import type { TurnTimer } from "@/shared/constants";
import type { GameView } from "@/shared/views";
import { PLAYER_IDS as ids, tableViews } from "./table-fixtures";
import {
  announceLine,
  cardsPlayedLine,
  cardsWaitingLine,
  clockText,
  countdownTitle,
  leadHistoryLine,
  leadNotice,
  longTimer,
  shortTimer,
  timerLabel,
  timerStage,
  voteTimeoutLine,
} from "./timer-words";

const view: GameView = { ...tableViews.propose, leaderId: ids.kay };

describe("the timer setting words", () => {
  it("names every choice short and long", () => {
    const all: Array<TurnTimer> = [null, 30, 60, 90, 120];

    expect(all.map((t) => shortTimer(t))).toEqual([
      "Off",
      "30s",
      "60s",
      "90s",
      "2 min",
    ]);
    expect(longTimer(120)).toBe("2 minutes");
    expect(longTimer(null)).toBe("Off");
  });
});

describe("the countdown", () => {
  it("rounds up to whole seconds and never goes below zero", () => {
    expect(clockText(41.2)).toBe("0:42");
    expect(clockText(90)).toBe("1:30");
    expect(clockText(-3)).toBe("0:00");
  });

  it("switches to the last stage at ten seconds and to zero at the end", () => {
    expect(timerStage(10.5)).toBe("running");
    expect(timerStage(10)).toBe("last");
    expect(timerStage(0)).toBe("zero");
  });

  it("labels the bar for the player acting and for everyone else", () => {
    expect(timerLabel(view, "team_vote", true, 40)).toBe("left to vote");
    expect(timerLabel(view, "team_building", false, 40)).toBe(
      "for Kay to choose a team",
    );
    expect(timerLabel(view, "quest", false, 40)).toBe("until the quest closes");
    expect(timerLabel(view, "team_vote", true, 9)).toBe(
      "Last 10 seconds · vote now",
    );
    expect(timerLabel(view, "team_vote", false, 9)).toBe("Last 10 seconds");
    expect(timerLabel(view, "quest", true, 0)).toBe("Time's up");
  });

  it("labels the Lady's turn for the holder and for everyone else", () => {
    const lady: GameView = { ...view, ladyHolderId: ids.mira };

    expect(timerLabel(lady, "lady", true, 40)).toBe(
      "left to choose who to examine",
    );
    expect(timerLabel(lady, "lady", false, 40)).toBe(
      "for Mira to use the Lady",
    );
    expect(timerLabel(lady, "lady", true, 9)).toBe(
      "Last 10 seconds · choose now",
    );
    expect(announceLine("lady", true)).toBe(
      "10 seconds left to choose who the Lady examines.",
    );
  });

  it("announces once in words", () => {
    expect(announceLine("team_vote", true)).toBe("10 seconds left to vote.");
    expect(announceLine("quest", false)).toBe("10 seconds left.");
  });

  it("puts the clock in the tab title only in the last ten seconds", () => {
    expect(countdownTitle("Your vote · Avalon", 30)).toBe("Your vote · Avalon");
    expect(countdownTitle("Your vote · Avalon", 8.4)).toBe(
      "0:09 · Your vote · Avalon",
    );
    expect(countdownTitle(null, 8)).toBeNull();
  });
});

describe("timeout words", () => {
  it("names who ran out, you first", () => {
    expect(voteTimeoutLine(view, [ids.kay, ids.wren, ids.ansel])).toBe(
      "Time ran out: you, Ansel and Kay counted as Approve.",
    );
  });

  it("says where the lead went and counts the rejection", () => {
    const timeout = {
      kind: "lead",
      questIndex: 1,
      fromId: ids.kay,
      toId: ids.wren,
    } as const;

    expect(leadNotice(view, timeout, 3)).toEqual({
      line: "Time ran out: Kay's lead passed to you.",
      rejection: "That counts as a rejection (3 of 5).",
    });
    expect(
      leadNotice(view, { ...timeout, fromId: ids.wren, toId: ids.ansel }, 5),
    ).toEqual({
      line: "Time ran out: your lead passed to Ansel.",
      rejection: "That was the fifth rejection.",
    });
    expect(leadHistoryLine(view, ids.wren)).toBe(
      "You ran out of time · counted as rejected",
    );
  });

  it("counts quest cards without naming anyone", () => {
    expect(cardsPlayedLine(2, 3)).toBe("2 of 3 cards played");
    expect(cardsWaitingLine(1)).toBe("Waiting for 1 card.");
    expect(cardsWaitingLine(2)).toBe("Waiting for 2 cards.");
    expect(cardsWaitingLine(0)).toBe("");
  });
});
