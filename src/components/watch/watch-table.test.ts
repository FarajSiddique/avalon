import { describe, expect, it } from "vitest";
import { proposal, SEATS, seat, table } from "./watch-fixtures";
import { heldTrack, watchMarks } from "./watch-table";
import type { WatchVoteReveal } from "./use-watch-reveal";

describe("the big screen's table", () => {
  it("marks each seat that has confirmed its role", () => {
    const players = SEATS.map((s) =>
      s.name === "Cora" ? seat("Cora", false) : s,
    );
    const { game } = table({
      name: "role_reveal",
      confirmedIds: ["wren", "kay"],
    });
    const marks = watchMarks(game, players, null, false);

    expect(marks.wren?.status).toBe("ready");
    expect(marks.ansel?.status).toBe("waiting");
    expect(marks.cora?.status).toBe("away");
  });

  it("shows the draft and the leader on the seats", () => {
    const { game } = table({
      name: "team_building",
      teamSize: 2,
      draftIds: ["wren"],
    });
    const marks = watchMarks(game, SEATS, null, false);

    expect(marks.wren).toMatchObject({ status: "chosen", chosen: true });
    expect(marks.kay).toMatchObject({ status: "choosing", leader: true });
  });

  it("marks who has voted and never how", () => {
    const { game } = table({
      name: "team_vote",
      teamIds: ["wren", "kay"],
      votedIds: ["ansel"],
    });
    const marks = watchMarks(game, SEATS, null, false);

    expect(marks.ansel?.status).toBe("voted");
    expect(marks.bram?.status).toBe("waiting");
  });

  it("never marks who has played a quest card", () => {
    const { game } = table({
      name: "quest",
      teamIds: ["wren", "kay"],
      playedCount: 1,
    });
    const marks = watchMarks(game, SEATS, null, false);

    expect(Object.values(marks).map((mark) => mark.status)).toEqual(
      SEATS.map(() => undefined),
    );
    expect(marks.wren?.chosen).toBe(true);
  });

  it("turns every vote at once and holds the track until the tally", () => {
    const before = table(
      { name: "team_vote", teamIds: ["wren", "kay"], votedIds: [] },
      { rejections: 1 },
    ).game;
    const after = table(
      { name: "team_building", teamSize: 2, draftIds: [] },
      { rejections: 2, proposals: [proposal(0, false)], leaderId: "ansel" },
    ).game;
    const reveal = (turned: boolean, pipped: boolean): WatchVoteReveal => ({
      kind: "vote",
      record: proposal(0, false),
      timedOut: [],
      before,
      after,
      moving: true,
      turned,
      tallied: pipped,
      pipped,
      crowned: false,
    });

    expect(
      Object.values(watchMarks(after, SEATS, reveal(false, false), false)).map(
        (mark) => mark.status,
      ),
    ).toEqual(SEATS.map(() => "voted"));
    expect(
      watchMarks(after, SEATS, reveal(true, false), false).bram?.status,
    ).toBe("reject");
    expect(heldTrack(after, reveal(true, false)).rejections).toBe(1);
    expect(heldTrack(after, reveal(true, true)).rejections).toBe(2);
  });
});
