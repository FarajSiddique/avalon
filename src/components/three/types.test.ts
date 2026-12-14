import { describe, expect, it } from "vitest";
import {
  endingView,
  PLAYER_IDS as ids,
} from "@/components/table/table-fixtures";
import {
  endingCast,
  endingPlaying,
  type GameOverPhase,
  type TablePlay,
} from "./types";

function phaseOf(outcome: "hit" | "miss"): GameOverPhase {
  const { phase } = endingView(outcome);

  if (phase.name !== "game_over") {
    throw new Error("Not game over");
  }

  return phase;
}

describe("the ending cast", () => {
  it("finds the Assassin, the named player and Merlin on a hit", () => {
    const cast = endingCast(phaseOf("hit"));

    expect(cast).toMatchObject({
      kind: "merlin",
      winner: "evil",
      assassinId: ids.wren,
      namedId: ids.tobias,
      merlinId: ids.tobias,
    });
    expect(cast.evilIds).toContain(ids.wren);
    expect(cast.goodIds).toContain(ids.tobias);
  });

  it("finds a different Merlin on a miss", () => {
    const cast = endingCast(phaseOf("miss"));

    expect(cast).toMatchObject({
      kind: "merlin",
      winner: "good",
      namedId: ids.tobias,
      merlinId: ids.mira,
    });
  });

  it("splits every seat into exactly one side", () => {
    const phase = phaseOf("miss");
    const cast = endingCast(phase);

    expect([...cast.evilIds, ...cast.goodIds].toSorted()).toEqual(
      Object.keys(phase.roles).toSorted(),
    );
  });

  it("plays the short ending when nobody was named", () => {
    const cast = endingCast({
      ...phaseOf("hit"),
      reason: "three_quests_failed",
      assassinTargetId: null,
    });

    expect(cast.kind).toBe("short");
    expect(cast.namedId).toBeNull();
  });
});

describe("an ending that is playing", () => {
  const table: TablePlay = {
    shot: "table",
    leaderId: null,
    teamIds: [],
    cards: null,
    cardsShown: 0,
  };
  const playAt = (elapsed: number): TablePlay => ({
    ...table,
    ending: { phase: phaseOf("hit"), elapsed: () => elapsed },
  });

  it("plays until its last beat", () => {
    expect(endingPlaying(playAt(0))).toBe(true);
    expect(endingPlaying(playAt(1500))).toBe(true);
  });

  it("stops once it has run to the end", () => {
    expect(endingPlaying(playAt(60_000))).toBe(false);
    expect(endingPlaying(playAt(Infinity))).toBe(false);
  });

  it("is not playing without an ending", () => {
    expect(endingPlaying(null)).toBe(false);
    expect(endingPlaying(table)).toBe(false);
    expect(endingPlaying({ ...table, ending: null })).toBe(false);
  });
});
