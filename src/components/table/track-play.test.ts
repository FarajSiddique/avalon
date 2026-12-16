import { describe, expect, it } from "vitest";
import type { QuestView } from "@/shared/views";
import {
  gatherAt,
  questsDecided,
  questShot,
  trackFromKey,
  trackKey,
} from "./track-play";

function quest(
  status: QuestView["status"],
  teamSize: number,
  failsRequired: 1 | 2 = 1,
): QuestView {
  return { teamSize, failsRequired, status };
}

const QUESTS: ReadonlyArray<QuestView> = [
  quest("success", 2),
  quest("fail", 3),
  quest("current", 2),
  quest("upcoming", 3, 2),
  quest("upcoming", 3),
];

describe("trackFromKey", () => {
  it("rebuilds the moons and the rejection count", () => {
    expect(trackFromKey(trackKey(QUESTS, 3, false))).toEqual({
      moons: [
        { state: "success", teamSize: 2, twoFails: false },
        { state: "fail", teamSize: 3, twoFails: false },
        { state: "current", teamSize: 2, twoFails: false },
        { state: "upcoming", teamSize: 3, twoFails: true },
        { state: "upcoming", teamSize: 3, twoFails: false },
      ],
      rejections: 3,
    });
  });

  it("turns upcoming and current into unplayed when the game is over", () => {
    const track = trackFromKey(trackKey(QUESTS, 5, true));

    expect(track?.moons.map((moon) => moon.state)).toEqual([
      "success",
      "fail",
      "unplayed",
      "unplayed",
      "unplayed",
    ]);
    expect(track?.rejections).toBe(5);
  });

  it("is null without quests", () => {
    expect(trackFromKey(trackKey([], 0, false))).toBeNull();
  });

  it("gives the same key for the same drawn values", () => {
    expect(trackKey(QUESTS, 1, false)).toBe(
      trackKey(
        QUESTS.map((q) => ({ ...q, team: ["a"] })),
        1,
        false,
      ),
    );
  });
});

describe("questShot and gatherAt", () => {
  it("looks at the cards until the quest settles, then pulls back", () => {
    expect(questShot(false)).toBe("cards");
    expect(questShot(true)).toBe("table");
  });

  it("gathers into the quest's moon only once settled", () => {
    expect(gatherAt(null)).toBeNull();
    expect(gatherAt({ settled: false, index: 2 })).toBeNull();
    expect(gatherAt({ settled: true, index: 2 })).toBe(2);
  });
});

describe("questsDecided", () => {
  it("is false while neither side has three quests", () => {
    expect(questsDecided(QUESTS)).toBe(false);
  });

  it("is true once three quests succeed or three fail", () => {
    const won = [
      quest("success", 2),
      quest("success", 3),
      quest("success", 2),
      quest("current", 3, 2),
      quest("upcoming", 3),
    ];
    const lost = [
      quest("fail", 2),
      quest("success", 3),
      quest("fail", 2),
      quest("fail", 3, 2),
      quest("current", 3),
    ];

    expect(questsDecided(won)).toBe(true);
    expect(questsDecided(lost)).toBe(true);
  });
});
